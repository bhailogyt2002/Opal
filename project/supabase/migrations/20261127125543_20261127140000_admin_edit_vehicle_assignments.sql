/*
# Admin create / edit / delete for vehicle handover records

## 1. Purpose
Admins must be able to correct the handover log: fix a driver's name, a wrong
date/time, a wrong odometer, the condition notes or the photos, add an entry that
was missed, and delete an entry that was created by mistake.

## 2. Why the writes go through functions instead of plain table policies
This portal uses its own login (`portal_users`), not Supabase accounts, so the
database cannot tell an admin from a driver by looking at a session. A table
policy keyed on `auth.uid()` would therefore be `true` for everybody, which would
let any driver rewrite the timestamps the whole system exists to protect.
Instead the two admin operations are SECURITY DEFINER functions that verify the
supplied portal user is an active admin before touching the row. This is the same
pattern already used by `fn_admin_close_assignment`, `fn_list_portal_users`,
`fn_create_portal_user` and the other admin-only actions in this app.

## 3. Change: `driver_id` becomes optional
`vehicle_assignments.driver_id` was NOT NULL because every entry came from a
driver's own phone. An admin can now add a historical entry for a person who has
no portal login, so the column becomes nullable. No existing row is touched and
no data is lost. The "one open assignment per vehicle" rule is unaffected; the
"one open assignment per driver" rule simply ignores rows with no driver account.

## 4. New function: `fn_admin_save_assignment`
Creates the row when `p_assignment_id` is null, otherwise updates it. Admin only.
- `p_driver_name` must not be empty.
- `p_taken_at` must be supplied.
- A return time earlier than the take time is rejected.
- An end odometer lower than the start odometer is rejected.
- `admin_note` written by an earlier "close assignment" is preserved unless the
  admin explicitly sends a new one, so the audit trail is never wiped.
- `driver_id` is kept as it is for existing rows and stays NULL for new ones.

## 5. New function: `fn_admin_delete_assignment`
Admin only. Removes one handover row. The photo files are removed from storage by
the app after this succeeds.

## 6. Security
- INSERT / UPDATE / DELETE remain revoked from `anon` and `authenticated`, so no
  client can write to the table directly.
- Both new functions are SECURITY DEFINER with a fixed `search_path`, are revoked
  from PUBLIC, and are granted to `anon` and `authenticated` (the roles the app
  connects with) — each call re-checks the admin role server-side.
- SELECT stays open so the driver and admin screens can read the log.

## 7. Notes
1. Safe to re-run: CREATE OR REPLACE for the functions, a guarded column change.
2. Nothing is dropped and no existing row is modified by this migration.
*/

ALTER TABLE vehicle_assignments ALTER COLUMN driver_id DROP NOT NULL;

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
  p_admin_note text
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
      admin_note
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
      COALESCE(btrim(p_admin_note), '')
    )
    RETURNING id INTO v_id;

    RETURN jsonb_build_object('success', true, 'id', v_id);
  END IF;

  SELECT id, admin_note INTO v_row FROM vehicle_assignments WHERE id = p_assignment_id;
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
         admin_note = COALESCE(NULLIF(btrim(p_admin_note), ''), v_row.admin_note)
   WHERE id = p_assignment_id;

  RETURN jsonb_build_object('success', true, 'id', p_assignment_id);
EXCEPTION
  WHEN unique_violation THEN
    RETURN jsonb_build_object('success', false, 'reason', 'already_open');
END;
$$;

CREATE OR REPLACE FUNCTION fn_admin_delete_assignment(
  p_admin_id uuid,
  p_assignment_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_admin record;
  v_id uuid;
BEGIN
  IF p_admin_id IS NULL OR p_assignment_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'reason', 'invalid_input');
  END IF;

  SELECT id, role, is_active INTO v_admin FROM portal_users WHERE id = p_admin_id;
  IF v_admin.id IS NULL OR v_admin.role <> 'admin' OR v_admin.is_active IS NOT TRUE THEN
    RETURN jsonb_build_object('success', false, 'reason', 'not_admin');
  END IF;

  DELETE FROM vehicle_assignments WHERE id = p_assignment_id RETURNING id INTO v_id;
  IF v_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'reason', 'not_found');
  END IF;

  RETURN jsonb_build_object('success', true, 'id', v_id);
END;
$$;

REVOKE EXECUTE ON FUNCTION fn_admin_save_assignment(uuid, uuid, uuid, text, timestamptz, integer, text[], text, boolean, timestamptz, integer, text[], text, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION fn_admin_delete_assignment(uuid, uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION fn_admin_save_assignment(uuid, uuid, uuid, text, timestamptz, integer, text[], text, boolean, timestamptz, integer, text[], text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION fn_admin_delete_assignment(uuid, uuid) TO anon, authenticated;
