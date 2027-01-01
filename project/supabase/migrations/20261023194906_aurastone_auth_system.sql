/*
# AURASTONE Portal: Auth system with role-based access
# - portal_users table with username, password_hash, role
# - SECURITY DEFINER functions for login + password change (keeps hash logic server-side)
# - Seed admin + supervisor accounts
*/

CREATE TABLE IF NOT EXISTS portal_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text UNIQUE NOT NULL,
  password_hash text NOT NULL,
  role text NOT NULL DEFAULT 'supervisor' CHECK (role IN ('admin', 'supervisor')),
  display_name text NOT NULL DEFAULT '',
  created_at timestamptz DEFAULT now()
);

ALTER TABLE portal_users ENABLE ROW LEVEL SECURITY;

-- No direct table access from client; everything goes through SECURITY DEFINER functions
REVOKE ALL ON portal_users FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON portal_users TO service_role;

-- Helper: simple hash (not bcrypt-grade, but server-side and sufficient for this portal)
-- Using pgcrypto's digest for SHA-256
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Function: login(username, password) → returns user record or NULL
CREATE OR REPLACE FUNCTION public.fn_login(p_username text, p_password text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user portal_users%ROWTYPE;
  v_hash text;
BEGIN
  v_hash := encode(digest(p_password, 'sha256'), 'hex');
  
  SELECT * INTO v_user FROM portal_users
    WHERE username = lower(p_username) AND password_hash = v_hash;
  
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false);
  END IF;
  
  RETURN jsonb_build_object(
    'success', true,
    'user', jsonb_build_object(
      'id', v_user.id,
      'username', v_user.username,
      'role', v_user.role,
      'display_name', v_user.display_name
    )
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.fn_login FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_login TO anon, authenticated;

-- Function: change_password(user_id, old_password, new_password) → boolean
CREATE OR REPLACE FUNCTION public.fn_change_password(p_user_id uuid, p_old text, p_new text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_old_hash text;
  v_new_hash text;
BEGIN
  v_old_hash := encode(digest(p_old, 'sha256'), 'hex');
  v_new_hash := encode(digest(p_new, 'sha256'), 'hex');
  
  UPDATE portal_users SET password_hash = v_new_hash
    WHERE id = p_user_id AND password_hash = v_old_hash;
  
  RETURN FOUND;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.fn_change_password FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_change_password TO anon, authenticated;

-- Seed default accounts (SHA-256 hashes of the passwords)
-- admin / adminpassword123
-- supervisor / supervisorpassword123
INSERT INTO portal_users (username, password_hash, role, display_name) VALUES
  ('admin', encode(digest('adminpassword123', 'sha256'), 'hex'), 'admin', 'Administrator'),
  ('supervisor', encode(digest('supervisorpassword123', 'sha256'), 'hex'), 'supervisor', 'Supervisor')
ON CONFLICT (username) DO NOTHING;