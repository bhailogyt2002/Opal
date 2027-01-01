/*
# Portal sign-up function for the new login/signup page

1. Plain-English summary
- The login screen is being replaced with a combined Login / Sign Up view.
  Sign-in already works through `fn_login`; this migration adds the missing
  half: a secure way for a new staff member to create their own account
  through the sign-up form.

2. New functions
- `fn_signup_portal_user(p_username, p_password)` — SECURITY DEFINER.
  Validates the entry (an email-style identifier of at least 3 characters
  containing "@", and a password of at least 6 characters), rejects an
  already-registered username, and otherwise creates a new portal account
  with the standard staff role. The password is stored as a SHA-256 hash,
  exactly matching how `fn_login` and the password-change functions verify
  it, so the new account signs in with the existing login logic.
  Returns `{success: true}` or `{success: false, reason: 'invalid'|'taken'}`.

3. Security
- No direct table access is granted; `portal_users` keeps its existing
  lock-down and all writes stay inside SECURITY DEFINER functions.
- EXECUTE revoked from PUBLIC and granted to anon + authenticated, matching
  the grant pattern of `fn_login` (the portal client uses the anon key).

4. Notes
- Idempotent: CREATE OR REPLACE FUNCTION only. No schema or data changes.
*/

CREATE OR REPLACE FUNCTION public.fn_signup_portal_user(
  p_username text,
  p_password text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_username text;
BEGIN
  v_username := lower(trim(coalesce(p_username, '')));

  IF length(v_username) < 3 OR position('@' IN v_username) < 2 THEN
    RETURN jsonb_build_object('success', false, 'reason', 'invalid');
  END IF;

  IF p_password IS NULL OR length(p_password) < 6 THEN
    RETURN jsonb_build_object('success', false, 'reason', 'invalid');
  END IF;

  IF EXISTS (SELECT 1 FROM portal_users WHERE username = v_username) THEN
    RETURN jsonb_build_object('success', false, 'reason', 'taken');
  END IF;

  INSERT INTO portal_users (username, password_hash, role, display_name)
  VALUES (
    v_username,
    encode(extensions.digest(p_password, 'sha256'), 'hex'),
    'supervisor',
    initcap(split_part(v_username, '@', 1))
  );

  RETURN jsonb_build_object('success', true);
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.fn_signup_portal_user(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_signup_portal_user(text, text) TO anon, authenticated;
