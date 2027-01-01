/*
# Link portal logins to employee records

1. Summary
   Adds an optional link from a portal login (`portal_users`) to a row in the
   staff table (`employees`). A supervisor login can now point at the employee
   record that holds their phone number, WhatsApp number and attendance, so the
   new Supervisor Home screen can show their own details without any duplicate
   data entry. Nothing is linked automatically: an admin chooses the employee on
   the Users / Portals screen.

2. New columns
- `portal_users.employee_id` (uuid, nullable) — references `employees(id)`.
  `ON DELETE SET NULL`, so deleting an employee never deletes a login; the link
  is simply cleared. Defaults to NULL, meaning "not linked".

3. Modified functions (all replaced, signatures preserved unless noted)
- `fn_login(p_username, p_password)` — the returned user object now also
  contains `employee_id`.
- `fn_update_portal_profile(p_user_id, p_display_name, p_avatar_path)` — the
  returned user object now also contains `employee_id`.
- `fn_list_portal_users(p_admin_id)` — each listed login now includes
  `employee_id`.
- `fn_create_portal_user(...)` — gained a final `p_employee_id uuid` parameter
  and stores it. The previous 7-argument version is dropped first so the new
  signature does not become an ambiguous overload.
- `fn_update_portal_user(...)` — gained a final `p_employee_id uuid` parameter
  and stores it (pass NULL to clear the link). The previous 7-argument version
  is dropped first for the same reason.

4. Validation
- When a non-null `p_employee_id` is supplied, the function checks that the
  employee actually exists and raises 'employee not found' otherwise.

5. Security
- Row level security on `portal_users` is unchanged and stays fully locked down
  (no direct client grants); every read and write still goes through the
  admin-checked SECURITY DEFINER functions.
- Execute is revoked from PUBLIC and granted to anon/authenticated for the new
  function signatures, matching the existing pattern. Each function still
  re-checks that the caller is an admin.
- `employees` is only referenced by foreign key; its own policies are untouched.

6. Notes
- Existing logins keep `employee_id` as NULL, so nothing changes until an admin
  links someone.
- Safe to re-run: the column is added with IF NOT EXISTS, the dropped functions
  are recreated immediately, and no data is deleted.
*/

ALTER TABLE portal_users
  ADD COLUMN IF NOT EXISTS employee_id uuid REFERENCES employees(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS portal_users_employee_idx ON portal_users (employee_id);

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
      'permissions', v_user.permissions,
      'employee_id', v_user.employee_id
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
      'permissions', v_user.permissions,
      'employee_id', v_user.employee_id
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
    'employee_id', u.employee_id,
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

DROP FUNCTION IF EXISTS fn_create_portal_user(uuid, text, text, text, text, jsonb, text);

CREATE OR REPLACE FUNCTION fn_create_portal_user(
  p_admin_id uuid,
  p_username text,
  p_password text,
  p_display_name text,
  p_role text,
  p_permissions jsonb DEFAULT '[]'::jsonb,
  p_avatar_path text DEFAULT '',
  p_employee_id uuid DEFAULT NULL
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
  IF p_employee_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM employees WHERE id = p_employee_id) THEN
    RAISE EXCEPTION 'employee not found';
  END IF;

  INSERT INTO portal_users (username, password_hash, role, display_name, permissions, avatar_path, is_active, employee_id)
  VALUES (
    v_username,
    encode(digest(p_password, 'sha256'), 'hex'),
    p_role,
    COALESCE(NULLIF(btrim(p_display_name), ''), v_username),
    COALESCE(p_permissions, '[]'::jsonb),
    COALESCE(p_avatar_path, ''),
    true,
    p_employee_id
  )
  RETURNING id INTO v_id;

  RETURN jsonb_build_object('success', true, 'id', v_id);
END;
$$;

REVOKE EXECUTE ON FUNCTION fn_create_portal_user(uuid, text, text, text, text, jsonb, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_create_portal_user(uuid, text, text, text, text, jsonb, text, uuid) TO anon, authenticated;

DROP FUNCTION IF EXISTS fn_update_portal_user(uuid, uuid, text, text, jsonb, boolean, text);

CREATE OR REPLACE FUNCTION fn_update_portal_user(
  p_admin_id uuid,
  p_user_id uuid,
  p_display_name text,
  p_role text,
  p_permissions jsonb,
  p_is_active boolean,
  p_avatar_path text DEFAULT NULL,
  p_employee_id uuid DEFAULT NULL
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
  IF p_employee_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM employees WHERE id = p_employee_id) THEN
    RAISE EXCEPTION 'employee not found';
  END IF;

  UPDATE portal_users SET
    display_name = COALESCE(NULLIF(btrim(p_display_name), ''), display_name),
    role = p_role,
    permissions = COALESCE(p_permissions, permissions),
    is_active = p_is_active,
    avatar_path = COALESCE(p_avatar_path, avatar_path),
    employee_id = p_employee_id,
    updated_at = now()
  WHERE id = p_user_id;

  RETURN jsonb_build_object('success', true);
END;
$$;

REVOKE EXECUTE ON FUNCTION fn_update_portal_user(uuid, uuid, text, text, jsonb, boolean, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_update_portal_user(uuid, uuid, text, text, jsonb, boolean, text, uuid) TO anon, authenticated;
