/*
# Supplier Delay & Voice Proof Log

## 1. Purpose
A per-project proof timeline for supplier delays. Every entry is either a
follow-up we sent or a reply we received, so a conversation can be read back
later as evidence. Each entry can carry a voice note (recorded in the browser or
uploaded straight from WhatsApp), screenshots, the real WhatsApp message date and
time, the supplier's name, the delivery time they promised, and a text note.

## 2. New table `project_delay_logs`
- `id` (uuid, primary key)
- `project_id` (uuid, not null, references `projects(id)` on delete cascade)
- `direction` (text, not null, default `'sent'`)
  `'sent'` = My Follow-up (Sent), `'received'` = Supplier Reply (3rd Party).
- `supplier_name` (text, not null, default '')
- `message_at` (timestamptz, null) - the real WhatsApp message date and time.
- `promised_at` (timestamptz, null) - the delivery time the supplier promised.
- `note` (text, not null, default '')
- `audio_path` (text, not null, default '') - storage key of the voice note.
- `audio_name` (text, not null, default '') - original file name.
- `audio_mime` (text, not null, default '') - content type, so the player knows
  how to hand the file to the browser.
- `image_paths` (text[], not null, default '{}') - screenshots and photos.
- `logged_at` (timestamptz, not null, default now()) - stamped by the database,
  never by the phone.
- `created_by_id` (uuid, null) and `created_by_name` (text, not null, default '')
  - who added the entry.
- `updated_at` (timestamptz, not null, default now())

Indexes: `(project_id, logged_at DESC)` for the timeline, and
`(project_id, message_at DESC)` for reading a conversation in order.

## 3. Admin edit and delete
The portal has no Supabase session, so an `auth.uid()` based policy would be true
for everyone and any logged-in user could rewrite the proof. Editing and
deleting therefore run through two SECURITY DEFINER functions that re-check the
caller against `portal_users` on the server:
- `fn_delay_log_update(p_admin_id, p_id, p_direction, p_supplier_name,
  p_message_at, p_promised_at, p_note, p_audio_path, p_audio_name,
  p_audio_mime, p_image_paths)` - admin only, replaces the entry's fields.
- `fn_delay_log_delete(p_admin_id, p_id)` - admin only, removes the row.

## 4. Security
- RLS enabled. `anon` and `authenticated` may SELECT and INSERT (adding an entry
  is what supervisors do all day, and it matches how `project_documents` already
  behaves). UPDATE and DELETE are explicitly revoked, so the only way to change
  or remove an entry is through the two admin-checked functions above.
- Both functions are REVOKEd from PUBLIC and granted to anon and authenticated,
  matching every other function in this portal.

## 5. Notes
- Deleting a project cascades to its delay log entries.
- No existing table or column is modified.
*/

CREATE TABLE IF NOT EXISTS project_delay_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  direction text NOT NULL DEFAULT 'sent',
  supplier_name text NOT NULL DEFAULT '',
  message_at timestamptz,
  promised_at timestamptz,
  note text NOT NULL DEFAULT '',
  audio_path text NOT NULL DEFAULT '',
  audio_name text NOT NULL DEFAULT '',
  audio_mime text NOT NULL DEFAULT '',
  image_paths text[] NOT NULL DEFAULT '{}',
  logged_at timestamptz NOT NULL DEFAULT now(),
  created_by_id uuid,
  created_by_name text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'project_delay_logs_direction_check'
  ) THEN
    ALTER TABLE project_delay_logs
      ADD CONSTRAINT project_delay_logs_direction_check
      CHECK (direction IN ('sent', 'received'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS project_delay_logs_project_logged_idx
  ON project_delay_logs (project_id, logged_at DESC);

CREATE INDEX IF NOT EXISTS project_delay_logs_project_message_idx
  ON project_delay_logs (project_id, message_at DESC);

ALTER TABLE project_delay_logs ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT ON project_delay_logs TO anon, authenticated;
REVOKE UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
  ON project_delay_logs FROM anon, authenticated;

DROP POLICY IF EXISTS "anon_select_project_delay_logs" ON project_delay_logs;
CREATE POLICY "anon_select_project_delay_logs" ON project_delay_logs
FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_project_delay_logs" ON project_delay_logs;
CREATE POLICY "anon_insert_project_delay_logs" ON project_delay_logs
FOR INSERT TO anon, authenticated WITH CHECK (true);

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
  p_image_paths text[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_admin record;
  v_row record;
  v_direction text;
BEGIN
  IF p_admin_id IS NULL OR p_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'reason', 'not_admin');
  END IF;

  SELECT id, role, is_active INTO v_admin FROM portal_users WHERE id = p_admin_id;
  IF v_admin.id IS NULL OR v_admin.role <> 'admin' OR v_admin.is_active IS NOT TRUE THEN
    RETURN jsonb_build_object('success', false, 'reason', 'not_admin');
  END IF;

  v_direction := COALESCE(NULLIF(btrim(p_direction), ''), 'sent');
  IF v_direction NOT IN ('sent', 'received') THEN
    RETURN jsonb_build_object('success', false, 'reason', 'invalid_direction');
  END IF;

  SELECT id INTO v_row FROM project_delay_logs WHERE id = p_id;
  IF v_row.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'reason', 'not_found');
  END IF;

  UPDATE project_delay_logs
  SET direction = v_direction,
      supplier_name = COALESCE(btrim(p_supplier_name), ''),
      message_at = p_message_at,
      promised_at = p_promised_at,
      note = COALESCE(btrim(p_note), ''),
      audio_path = COALESCE(p_audio_path, ''),
      audio_name = COALESCE(p_audio_name, ''),
      audio_mime = COALESCE(p_audio_mime, ''),
      image_paths = COALESCE(p_image_paths, '{}'),
      updated_at = now()
  WHERE id = p_id;

  RETURN jsonb_build_object('success', true, 'id', p_id);
END;
$$;

CREATE OR REPLACE FUNCTION fn_delay_log_delete(
  p_admin_id uuid,
  p_id uuid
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
  IF p_admin_id IS NULL OR p_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'reason', 'not_admin');
  END IF;

  SELECT id, role, is_active INTO v_admin FROM portal_users WHERE id = p_admin_id;
  IF v_admin.id IS NULL OR v_admin.role <> 'admin' OR v_admin.is_active IS NOT TRUE THEN
    RETURN jsonb_build_object('success', false, 'reason', 'not_admin');
  END IF;

  DELETE FROM project_delay_logs WHERE id = p_id RETURNING id INTO v_id;

  IF v_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'reason', 'not_found');
  END IF;

  RETURN jsonb_build_object('success', true);
END;
$$;

REVOKE EXECUTE ON FUNCTION fn_delay_log_update(
  uuid, uuid, text, text, timestamptz, timestamptz, text, text, text, text, text[]
) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION fn_delay_log_delete(uuid, uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION fn_delay_log_update(
  uuid, uuid, text, text, timestamptz, timestamptz, text, text, text, text, text[]
) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION fn_delay_log_delete(uuid, uuid) TO anon, authenticated;
