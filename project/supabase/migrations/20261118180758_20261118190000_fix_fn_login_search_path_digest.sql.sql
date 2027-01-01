/*
# Fix login failure: fn_login could not find the password digest function

## 1. Problem
Logging in as admin or supervisor failed with an internal database error, which the
portal surfaced as "Unable to reach the database server".

Root cause: the most recent change to `fn_login` (the avatar/profile update) pinned
its search path to `public` only:

    SET search_path TO 'public'

but the pgcrypto `digest(text, text)` function used for SHA-256 password hashing
lives in the `extensions` schema. With `extensions` missing from the search path,
every call failed with:

    ERROR: function digest(text, unknown) does not exist

The other password functions (`fn_change_password`,
`fn_admin_reset_password_verified`) already declare
`SET search_path TO 'public', 'extensions'` and were unaffected.

## 2. Changes
- Recreates `public.fn_login(p_username text, p_password text)` with the search path
  corrected to `'public', 'extensions'` and the digest call fully qualified as
  `extensions.digest(...)` so it works regardless of search-path resolution.
- Logic otherwise unchanged: case-insensitive username lookup, SHA-256 hash compare,
  returns `{success:false}` on bad credentials, or `{success:true, user:{...}}`
  including `display_name` and `avatar_path`.
- Re-asserts the existing privilege grants: EXECUTE revoked from PUBLIC, granted to
  `anon` and `authenticated` (the portal uses custom username/password auth, so all
  client requests run as `anon`).

## 3. Security
- No policy changes; function remains SECURITY DEFINER with a pinned search path.
- Grants unchanged and idempotent.
*/

CREATE OR REPLACE FUNCTION public.fn_login(p_username text, p_password text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_user portal_users%ROWTYPE;
  v_hash text;
BEGIN
  v_hash := encode(extensions.digest(p_password, 'sha256'), 'hex');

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
      'display_name', v_user.display_name,
      'avatar_path', coalesce(v_user.avatar_path, '')
    )
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.fn_login(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_login(text, text) TO anon, authenticated;
