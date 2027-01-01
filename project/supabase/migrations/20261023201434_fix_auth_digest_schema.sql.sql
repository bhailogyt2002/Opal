-- Fix: digest() lives in the "extensions" schema, but fn_login and fn_change_password
-- had search_path = public, so digest() was not found at runtime (error 42883).
-- Also cast the algorithm literal to text to avoid "unknown" type ambiguity.

CREATE OR REPLACE FUNCTION public.fn_login(p_username text, p_password text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_user portal_users%ROWTYPE;
  v_hash text;
BEGIN
  v_hash := encode(digest(p_password::bytea, 'sha256'::text), 'hex');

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

CREATE OR REPLACE FUNCTION public.fn_change_password(p_user_id uuid, p_old text, p_new text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_old_hash text;
  v_new_hash text;
BEGIN
  v_old_hash := encode(digest(p_old::bytea, 'sha256'::text), 'hex');
  v_new_hash := encode(digest(p_new::bytea, 'sha256'::text), 'hex');

  UPDATE portal_users SET password_hash = v_new_hash
    WHERE id = p_user_id AND password_hash = v_old_hash;

  RETURN FOUND;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.fn_change_password FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_change_password TO anon, authenticated;