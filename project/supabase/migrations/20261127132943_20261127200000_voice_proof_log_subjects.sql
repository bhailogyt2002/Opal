/*
# Voice Proof Log: employees and suppliers as proof subjects

## Summary
The existing "Supplier Delay & Voice Proof Log" only recorded entries against a
project. This migration makes one shared voice-proof log that can also be
attached to an employee or to a named supplier, so the same records can be shown
inside a project, inside an employee profile, and on one central screen with
All / Employees / Suppliers filters.

## 1. New columns on `project_delay_logs`
- `employee_id` (uuid, nullable) -> references `employees(id)` ON DELETE SET NULL.
  Set when the voice note is about a team member (for example proof of a call
  with a worker).
- `subject` (text, not null, default 'supplier') -> what the entry is about:
  'supplier' or 'employee'. A check constraint allows only those two values.
- `project_id` is now NULLABLE. Previously every entry had to belong to a
  project; an employee-only voice note has no project, so the column must accept
  NULL. Existing rows are untouched and keep their project.

A check constraint (`project_delay_logs_subject_check`) is added only if it does
not already exist, so re-running this migration is safe.

## 2. Backfill (data safety)
Existing rows keep their meaning: they are all supplier conversations recorded
against a project, so they are stamped `subject = 'supplier'` (which is also the
column default) and keep their `project_id`. No existing value is overwritten or
removed.

## 3. Indexes
- `project_delay_logs_employee_idx` on `(employee_id, logged_at DESC)` so the
  employee profile tab loads in one fast lookup.
- `project_delay_logs_subject_idx` on `(subject, logged_at DESC)` for the
  All / Employees / Suppliers filters on the central Voice Proofs screen.

## 4. Admin edit function
`fn_delay_log_update` is replaced with a version that also accepts
`p_employee_id` and `p_subject`. It still:
- verifies the caller is an active admin in `portal_users` (reason `not_admin`);
- rejects an unknown row (reason `not_found`);
- rejects a direction other than 'sent' / 'received' (reason `invalid_direction`);
- rejects a subject other than 'supplier' / 'employee' (reason `invalid_subject`);
- stamps `updated_at` with `now()`.
The new parameters are added at the end of the signature so every existing call
site keeps working.

## 5. Security
- RLS stays enabled on `project_delay_logs`.
- SELECT and INSERT remain granted to `anon` and `authenticated` (the portal has
  no Supabase session, so admin rights are re-checked inside the function).
- UPDATE / DELETE stay REVOKED at table level: the only way to change or remove
  an entry is through the admin-checked SECURITY DEFINER functions.
- `fn_delay_log_update` keeps `SECURITY DEFINER`, a fixed
  `search_path = public, pg_temp`, and EXECUTE revoked from PUBLIC then granted
  to `anon` and `authenticated`.

## 6. Important notes
- Nothing is dropped or deleted; this migration is additive only.
- An entry must belong to at least one subject: either a project or an employee.
  The app enforces that, and the columns are nullable only so a supplier entry
  with no employee and an employee entry with no project are both possible.
*/

ALTER TABLE project_delay_logs
  ADD COLUMN IF NOT EXISTS employee_id uuid REFERENCES employees(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS subject text NOT NULL DEFAULT 'supplier';

ALTER TABLE project_delay_logs
  ALTER COLUMN project_id DROP NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'project_delay_logs_subject_check'
  ) THEN
    ALTER TABLE project_delay_logs
      ADD CONSTRAINT project_delay_logs_subject_check
      CHECK (subject IN ('supplier', 'employee'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS project_delay_logs_employee_idx
  ON project_delay_logs (employee_id, logged_at DESC);

CREATE INDEX IF NOT EXISTS project_delay_logs_subject_idx
  ON project_delay_logs (subject, logged_at DESC);

CREATE OR REPLACE FUNCTION fn_delay_log_update(
  p_admin_id uuid,
  p_id uuid,
  p_direction text,
  p_supplier_name text,
  p_message_at timestamptz,
  p_promised_at timestamptz,
  p_note text,
  p_audio_path text,
  p_audio_name text,
  p_audio_mime text,
  p_image_paths text[],
  p_employee_id uuid DEFAULT NULL,
  p_subject text DEFAULT 'supplier'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_is_admin boolean;
  v_exists boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM portal_users
    WHERE id = p_admin_id AND role = 'admin' AND is_active IS TRUE
  ) INTO v_is_admin;

  IF NOT v_is_admin THEN
    RETURN jsonb_build_object('success', false, 'reason', 'not_admin');
  END IF;

  SELECT EXISTS (SELECT 1 FROM project_delay_logs WHERE id = p_id) INTO v_exists;
  IF NOT v_exists THEN
    RETURN jsonb_build_object('success', false, 'reason', 'not_found');
  END IF;

  IF p_direction NOT IN ('sent', 'received') THEN
    RETURN jsonb_build_object('success', false, 'reason', 'invalid_direction');
  END IF;

  IF p_subject NOT IN ('supplier', 'employee') THEN
    RETURN jsonb_build_object('success', false, 'reason', 'invalid_subject');
  END IF;

  UPDATE project_delay_logs SET
    direction = p_direction,
    supplier_name = COALESCE(p_supplier_name, ''),
    message_at = p_message_at,
    promised_at = p_promised_at,
    note = COALESCE(p_note, ''),
    audio_path = COALESCE(p_audio_path, ''),
    audio_name = COALESCE(p_audio_name, ''),
    audio_mime = COALESCE(p_audio_mime, ''),
    image_paths = COALESCE(p_image_paths, '{}'),
    employee_id = p_employee_id,
    subject = p_subject,
    updated_at = now()
  WHERE id = p_id;

  RETURN jsonb_build_object('success', true, 'reason', 'updated');
END;
$$;

REVOKE EXECUTE ON FUNCTION fn_delay_log_update(uuid, uuid, text, text, timestamptz, timestamptz, text, text, text, text, text[], uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_delay_log_update(uuid, uuid, text, text, timestamptz, timestamptz, text, text, text, text, text[], uuid, text) TO anon, authenticated;

REVOKE UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON project_delay_logs FROM anon, authenticated;
GRANT SELECT, INSERT ON project_delay_logs TO anon, authenticated;
