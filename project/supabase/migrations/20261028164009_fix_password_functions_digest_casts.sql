-- Fix fn_change_password: digest() needs explicit type casts (::bytea, ::text)
-- The previous version used digest(p_old, 'sha256') which fails with
-- "function digest(text, unknown) does not exist".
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

  v_old_hash := encode(digest(p_old::bytea, 'sha256'::text), 'hex');
  v_new_hash := encode(digest(p_new::bytea, 'sha256'::text), 'hex');

  UPDATE portal_users SET password_hash = v_new_hash
    WHERE id = p_user_id AND password_hash = v_old_hash;

  RETURN FOUND;
END;
$$;

REVOKE EXECUTE ON FUNCTION fn_change_password(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION fn_change_password(uuid, text, text) TO authenticated;

-- Fix fn_admin_reset_password: same digest() type cast issue.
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

  v_new_hash := encode(digest(p_new_password::bytea, 'sha256'::text), 'hex');

  UPDATE portal_users SET password_hash = v_new_hash
    WHERE lower(username) = lower(p_target_username);

  RETURN FOUND;
END;
$$;

REVOKE EXECUTE ON FUNCTION fn_admin_reset_password(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION fn_admin_reset_password(uuid, text, text) TO authenticated;
