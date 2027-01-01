-- fn_admin_reset_password trusts a caller-supplied admin id, so anonymous
-- callers could reset any password. The app now uses
-- fn_admin_reset_password_verified (which requires the admin's password).
REVOKE EXECUTE ON FUNCTION fn_admin_reset_password(uuid, text, text) FROM anon, authenticated;
