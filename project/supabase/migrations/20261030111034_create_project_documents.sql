/*
# Create project documents table

## Purpose
Each project gets a Documents & Records section that stores uploaded contracts/agreements
and project invoices (PDF or image files stored in R2).

## New Table: project_documents
- `id` (uuid, PK)
- `project_id` (uuid, FK -> projects.id, deleted with the project)
- `kind` (text): 'contract' or 'invoice'
- `title` (text): contract title or invoice number/title
- `document_date` (date, defaults to today)
- `amount` (numeric, default 0): used for invoices
- `payment_status` (text): 'unpaid' | 'partial' | 'paid' (used for invoices)
- `attachment_path` (text): R2 object key for the uploaded file
- `created_at` (timestamptz)

## Security
- RLS enabled.
- Grants and per-verb policies for anon + authenticated, matching the other single-tenant project tables.

## Notes
1. Deleting a project cascades to its documents.
2. Files are stored in R2 under the existing 'projects' folder prefix.
*/

CREATE TABLE IF NOT EXISTS project_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('contract', 'invoice')),
  title text NOT NULL DEFAULT '',
  document_date date NOT NULL DEFAULT CURRENT_DATE,
  amount numeric NOT NULL DEFAULT 0,
  payment_status text NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'partial', 'paid')),
  attachment_path text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE project_documents ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON project_documents TO anon, authenticated;

DROP POLICY IF EXISTS "anon_select_project_documents" ON project_documents;
CREATE POLICY "anon_select_project_documents" ON project_documents FOR SELECT
  TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "anon_insert_project_documents" ON project_documents;
CREATE POLICY "anon_insert_project_documents" ON project_documents FOR INSERT
  TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "anon_update_project_documents" ON project_documents;
CREATE POLICY "anon_update_project_documents" ON project_documents FOR UPDATE
  TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "anon_delete_project_documents" ON project_documents;
CREATE POLICY "anon_delete_project_documents" ON project_documents FOR DELETE
  TO anon, authenticated USING (true);

CREATE INDEX IF NOT EXISTS idx_project_documents_project_id ON project_documents(project_id);
