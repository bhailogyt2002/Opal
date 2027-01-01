/*
# Password-protected document vaults (Company and Personal)

1. New Tables
- `document_vaults`: the two vaults ("company" and "personal"), each with a label and a password stored only as a SHA-256 hash.
- `document_categories`: user-defined categories inside a vault (for example "Trade License", "Passports"). Names are unique per vault.
- `vault_documents`: files (PDF or image) stored inside a category, with a title, storage key, file type and size.

2. Security
- Row level security is enabled on all three tables and no policies are granted to the browser roles, so the browser cannot read or write these tables directly.
- Every read and write goes through functions that check the vault password first. Wrong passwords are rejected with a generic error.
- The default passwords are set in this migration. Users can change them with the change-password function.

3. Functions
- `fn_vault_check`: returns whether a password unlocks a vault.
- `fn_vault_snapshot`: returns the vault's categories and documents after a successful password check.
- `fn_vault_add_category`, `fn_vault_delete_category`: create or remove a category. Deleting a category also removes its documents and returns their storage keys so the files can be deleted.
- `fn_vault_add_document`, `fn_vault_delete_document`: add a document record or remove one (returns its storage key).
- `fn_vault_change_password`: changes a vault password after checking the current one. New passwords must be at least 6 characters.
- `fn_vault_assert` is internal and not callable from the browser.

4. Notes
- The default passwords should be changed after the first sign-in to the Documents page.
*/

CREATE TABLE IF NOT EXISTS document_vaults (
  id text PRIMARY KEY CHECK (id IN ('company', 'personal')),
  label text NOT NULL,
  password_hash text NOT NULL
);

CREATE TABLE IF NOT EXISTS document_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vault_id text NOT NULL REFERENCES document_vaults(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 60),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (vault_id, name)
);

CREATE TABLE IF NOT EXISTS vault_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vault_id text NOT NULL REFERENCES document_vaults(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES document_categories(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(btrim(title)) > 0),
  file_path text NOT NULL,
  mime_type text NOT NULL DEFAULT '',
  file_size bigint NOT NULL DEFAULT 0 CHECK (file_size >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS vault_documents_category_idx ON vault_documents (category_id, created_at DESC);

ALTER TABLE document_vaults ENABLE ROW LEVEL SECURITY;
ALTER TABLE document_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE vault_documents ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON document_vaults, document_categories, vault_documents FROM anon, authenticated;

INSERT INTO document_vaults (id, label, password_hash) VALUES
  ('company', 'Company Documents', encode(extensions.digest('company123', 'sha256'), 'hex')),
  ('personal', 'Personal Documents', encode(extensions.digest('personal123', 'sha256'), 'hex'))
ON CONFLICT (id) DO NOTHING;

CREATE OR REPLACE FUNCTION fn_vault_assert(p_vault text, p_password text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM document_vaults
    WHERE id = p_vault
      AND password_hash = encode(extensions.digest(COALESCE(p_password, ''), 'sha256'), 'hex')
  ) THEN
    RAISE EXCEPTION 'invalid vault password';
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION fn_vault_assert(text, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION fn_vault_check(p_vault text, p_password text)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
  SELECT EXISTS (
    SELECT 1 FROM document_vaults
    WHERE id = p_vault
      AND password_hash = encode(extensions.digest(COALESCE(p_password, ''), 'sha256'), 'hex')
  );
$$;

CREATE OR REPLACE FUNCTION fn_vault_snapshot(p_vault text, p_password text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  PERFORM fn_vault_assert(p_vault, p_password);
  RETURN jsonb_build_object(
    'categories', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) ORDER BY c.name)
      FROM document_categories c WHERE c.vault_id = p_vault
    ), '[]'::jsonb),
    'documents', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', d.id, 'category_id', d.category_id, 'title', d.title, 'file_path', d.file_path,
        'mime_type', d.mime_type, 'file_size', d.file_size, 'created_at', d.created_at
      ) ORDER BY d.created_at DESC)
      FROM vault_documents d WHERE d.vault_id = p_vault
    ), '[]'::jsonb)
  );
END;
$$;

CREATE OR REPLACE FUNCTION fn_vault_add_category(p_vault text, p_password text, p_name text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_id uuid;
BEGIN
  PERFORM fn_vault_assert(p_vault, p_password);
  INSERT INTO document_categories (vault_id, name)
  VALUES (p_vault, btrim(p_name))
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION fn_vault_delete_category(p_vault text, p_password text, p_category_id uuid)
RETURNS text[]
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_paths text[];
BEGIN
  PERFORM fn_vault_assert(p_vault, p_password);
  IF NOT EXISTS (SELECT 1 FROM document_categories WHERE id = p_category_id AND vault_id = p_vault) THEN
    RAISE EXCEPTION 'category not found';
  END IF;
  SELECT COALESCE(array_agg(file_path), '{}') INTO v_paths
  FROM vault_documents WHERE category_id = p_category_id AND vault_id = p_vault;
  DELETE FROM document_categories WHERE id = p_category_id AND vault_id = p_vault;
  RETURN v_paths;
END;
$$;

CREATE OR REPLACE FUNCTION fn_vault_add_document(
  p_vault text,
  p_password text,
  p_category_id uuid,
  p_title text,
  p_file_path text,
  p_mime_type text,
  p_file_size bigint
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_id uuid;
BEGIN
  PERFORM fn_vault_assert(p_vault, p_password);
  IF NOT EXISTS (SELECT 1 FROM document_categories WHERE id = p_category_id AND vault_id = p_vault) THEN
    RAISE EXCEPTION 'category not found';
  END IF;
  INSERT INTO vault_documents (vault_id, category_id, title, file_path, mime_type, file_size)
  VALUES (p_vault, p_category_id, btrim(p_title), p_file_path, COALESCE(p_mime_type, ''), COALESCE(p_file_size, 0))
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION fn_vault_delete_document(p_vault text, p_password text, p_document_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_path text;
BEGIN
  PERFORM fn_vault_assert(p_vault, p_password);
  DELETE FROM vault_documents WHERE id = p_document_id AND vault_id = p_vault
  RETURNING file_path INTO v_path;
  IF v_path IS NULL THEN
    RAISE EXCEPTION 'document not found';
  END IF;
  RETURN v_path;
END;
$$;

CREATE OR REPLACE FUNCTION fn_vault_change_password(p_vault text, p_password text, p_new_password text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  PERFORM fn_vault_assert(p_vault, p_password);
  IF length(COALESCE(p_new_password, '')) < 6 THEN
    RAISE EXCEPTION 'new password must be at least 6 characters';
  END IF;
  UPDATE document_vaults
  SET password_hash = encode(extensions.digest(p_new_password, 'sha256'), 'hex')
  WHERE id = p_vault;
  RETURN true;
END;
$$;

GRANT EXECUTE ON FUNCTION fn_vault_check(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION fn_vault_snapshot(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION fn_vault_add_category(text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION fn_vault_delete_category(text, text, uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION fn_vault_add_document(text, text, uuid, text, text, text, bigint) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION fn_vault_delete_document(text, text, uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION fn_vault_change_password(text, text, text) TO anon, authenticated;
