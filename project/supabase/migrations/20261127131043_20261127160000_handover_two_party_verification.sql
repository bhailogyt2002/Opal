/*
# Two-party verification and dispute resolution for vehicle handovers

## 1. Purpose
Every handover record now carries a verification status so that the driver who
records a take or a return is not the only witness. A second driver can either
confirm the record or raise an objection, and an admin can settle the objection.

## 2. New columns on `vehicle_assignments`
- `verification_status` (text, not null, default `'pending'`)
  One of `'pending'` (Pending Confirmation), `'confirmed'` (Confirmed),
  `'disputed'` (Disputed / Objection Raised).
- `confirmed_by_id` (uuid, null) - portal user who confirmed, when known.
- `confirmed_by_name` (text, not null, default '') - their name at that moment.
- `confirmed_at` (timestamptz, null) - when the confirmation was given.
- `dispute_reason` (text, not null, default '') - the short objection text.
- `dispute_at` (timestamptz, null) - when the objection was raised.
- `dispute_resolved` (boolean, not null, default false) - admin settled it.
- `resolution_note` (text, not null, default '') - the admin's decision.
- `resolved_by_name` (text, not null, default '') - admin who settled it.
- `resolved_at` (timestamptz, null) - when it was settled.

Existing rows were recorded before verification existed and were never
objected to, so they are backfilled to `'confirmed'` with `confirmed_at` taken
from the return (or take) time. This backfill runs only when the column is
first created, so re-running the migration never overwrites a live status.

## 3. New functions (SECURITY DEFINER)
- `fn_confirm_handover(p_user_id, p_assignment_id)` - any active portal user
  other than the driver who created the record marks it Confirmed, stamping
  their name and `now()`.
- `fn_dispute_handover(p_user_id, p_assignment_id, p_reason)` - same
  eligibility; a reason is required; marks the record Disputed.
- `fn_admin_resolve_dispute(p_admin_id, p_assignment_id, p_note)` - admin only,
  requires an existing objection, records the decision and marks it resolved.

## 4. Changed function
- `fn_admin_save_assignment` gains `p_verification_status`,
  `p_dispute_reason` and `p_resolution_note`, so an admin editing an entry can
  also set its status, edit the objection reason and write the resolution. The
  old 14-argument version is dropped first because the signature changes.

## 5. Security
- The status can never be set by the phone: confirmations, objections and
  resolutions go through the SECURITY DEFINER functions above, which check the
  caller against `portal_users` and stamp the server time.
- Table level INSERT/UPDATE/DELETE remain revoked from anon and authenticated
  (from the earlier migration), so a driver cannot edit these columns directly.
- Every function is REVOKEd from PUBLIC and granted to anon and authenticated
  only, matching the rest of the portal.

## 6. Notes
- One open handover per vehicle and per driver is still enforced by the
  existing unique partial indexes.
- No existing column is dropped, renamed or retyped.
*/

ALTER TABLE vehicle_assignments
  ADD COLUMN IF NOT EXISTS confirmed_by_id uuid,
  ADD COLUMN IF NOT EXISTS confirmed_by_name text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS confirmed_at timestamptz,
  ADD COLUMN IF NOT EXISTS dispute_reason text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS dispute_at timestamptz,
  ADD COLUMN IF NOT EXISTS dispute_resolved boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS resolution_note text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS resolved_by_name text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS resolved_at timestamptz;

