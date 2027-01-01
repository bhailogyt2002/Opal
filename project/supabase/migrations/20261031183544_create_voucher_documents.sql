/*
# Create voucher_documents table for saved Quotations, Invoices and Agreements

1. New Tables
- `voucher_documents`
  - `id` (uuid, primary key, generated)
  - `kind` (text, one of 'quotation', 'invoice', 'agreement')
  - `title` (text, display name shown in lists)
  - `document` (jsonb, the full bilingual document content built in the Voucher Vault editor)
  - `project_id` (uuid, nullable, references projects.id). NULL means the document is Unassigned.
  - `created_at` / `updated_at` (timestamptz)

2. Security
- Row level security is enabled on `voucher_documents`.
- The app has no sign-in screen and uses the anon key, so policies apply to `anon` and `authenticated`.
- Grants: SELECT, INSERT, UPDATE to `anon` and `authenticated`. No DELETE grant.
- IMPORTANT: because the app uses the anon key, anyone holding the public anon key can read and modify these documents. Admin-only access is enforced in the interface only.

3. Notes
- Deleting a project sets `project_id` back to NULL, so its documents return to Unassigned instead of being lost.
- Index on `project_id` for the per-project lookup.
- This is a separate table from the existing `vault_documents` table used by the document vault.
*/

CREATE TABLE IF NOT EXISTS voucher_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('quotation', 'invoice', 'agreement')),
  title text NOT NULL DEFAULT '',
  document jsonb NOT NULL,
  project_id uuid NULL REFERENCES projects(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS voucher_documents_project_id_idx ON voucher_documents (project_id);

ALTER TABLE voucher_documents ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE ON voucher_documents TO anon, authenticated;

DROP POLICY IF EXISTS "anon_select_voucher_documents" ON voucher_documents;
CREATE POLICY "anon_select_voucher_documents" ON voucher_documents FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_voucher_documents" ON voucher_documents;
CREATE POLICY "anon_insert_voucher_documents" ON voucher_documents FOR INSERT
  TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_voucher_documents" ON voucher_documents;
CREATE POLICY "anon_update_voucher_documents" ON voucher_documents FOR UPDATE
  TO anon, authenticated USING (true) WITH CHECK (true);
