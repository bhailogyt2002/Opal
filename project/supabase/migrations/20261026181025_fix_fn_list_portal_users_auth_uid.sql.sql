/*
# Fix fn_list_portal_users to use caller-provided admin id

1. Problem
- `fn_list_portal_users()` relied on `auth.uid()` to determine the caller's
  role. The Aurastone portal uses a custom, localStorage-based auth flow with
  no Supabase Auth session, so `auth.uid()` always returns NULL. The function
  therefore returned an empty set for every caller, and the Settings panel
  showed "No user accounts found."

2. Fix
- Replace `fn_list_portal_users()` with a new signature that takes the
  caller's portal user id as an argument (`p_caller_id uuid`), mirroring the
  pattern already used by `fn_admin_reset_password(p_admin_id, ...)`.
- The body verifies the caller exists AND has role = 'admin' before returning
  the list of portal users. Non-admins get an empty set.

3. Security
- SECURITY DEFINER; EXECUTE revoked from PUBLIC/anon, granted to
  `authenticated` + `anon` (the anon-key client calls this RPC). The
  function's internal role check still gates the output, so a non-admin
  caller receives nothing regardless of role.
*/

DROP FUNCTION IF EXISTS fn_list_portal_users();

CREATE OR REPLACE FUNCTION fn_list_portal_users(p_caller_id uuid)
RETURNS TABLE (
  v_id uuid,
  v_username text,
  v_role text,
  v_display_name text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  caller_role text;
BEGIN
  SELECT pu.role INTO caller_role FROM portal_users pu WHERE pu.id = p_caller_id;
  IF caller_role IS NULL OR caller_role <> 'admin' THEN
    RETURN;
  END IF;

  RETURN QUERY
    SELECT pu.id, pu.username, pu.role, pu.display_name
    FROM portal_users pu
    ORDER BY pu.username;
END;
$$;

REVOKE EXECUTE ON FUNCTION fn_list_portal_users(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION fn_list_portal_users(uuid) TO authenticated, anon;
