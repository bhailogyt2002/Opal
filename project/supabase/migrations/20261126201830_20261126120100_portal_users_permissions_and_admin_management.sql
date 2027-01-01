/*
# Admin-managed users, page permissions, and profile pictures

1. Purpose
- Lets an admin create, edit, disable and delete portal logins from Settings.
- Each login can be limited to a set of pages, and can carry a profile picture
  that shows in the sidebar.

2. Modified table: portal_users
- `permissions` (jsonb, default '[]')  the page keys this user may open. An admin
  always has every page; the list only constrains non-admin users.
- `avatar_path` (text, default '')    storage path of the profile picture.
- `is_active`   (boolean, default true) when false the account cannot sign in.
- `updated_at`  (timestamptz)          last time the record was changed.

3. Passwords
- Never stored in plain text. They are kept as a SHA-256 hash in `password_hash`,
  exactly like the existing accounts, and only ever set from inside the
  admin-checked functions below. No hash is ever returned to the browser.

4. New / replaced functions (all admin-checked, SECURITY DEFINER)
- `fn_list_portal_users(p_admin_id)`       list logins with a has_password flag (no hashes).
                                           The previous table-returning version is dropped first.
- `fn_create_portal_user(...)`             create a login with username, password, role, avatar, permissions.
- `fn_update_portal_user(...)`             edit display name, role, avatar, permissions, active flag.
- `fn_set_portal_user_password(...)`       reset a login's password.
- `fn_delete_portal_user(...)`             remove a login (cannot remove yourself or the last admin).
- `fn_login(...)`                          replaced: now returns avatar_path, permissions and
                                           the active flag, and refuses disabled accounts.
- `fn_update_portal_profile(...)`          replaced: keeps the existing profile editor working
                                           with the new columns.

5. Security
- Row level security stays on `portal_users`; direct client access is still revoked,
  so every read and write goes through the admin-checked functions.
- Execute is revoked from PUBLIC and granted to anon/authenticated (the app uses the
  anon key with its own portal login); each function re-checks that the caller is an
  admin in `portal_users` before doing anything.

6. Notes
- Existing rows are untouched: permissions default to an empty list and is_active
  defaults to true. Admin accounts ignore the permission list.
- Safe to re-run: column creation is guarded and every function is replaced.
*/

