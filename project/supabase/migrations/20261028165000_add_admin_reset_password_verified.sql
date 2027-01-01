-- New function: reset any user's password with admin current-password verification.
-- Unlike fn_admin_reset_password which only checks admin role, this also
-- verifies the admin's current password before allowing the reset.
CREATE OR REPLACE FUNCTION fn_admin_reset_password_verified(
  p_admin_id uuid,
  p_admin_current_password text,
  p_target_username text,
  p_new_password text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_admin portal_users%ROWTYPE;
  v_admin_hash text;
  v_new_hash text;
BEGIN
  -- Load admin record
  SELECT * INTO v_admin FROM portal_users WHERE id = p_admin_id;
  IF NOT FOUND OR v_admin.role <> 'admin' THEN
    RETURN false;
  END IF;

  -- Verify admin's current password
  v_admin_hash := encode(digest(p_admin_current_password, 'sha256'), 'hex');
  IF v_admin.password_hash <> v_admin_hash THEN
    RETURN false;
  END IF;

  -- Validate new password length
  IF length(p_new_password) < 6 THEN
    RETURN false;
  END IF;

  -- Hash and update target user
  v_new_hash := encode(digest(p_new_password, 'sha256'), 'hex');

  UPDATE portal_users SET password_hash = v_new_hash
    WHERE lower(username) = lower(p_target_username);

  RETURN FOUND;
END;
$$;

REVOKE EXECUTE ON FUNCTION fn_admin_reset_password_verified(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION fn_admin_reset_password_verified(uuid, text, text, text) TO authenticated;
