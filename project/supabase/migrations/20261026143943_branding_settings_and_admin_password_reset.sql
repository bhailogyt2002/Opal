/*
# Branding settings + admin password reset

1. New Tables
- `branding_settings`
  - `id` (int, primary key, always 1 — singleton row)
  - `logo_path` (text, nullable) — R2 object key for the company logo
  - `letterhead_path` (text, nullable) — R2 object key for the letterhead image
  - `updated_at` (timestamptz)
  - `updated_by` (uuid, nullable) — portal user who last changed branding

2. New Functions
- `fn_admin_reset_password(p_admin_id uuid, p_target_username text, p_new_password text)` → boolean
  SECURITY DEFINER. Verifies the caller (p_admin_id) is an admin in portal_users,
  then updates the target user's password_hash. Returns true on success.
  Used so an admin can reset any account's password from the Settings panel.

3. Modified Functions
- `fn_change_password` — unchanged signature, but now rejects calls where the
  caller's role is not 'admin'. Supervisors can no longer change passwords.

4. Security
- RLS enabled on `branding_settings`.
- SELECT granted to `anon, authenticated` (everyone in the portal reads branding).
- INSERT/UPDATE/DELETE granted to `authenticated` only; policies restrict writes
  to users whose row in portal_users has role = 'admin' (checked via a SECURITY
  DEFINER helper `fn_is_admin`).
- `fn_admin_reset_password` and `fn_is_admin` are SECURITY DEFINER; EXECUTE
  revoked from PUBLIC/anon and granted to `authenticated` only.

5. Notes
- The branding table is a singleton: a trigger keeps exactly one row (id = 1).
- Password hashing continues to use pgcrypto SHA-256 digest, matching existing
  portal_users hashes.
*/

CREATE TABLE IF NOT EXISTS branding_settings (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  logo_path text,
  letterhead_path text,
  updated_at timestamptz DEFAULT now(),
  updated_by uuid
);

ALTER TABLE branding_settings ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON branding_settings TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON branding_settings TO authenticated;

-- Seed the singleton row if missing.
INSERT INTO branding_settings (id, logo_path, letterhead_path)
VALUES (1, NULL, NULL)
ON CONFLICT (id) DO NOTHING;

-- Helper: returns true if the given portal user id has role = 'admin'.
CREATE OR REPLACE FUNCTION fn_is_admin(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM portal_users WHERE id = p_user_id AND role = 'admin'
  );
$$;

REVOKE EXECUTE ON FUNCTION fn_is_admin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION fn_is_admin(uuid) TO authenticated;

-- Branding write policies: only admins may insert/update/delete.
DROP POLICY IF EXISTS "admins_read_branding" ON branding_settings;
CREATE POLICY "admins_read_branding"
  ON branding_settings FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "admins_insert_branding" ON branding_settings;
CREATE POLICY "admins_insert_branding"
  ON branding_settings FOR INSERT
  TO authenticated WITH CHECK (fn_is_admin(auth.uid()::uuid));

DROP POLICY IF EXISTS "admins_update_branding" ON branding_settings;
CREATE POLICY "admins_update_branding"
  ON branding_settings FOR UPDATE
  TO authenticated USING (fn_is_admin(auth.uid()::uuid))
  WITH CHECK (fn_is_admin(auth.uid()::uuid));

DROP POLICY IF EXISTS "admins_delete_branding" ON branding_settings;
CREATE POLICY "admins_delete_branding"
  ON branding_settings FOR DELETE
  TO authenticated USING (fn_is_admin(auth.uid()::uuid));

-- Lock fn_change_password down to admins only.
CREATE OR REPLACE FUNCTION fn_change_password(p_user_id uuid, p_old text, p_new text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_old_hash text;
  v_new_hash text;
  v_role text;
BEGIN
  SELECT role INTO v_role FROM portal_users WHERE id = p_user_id;
  IF v_role IS NULL THEN
    RETURN false;
  END IF;
  IF v_role <> 'admin' THEN
    RETURN false;
  END IF;

  v_old_hash := encode(digest(p_old, 'sha256'), 'hex');
  v_new_hash := encode(digest(p_new, 'sha256'), 'hex');

  UPDATE portal_users SET password_hash = v_new_hash
    WHERE id = p_user_id AND password_hash = v_old_hash;

  RETURN FOUND;
END;
$$;

REVOKE EXECUTE ON FUNCTION fn_change_password(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION fn_change_password(uuid, text, text) TO authenticated;

-- Admin reset: admin changes any user's password without knowing the old one.
CREATE OR REPLACE FUNCTION fn_admin_reset_password(p_admin_id uuid, p_target_username text, p_new_password text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_role text;
  v_new_hash text;
BEGIN
  SELECT role INTO v_admin_role FROM portal_users WHERE id = p_admin_id;
  IF v_admin_role IS NULL OR v_admin_role <> 'admin' THEN
    RETURN false;
  END IF;

  IF length(p_new_password) < 6 THEN
    RETURN false;
  END IF;

  v_new_hash := encode(digest(p_new_password, 'sha256'), 'hex');

  UPDATE portal_users SET password_hash = v_new_hash
    WHERE lower(username) = lower(p_target_username);

  RETURN FOUND;
END;
$$;

REVOKE EXECUTE ON FUNCTION fn_admin_reset_password(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION fn_admin_reset_password(uuid, text, text) TO authenticated;
