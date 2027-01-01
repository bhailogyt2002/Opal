/*
# Add employee document expiry dates and more document types

1. New column
- `employee_documents.expiry_date` (date, nullable) — the date a visa, Emirates ID,
  passport, labour card, or other document expires. NULL means no expiry is tracked.

2. Existing column change (non-destructive)
- Widen `doc_type` to also allow: `passport`, `labour_card`, `emirates_id`, `visa`,
  `contract`, `other`. Existing rows are untouched; the CHECK is replaced with a
  broader one so users can now categorise all supported document types.

3. Security
- No RLS/policy change; the table already allows anon + authenticated CRUD.
*/

-- Widen the doc_type check to include the new document kinds.
ALTER TABLE employee_documents
  DROP CONSTRAINT IF EXISTS employee_documents_doc_type_check;

ALTER TABLE employee_documents
  ADD CONSTRAINT employee_documents_doc_type_check
  CHECK (doc_type IN ('visa', 'emirates_id', 'passport', 'labour_card', 'contract', 'other', 'id'));

-- Add expiry_date only if it does not already exist.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'employee_documents'
      AND column_name = 'expiry_date'
  ) THEN
    ALTER TABLE employee_documents ADD COLUMN expiry_date date;
  END IF;
END $$;
