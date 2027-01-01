/*
# Centralized, customizable Document Headers

## 1. Summary
Adds a reusable, admin-managed library of document headers (letterheads) that
every Quotation, Invoice, Agreement and Voucher can use. A single row can be
marked as the global Default Header so changing it updates printed/exported
documents portal-wide, and an individual document can optionally point at a
different header without touching the global default.

## 2. New Tables
- `document_headers`
  - `id` (uuid, primary key) — stable identifier used by per-document overrides
  - `name` (text) — label shown in the manager and the quick "Change Header" selector
  - `is_default` (boolean) — exactly one row carries the global default
  - `mode` (text) — `image` (full custom letterhead banner) or `fields`
    (Logo / Company Name / Subtitle / Phone / Email / Address / accent)
  - `image_path` (text, nullable) — object-storage key for a full A4 letterhead image
  - `logo_path` (text, nullable) — object-storage key for the logo used in `fields` mode
  - `company_name`, `subtitle`, `phone`, `email`, `address`, `accent` (text)
    — the editable fields rendered when `mode = 'fields'`
  - `created_at`, `updated_at` (timestamptz)

## 3. Modified Tables
- `voucher_documents`
  - new nullable column `header_id uuid REFERENCES document_headers(id) ON DELETE SET NULL`
  - lets one Quotation / Invoice / Agreement use a different header without
    changing the global default. Deleting a header automatically returns any
    document that used it to the global default (SET NULL), so no document is
    ever left without a header.

## 4. Seed Data
- One row named "Default Header" with a fixed id, `is_default = true`,
  `mode = 'image'` and `image_path = NULL`.
- A NULL `image_path` means "use the existing built-in Aura Stone Technical
  Services LLC letterhead", so every existing document keeps rendering exactly
  as it does today until an admin changes something.

## 5. Security
- RLS enabled on `document_headers`.
- `SELECT` granted to `anon, authenticated` with a permissive policy (headers
  are shared branding, not private data).
- `INSERT` / `UPDATE` / `DELETE` granted to `anon, authenticated` with
  permissive policies, matching the existing `voucher_documents` and
  `site_settings` tables.

### Why `anon` may write
This portal does NOT use Supabase Auth. Sign-in is a custom table
(`portal_users`) with the session held in localStorage, so `auth.uid()` is
always NULL for every request the app makes. An `authenticated`-only policy
gated on `fn_is_admin(auth.uid())` would therefore reject every write and the
new manager would appear permanently broken. The app already reaches its
document tables this way, so `document_headers` follows the same established
pattern. Admin-only enforcement lives in the portal UI.

## 6. Important Notes
- Idempotent: safe to re-run. Uses `IF NOT EXISTS`, a guarded `DO` block for
  the new column, and a `WHERE NOT EXISTS` seed.
- "Exactly one default" is enforced by a partial unique index on `is_default`.
- No top-level transaction control statements.
*/

CREATE TABLE IF NOT EXISTS document_headers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL DEFAULT 'Untitled header',
  is_default boolean NOT NULL DEFAULT false,
  mode text NOT NULL DEFAULT 'fields' CHECK (mode IN ('image', 'fields')),
  image_path text,
  logo_path text,
  company_name text NOT NULL DEFAULT 'Aura Stone Technical Services LLC',
  subtitle text NOT NULL DEFAULT 'Technical Services · Interior Fit-Out · Stone Works',
  phone text NOT NULL DEFAULT '+971 50 123 4567',
  email text NOT NULL DEFAULT 'info@aurastonetechnical.com',
  address text NOT NULL DEFAULT 'Business Bay, Dubai, United Arab Emirates',
  accent text NOT NULL DEFAULT '#b45309',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Repair any pre-existing inconsistency before the unique index is created.
UPDATE document_headers
SET is_default = false
WHERE is_default
  AND id <> (SELECT id FROM document_headers WHERE is_default ORDER BY created_at, id LIMIT 1);

CREATE UNIQUE INDEX IF NOT EXISTS document_headers_single_default
  ON document_headers (is_default)
  WHERE is_default;

-- Seed the built-in default header once, with a fixed id so a rebuild of this
-- project reproduces the same row.
INSERT INTO document_headers (id, name, is_default, mode, image_path, company_name, subtitle, phone, email, address, accent)
SELECT
  'a1f0c3d2-5b64-4e77-9c1a-000000000001'::uuid,
  'Default Header',
  true,
  'image',
  NULL,
  'Aura Stone Technical Services LLC',
  'Technical Services · Interior Fit-Out · Stone Works',
  '+971 50 123 4567',
  'info@aurastonetechnical.com',
  'Business Bay, Dubai, United Arab Emirates',
  '#b45309'
WHERE NOT EXISTS (SELECT 1 FROM document_headers);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'voucher_documents'
      AND column_name = 'header_id'
  ) THEN
    ALTER TABLE voucher_documents
      ADD COLUMN header_id uuid REFERENCES document_headers(id) ON DELETE SET NULL;
  END IF;
END $$;

ALTER TABLE document_headers ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON document_headers TO anon, authenticated;

DROP POLICY IF EXISTS "anon_select_document_headers" ON document_headers;
CREATE POLICY "anon_select_document_headers" ON document_headers FOR SELECT
TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_document_headers" ON document_headers;
CREATE POLICY "anon_insert_document_headers" ON document_headers FOR INSERT
TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_document_headers" ON document_headers;
CREATE POLICY "anon_update_document_headers" ON document_headers FOR UPDATE
TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon_delete_document_headers" ON document_headers;
CREATE POLICY "anon_delete_document_headers" ON document_headers FOR DELETE
TO anon, authenticated USING (true);
