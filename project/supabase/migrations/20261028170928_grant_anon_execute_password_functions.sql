-- Grant EXECUTE on password functions to anon role.
-- This app uses a custom auth system (portal_users table), not Supabase Auth,
-- so the browser client always calls as the anon role. The functions are
-- SECURITY DEFINER with internal authorization checks (admin role verification,
-- current password verification), so granting anon EXECUTE is safe.
GRANT EXECUTE ON FUNCTION fn_change_password(uuid, text, text) TO anon;
GRANT EXECUTE ON FUNCTION fn_admin_reset_password(uuid, text, text) TO anon;
GRANT EXECUTE ON FUNCTION fn_admin_reset_password_verified(uuid, text, text, text) TO anon;