DO $$
DECLARE
  v_existed boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'vehicle_assignments'
      AND column_name = 'verification_status'
  ) INTO v_existed;

  IF NOT v_existed THEN
    ALTER TABLE vehicle_assignments
      ADD COLUMN verification_status text NOT NULL DEFAULT 'pending';

    UPDATE vehicle_assignments
    SET verification_status = 'confirmed',
        confirmed_at = COALESCE(returned_at, taken_at)
    WHERE verification_status = 'pending';
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'vehicle_assignments_verification_status_check'
  ) THEN
    ALTER TABLE vehicle_assignments
      ADD CONSTRAINT vehicle_assignments_verification_status_check
      CHECK (verification_status IN ('pending', 'confirmed', 'disputed'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS vehicle_assignments_status_idx
  ON vehicle_assignments (verification_status, taken_at DESC);

CREATE OR REPLACE FUNCTION fn_confirm_handover(
  p_user_id uuid,
  p_assignment_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user record;
  v_row record;
  v_name text;
BEGIN
  IF p_user_id IS NULL OR p_assignment_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'reason', 'not_user');
  END IF;

  SELECT id, display_name, username, is_active INTO v_user
  FROM portal_users WHERE id = p_user_id;

  IF v_user.id IS NULL OR v_user.is_active IS NOT TRUE THEN
    RETURN jsonb_build_object('success', false, 'reason', 'not_user');
  END IF;

  SELECT id, driver_id, verification_status INTO v_row
  FROM vehicle_assignments WHERE id = p_assignment_id;

  IF v_row.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'reason', 'not_found');
  END IF;

  IF v_row.driver_id IS NOT NULL AND v_row.driver_id = p_user_id THEN
    RETURN jsonb_build_object('success', false, 'reason', 'own_entry');
  END IF;

  IF v_row.verification_status <> 'pending' THEN
    RETURN jsonb_build_object('success', false, 'reason', 'already_reviewed');
  END IF;

  v_name := btrim(COALESCE(v_user.display_name, v_user.username, ''));
  IF v_name = '' THEN
    v_name := 'User';
  END IF;

  UPDATE vehicle_assignments
  SET verification_status = 'confirmed',
      confirmed_by_id = p_user_id,
      confirmed_by_name = v_name,
      confirmed_at = now(),
      dispute_reason = '',
      dispute_at = NULL,
      dispute_resolved = false
  WHERE id = p_assignment_id;

  RETURN jsonb_build_object('success', true, 'status', 'confirmed', 'by', v_name);
END;
$$;

CREATE OR REPLACE FUNCTION fn_dispute_handover(
  p_user_id uuid,
  p_assignment_id uuid,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user record;
  v_row record;
  v_name text;
BEGIN
  IF p_user_id IS NULL OR p_assignment_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'reason', 'not_user');
  END IF;

  SELECT id, display_name, username, is_active INTO v_user
  FROM portal_users WHERE id = p_user_id;

  IF v_user.id IS NULL OR v_user.is_active IS NOT TRUE THEN
    RETURN jsonb_build_object('success', false, 'reason', 'not_user');
  END IF;

  IF COALESCE(btrim(p_reason), '') = '' THEN
    RETURN jsonb_build_object('success', false, 'reason', 'reason_required');
  END IF;

  SELECT id, driver_id, verification_status INTO v_row
  FROM vehicle_assignments WHERE id = p_assignment_id;

  IF v_row.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'reason', 'not_found');
  END IF;

  IF v_row.driver_id IS NOT NULL AND v_row.driver_id = p_user_id THEN
    RETURN jsonb_build_object('success', false, 'reason', 'own_entry');
  END IF;

  IF v_row.verification_status <> 'pending' THEN
    RETURN jsonb_build_object('success', false, 'reason', 'already_reviewed');
  END IF;

  v_name := btrim(COALESCE(v_user.display_name, v_user.username, ''));
  IF v_name = '' THEN
    v_name := 'User';
  END IF;

  UPDATE vehicle_assignments
  SET verification_status = 'disputed',
      dispute_reason = btrim(p_reason),
      dispute_at = now(),
      confirmed_by_id = NULL,
      confirmed_by_name = '',
      confirmed_at = NULL,
      dispute_resolved = false,
      resolution_note = '',
      resolved_by_name = '',
      resolved_at = NULL
  WHERE id = p_assignment_id;

  RETURN jsonb_build_object('success', true, 'status', 'disputed', 'by', v_name);
END;
$$;

CREATE OR REPLACE FUNCTION fn_admin_resolve_dispute(
  p_admin_id uuid,
  p_assignment_id uuid,
  p_note text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_admin record;
  v_row record;
  v_name text;
BEGIN
  IF p_admin_id IS NULL OR p_assignment_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'reason', 'not_admin');
  END IF;

  SELECT id, role, display_name, username, is_active INTO v_admin
  FROM portal_users WHERE id = p_admin_id;

  IF v_admin.id IS NULL OR v_admin.role <> 'admin' OR v_admin.is_active IS NOT TRUE THEN
    RETURN jsonb_build_object('success', false, 'reason', 'not_admin');
  END IF;

  IF COALESCE(btrim(p_note), '') = '' THEN
    RETURN jsonb_build_object('success', false, 'reason', 'note_required');
  END IF;

  SELECT id, verification_status INTO v_row
  FROM vehicle_assignments WHERE id = p_assignment_id;

  IF v_row.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'reason', 'not_found');
  END IF;

  IF v_row.verification_status <> 'disputed' THEN
    RETURN jsonb_build_object('success', false, 'reason', 'not_disputed');
  END IF;

  v_name := btrim(COALESCE(v_admin.display_name, v_admin.username, ''));
  IF v_name = '' THEN
    v_name := 'Admin';
  END IF;

  UPDATE vehicle_assignments
  SET dispute_resolved = true,
      resolution_note = btrim(p_note),
      resolved_by_name = v_name,
      resolved_at = now()
  WHERE id = p_assignment_id;

  RETURN jsonb_build_object('success', true);
