/*
# Add admin-only user list function

1. New Functions
- `fn_list_portal_users()` → returns id, username, role, display_name for all
  portal_users. SECURITY DEFINER. EXECUTE granted to authenticated only; the
  function body checks the caller's role and returns an empty set for
  non-admins.

2. Security
- REVOKE EXECUTE from PUBLIC, anon.
- GRANT EXECUTE to authenticated.
*/

CREATE OR REPLACE FUNCTION fn_list_portal_users()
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
  SELECT pu.role INTO caller_role FROM portal_users pu WHERE pu.id = auth.uid();
  IF caller_role IS NULL OR caller_role <> 'admin' THEN
    RETURN;
  END IF;

  RETURN QUERY
    SELECT pu.id, pu.username, pu.role, pu.display_name
    FROM portal_users pu
    ORDER BY pu.username;
END;
$$;

REVOKE EXECUTE ON FUNCTION fn_list_portal_users() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION fn_list_portal_users() TO authenticated;
