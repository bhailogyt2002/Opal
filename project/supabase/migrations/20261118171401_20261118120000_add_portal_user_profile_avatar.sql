/*
# Editable portal user profile (display name + avatar)

## Summary
Lets the signed-in portal user (Administrator / Supervisor) change their own
display name and profile picture from the sidebar profile box.

## 1. Modified Tables
- `portal_users`
  - NEW COLUMN `avatar_path` (text, default ''): storage key of the profile
    picture in the private `media` bucket. Empty string means "no picture yet",
    so the UI falls back to the initial-letter avatar.
  - No existing column is dropped, renamed, or retyped. Existing rows keep all
    their data and simply get an empty avatar.

## 2. New Functions
- `fn_update_portal_profile(p_user_id uuid, p_display_name text, p_avatar_path text)`
  - SECURITY DEFINER. Updates the display name (and avatar path when supplied)
    for one portal user and returns the saved values as jsonb:
    `{ success, user: { id, username, role, display_name, avatar_path } }`.
  - Trims the name and rejects an empty name so the sidebar can never lose its
    label. An empty avatar string is a valid value and clears the picture.
  - `p_avatar_path` NULL means "leave the current avatar untouched" so the name
    can be renamed without re-uploading a photo.

## 3. Replaced Functions
- `fn_login` — same behaviour, but the returned `user` object now also includes
  `avatar_path` so the sidebar can render the saved picture on sign-in.

## 4. Security
- `portal_users` already has RLS enabled with direct client access revoked; that
  is unchanged. All reads/writes still go through SECURITY DEFINER functions.
- Both functions are `SECURITY DEFINER` with `SET search_path = public`.
- EXECUTE is revoked from PUBLIC and granted to `anon` + `authenticated`, which
  matches the existing portal functions (`fn_login`, `fn_change_password`): the
  portal authenticates with its own username/password RPC rather than Supabase
  Auth, so requests arrive as `anon`.
- `avatar_path` stores a storage key only. Uploads go to the private `media`
  bucket, which already restricts reads to signed URLs.

## 5. Notes
- Idempotent: uses `IF NOT EXISTS` for the column and `CREATE OR REPLACE` for
  the functions.
- No data is deleted or overwritten by this migration.
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'portal_users'
      AND column_name = 'avatar_path'
  ) THEN
    ALTER TABLE public.portal_users ADD COLUMN avatar_path text NOT NULL DEFAULT '';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.fn_update_portal_profile(
  p_user_id uuid,
  p_display_name text,
  p_avatar_path text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name text;
  v_user portal_users%ROWTYPE;
BEGIN
  v_name := btrim(coalesce(p_display_name, ''));

  IF v_name = '' THEN
    RETURN jsonb_build_object('success', false, 'reason', 'name_required');
  END IF;

  IF length(v_name) > 80 THEN
    v_name := left(v_name, 80);
  END IF;

  UPDATE portal_users
     SET display_name = v_name,
         avatar_path = CASE
                         WHEN p_avatar_path IS NULL THEN avatar_path
                         ELSE coalesce(p_avatar_path, '')
                       END
   WHERE id = p_user_id
  RETURNING * INTO v_user;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'reason', 'not_found');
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
$$;

REVOKE EXECUTE ON FUNCTION public.fn_update_portal_profile(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_update_portal_profile(uuid, text, text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.fn_login(p_username text, p_password text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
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
$$;

REVOKE EXECUTE ON FUNCTION public.fn_login(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_login(text, text) TO anon, authenticated;