END;
$$;

DROP FUNCTION IF EXISTS fn_admin_save_assignment(
  uuid, uuid, uuid, text, timestamptz, integer, text[], text, boolean,
  timestamptz, integer, text[], text, text
);

CREATE OR REPLACE FUNCTION fn_admin_save_assignment(
  p_admin_id uuid,
  p_assignment_id uuid,
  p_vehicle_id uuid,
  p_driver_name text,
  p_taken_at timestamptz,
  p_taken_odometer integer,
  p_taken_photos text[],
  p_taken_notes text,
  p_ack_previous boolean,
  p_returned_at timestamptz,
  p_returned_odometer integer,
  p_returned_photos text[],
  p_returned_notes text,
  p_admin_note text,
  p_verification_status text,
  p_dispute_reason text,
  p_resolution_note text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_admin record;
  v_row record;
  v_vehicle record;
  v_id uuid;
  v_status text;
  v_reason text;
  v_resolution text;
BEGIN
  IF p_admin_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'reason', 'not_admin');
  END IF;

  SELECT id, role, is_active INTO v_admin FROM portal_users WHERE id = p_admin_id;
  IF v_admin.id IS NULL OR v_admin.role <> 'admin' OR v_admin.is_active IS NOT TRUE THEN
    RETURN jsonb_build_object('success', false, 'reason', 'not_admin');
  END IF;

  IF COALESCE(btrim(p_driver_name), '') = '' THEN
    RETURN jsonb_build_object('success', false, 'reason', 'driver_required');
  END IF;

  IF p_taken_at IS NULL THEN
    RETURN jsonb_build_object('success', false, 'reason', 'taken_required');
  END IF;

  IF p_returned_at IS NOT NULL AND p_returned_at < p_taken_at THEN
    RETURN jsonb_build_object('success', false, 'reason', 'return_before_take');
  END IF;

  IF p_taken_odometer IS NOT NULL AND p_taken_odometer < 0 THEN
    RETURN jsonb_build_object('success', false, 'reason', 'invalid_odometer');
  END IF;

  IF p_returned_odometer IS NOT NULL AND p_returned_odometer < 0 THEN
    RETURN jsonb_build_object('success', false, 'reason', 'invalid_odometer');
  END IF;

  IF p_taken_odometer IS NOT NULL AND p_returned_odometer IS NOT NULL
     AND p_returned_odometer < p_taken_odometer THEN
    RETURN jsonb_build_object('success', false, 'reason', 'odometer_decreased');
  END IF;

  v_status := COALESCE(NULLIF(btrim(p_verification_status), ''), 'confirmed');
  IF v_status NOT IN ('pending', 'confirmed', 'disputed') THEN
    RETURN jsonb_build_object('success', false, 'reason', 'invalid_status');
  END IF;

  v_reason := COALESCE(btrim(p_dispute_reason), '');
  v_resolution := COALESCE(btrim(p_resolution_note), '');

  IF p_assignment_id IS NULL THEN
    IF p_vehicle_id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'reason', 'invalid_vehicle');
    END IF;

    SELECT id INTO v_vehicle FROM vehicles WHERE id = p_vehicle_id;
    IF v_vehicle.id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'reason', 'invalid_vehicle');
    END IF;

    INSERT INTO vehicle_assignments (
      vehicle_id, driver_id, driver_name, taken_at,
      taken_odometer, taken_photos, taken_notes, ack_previous,
      returned_at, returned_odometer, returned_photos, returned_notes,
      admin_note,
      verification_status, confirmed_by_name, confirmed_at,
      dispute_reason, dispute_at,
      dispute_resolved, resolution_note, resolved_by_name, resolved_at
    ) VALUES (
      p_vehicle_id,
      NULL,
      btrim(p_driver_name),
      p_taken_at,
      p_taken_odometer,
      COALESCE(p_taken_photos, '{}'),
      COALESCE(p_taken_notes, ''),
      COALESCE(p_ack_previous, false),
      p_returned_at,
      p_returned_odometer,
      COALESCE(p_returned_photos, '{}'),
      COALESCE(p_returned_notes, ''),
      COALESCE(btrim(p_admin_note), ''),
      v_status,
      CASE WHEN v_status = 'confirmed' THEN 'Admin' ELSE '' END,
      CASE WHEN v_status = 'confirmed' THEN now() ELSE NULL END,
      CASE WHEN v_status = 'disputed' THEN v_reason ELSE '' END,
      CASE WHEN v_status = 'disputed' THEN now() ELSE NULL END,
      v_status = 'disputed' AND v_resolution <> '',
      v_resolution,
      CASE WHEN v_status = 'disputed' AND v_resolution <> '' THEN 'Admin' ELSE '' END,
      CASE WHEN v_status = 'disputed' AND v_resolution <> '' THEN now() ELSE NULL END
    )
    RETURNING id INTO v_id;

    RETURN jsonb_build_object('success', true, 'id', v_id);
  END IF;

  SELECT id, admin_note, confirmed_by_id, confirmed_by_name, confirmed_at,
         dispute_reason, dispute_at, resolved_at
  INTO v_row
  FROM vehicle_assignments WHERE id = p_assignment_id;

  IF v_row.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'reason', 'not_found');
  END IF;

  UPDATE vehicle_assignments
  SET driver_name = btrim(p_driver_name),
      taken_at = p_taken_at,
      taken_odometer = p_taken_odometer,
      taken_photos = COALESCE(p_taken_photos, '{}'),
      taken_notes = COALESCE(p_taken_notes, ''),
      ack_previous = COALESCE(p_ack_previous, false),
      returned_at = p_returned_at,
      returned_odometer = p_returned_odometer,
      returned_photos = COALESCE(p_returned_photos, '{}'),
      returned_notes = COALESCE(p_returned_notes, ''),
      admin_note = COALESCE(NULLIF(btrim(p_admin_note), ''), v_row.admin_note),
      verification_status = v_status,
      confirmed_by_id = CASE WHEN v_status = 'confirmed' THEN COALESCE(v_row.confirmed_by_id, p_admin_id) ELSE NULL END,
      confirmed_by_name = CASE
        WHEN v_status <> 'confirmed' THEN ''
        WHEN COALESCE(btrim(v_row.confirmed_by_name), '') <> '' THEN v_row.confirmed_by_name
        ELSE 'Admin'
      END,
      confirmed_at = CASE WHEN v_status = 'confirmed' THEN COALESCE(v_row.confirmed_at, now()) ELSE NULL END,
      dispute_reason = CASE
        WHEN v_status <> 'disputed' THEN ''
        WHEN v_reason <> '' THEN v_reason
        ELSE v_row.dispute_reason
      END,
      dispute_at = CASE WHEN v_status = 'disputed' THEN COALESCE(v_row.dispute_at, now()) ELSE NULL END,
      dispute_resolved = v_status = 'disputed' AND v_resolution <> '',
      resolution_note = CASE WHEN v_status = 'disputed' THEN v_resolution ELSE '' END,
      resolved_by_name = CASE WHEN v_status = 'disputed' AND v_resolution <> '' THEN 'Admin' ELSE '' END,
      resolved_at = CASE
        WHEN v_status = 'disputed' AND v_resolution <> '' THEN COALESCE(v_row.resolved_at, now())
        ELSE NULL
      END
  WHERE id = p_assignment_id;

  RETURN jsonb_build_object('success', true, 'id', p_assignment_id);
EXCEPTION
  WHEN unique_violation THEN
    RETURN jsonb_build_object('success', false, 'reason', 'already_open');
END;
$$;

REVOKE EXECUTE ON FUNCTION fn_confirm_handover(uuid, uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION fn_dispute_handover(uuid, uuid, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION fn_admin_resolve_dispute(uuid, uuid, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION fn_admin_save_assignment(
  uuid, uuid, uuid, text, timestamptz, integer, text[], text, boolean,
  timestamptz, integer, text[], text, text, text, text, text
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION fn_confirm_handover(uuid, uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION fn_dispute_handover(uuid, uuid, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION fn_admin_resolve_dispute(uuid, uuid, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION fn_admin_save_assignment(
  uuid, uuid, uuid, text, timestamptz, integer, text[], text, boolean,
  timestamptz, integer, text[], text, text, text, text, text
) TO anon, authenticated;