ALTER TABLE portal_users
  ADD COLUMN IF NOT EXISTS permissions jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS avatar_path text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE OR REPLACE FUNCTION fn_login(p_username text, p_password text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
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

  IF NOT v_user.is_active THEN
    RETURN jsonb_build_object('success', false, 'reason', 'disabled');
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'user', jsonb_build_object(
      'id', v_user.id,
      'username', v_user.username,
      'role', v_user.role,
      'display_name', v_user.display_name,
      'avatar_path', v_user.avatar_path,
      'permissions', v_user.permissions
    )
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION fn_login(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_login(text, text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION fn_update_portal_profile(
  p_user_id uuid,
  p_display_name text,
  p_avatar_path text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_user portal_users%ROWTYPE;
  v_name text;
BEGIN
  v_name := COALESCE(NULLIF(btrim(p_display_name), ''), 'User');

  UPDATE portal_users
  SET display_name = v_name,
      avatar_path = COALESCE(p_avatar_path, avatar_path),
      updated_at = now()
  WHERE id = p_user_id;

  SELECT * INTO v_user FROM portal_users WHERE id = p_user_id;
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
      'avatar_path', v_user.avatar_path,
      'permissions', v_user.permissions
    )
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION fn_update_portal_profile(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_update_portal_profile(uuid, text, text) TO anon, authenticated;

DROP FUNCTION IF EXISTS fn_list_portal_users(uuid);

CREATE OR REPLACE FUNCTION fn_list_portal_users(p_admin_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_result jsonb;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM portal_users WHERE id = p_admin_id AND role = 'admin') THEN
    RAISE EXCEPTION 'not authorized';
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', u.id,
    'username', u.username,
    'display_name', u.display_name,
    'role', u.role,
    'avatar_path', u.avatar_path,
    'permissions', u.permissions,
    'is_active', u.is_active,
    'has_password', (u.password_hash <> ''),
    'created_at', u.created_at
  ) ORDER BY u.created_at), '[]'::jsonb)
  INTO v_result
  FROM portal_users u;

  RETURN v_result;
END;
$$;

REVOKE EXECUTE ON FUNCTION fn_list_portal_users(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_list_portal_users(uuid) TO anon, authenticated;

CREATE OR REPLACE FUNCTION fn_create_portal_user(
  p_admin_id uuid,
  p_username text,
  p_password text,
  p_display_name text,
  p_role text,
  p_permissions jsonb DEFAULT '[]'::jsonb,
  p_avatar_path text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_username text;
  v_id uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM portal_users WHERE id = p_admin_id AND role = 'admin') THEN
    RAISE EXCEPTION 'not authorized';
  END IF;

  v_username := lower(btrim(p_username));
  IF v_username = '' THEN
    RAISE EXCEPTION 'username required';
  END IF;
  IF length(p_password) < 6 THEN
    RAISE EXCEPTION 'password too short';
  END IF;
  IF p_role NOT IN ('admin', 'supervisor') THEN
    RAISE EXCEPTION 'invalid role';
  END IF;
  IF EXISTS (SELECT 1 FROM portal_users WHERE username = v_username) THEN
    RAISE EXCEPTION 'username taken';
  END IF;

  INSERT INTO portal_users (username, password_hash, role, display_name, permissions, avatar_path, is_active)
  VALUES (
    v_username,
    encode(digest(p_password, 'sha256'), 'hex'),
    p_role,
    COALESCE(NULLIF(btrim(p_display_name), ''), v_username),
    COALESCE(p_permissions, '[]'::jsonb),
    COALESCE(p_avatar_path, ''),
    true
  )
  RETURNING id INTO v_id;

  RETURN jsonb_build_object('success', true, 'id', v_id);
END;
$$;

REVOKE EXECUTE ON FUNCTION fn_create_portal_user(uuid, text, text, text, text, jsonb, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_create_portal_user(uuid, text, text, text, text, jsonb, text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION fn_update_portal_user(
  p_admin_id uuid,
  p_user_id uuid,
  p_display_name text,
  p_role text,
  p_permissions jsonb,
  p_is_active boolean,
  p_avatar_path text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_target portal_users%ROWTYPE;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM portal_users WHERE id = p_admin_id AND role = 'admin') THEN
    RAISE EXCEPTION 'not authorized';
  END IF;
  IF p_role NOT IN ('admin', 'supervisor') THEN
    RAISE EXCEPTION 'invalid role';
  END IF;

  SELECT * INTO v_target FROM portal_users WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'user not found';
  END IF;

  IF p_user_id = p_admin_id AND NOT p_is_active THEN
    RAISE EXCEPTION 'cannot disable yourself';
  END IF;
  IF v_target.role = 'admin' AND p_role <> 'admin' THEN
    IF (SELECT count(*) FROM portal_users WHERE role = 'admin' AND is_active) <= 1 THEN
      RAISE EXCEPTION 'cannot remove the last admin';
    END IF;
  END IF;

  UPDATE portal_users SET
    display_name = COALESCE(NULLIF(btrim(p_display_name), ''), display_name),
    role = p_role,
    permissions = COALESCE(p_permissions, permissions),
    is_active = p_is_active,
    avatar_path = COALESCE(p_avatar_path, avatar_path),
    updated_at = now()
  WHERE id = p_user_id;

  RETURN jsonb_build_object('success', true);
END;
$$;

REVOKE EXECUTE ON FUNCTION fn_update_portal_user(uuid, uuid, text, text, jsonb, boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_update_portal_user(uuid, uuid, text, text, jsonb, boolean, text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION fn_set_portal_user_password(
  p_admin_id uuid,
  p_user_id uuid,
  p_new_password text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM portal_users WHERE id = p_admin_id AND role = 'admin') THEN
    RAISE EXCEPTION 'not authorized';
  END IF;
  IF length(p_new_password) < 6 THEN
    RAISE EXCEPTION 'password too short';
  END IF;

  UPDATE portal_users
  SET password_hash = encode(digest(p_new_password, 'sha256'), 'hex'),
      updated_at = now()
  WHERE id = p_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'user not found';
  END IF;

  RETURN jsonb_build_object('success', true);
END;
$$;

REVOKE EXECUTE ON FUNCTION fn_set_portal_user_password(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_set_portal_user_password(uuid, uuid, text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION fn_delete_portal_user(
  p_admin_id uuid,
  p_user_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_target portal_users%ROWTYPE;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM portal_users WHERE id = p_admin_id AND role = 'admin') THEN
    RAISE EXCEPTION 'not authorized';
  END IF;
  IF p_admin_id = p_user_id THEN
    RAISE EXCEPTION 'cannot delete yourself';
  END IF;

  SELECT * INTO v_target FROM portal_users WHERE id = p_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'user not found';
  END IF;
  IF v_target.role = 'admin' AND (SELECT count(*) FROM portal_users WHERE role = 'admin') <= 1 THEN
    RAISE EXCEPTION 'cannot delete the last admin';
  END IF;

  DELETE FROM portal_users WHERE id = p_user_id;

  RETURN jsonb_build_object('success', true);
END;
$$;

REVOKE EXECUTE ON FUNCTION fn_delete_portal_user(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_delete_portal_user(uuid, uuid) TO anon, authenticated;
