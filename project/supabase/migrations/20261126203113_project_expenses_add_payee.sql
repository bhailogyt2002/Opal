/*
# Add a payee/vendor column to project expenses

1. Summary
This migration adds an optional "payee" (vendor / supplier) field to project
expenses, so the project expense form can use the exact same shared form as the
supervisor bill submission form and the Expenses page. Until now only
supervisor bills carried a payee, which meant the project expense form had to
hide that field.

2. Modified Tables
- `project_expenses`
  - `payee` (text, not null, default '') — the vendor, supplier or person the
    project expense was paid to. Existing rows keep an empty value.

3. Security
- No change to row level security. The existing RLS policies on
  `project_expenses` stay exactly as they are.
- The column is covered by the table-level INSERT/UPDATE grants already held by
  `anon` and `authenticated`, so no new grant is required.

4. Notes
- Additive only. No column is dropped, renamed or retyped, so no existing data
  is affected.
- Safe to re-run: the column is only added when it does not already exist.
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'project_expenses' AND column_name = 'payee'
  ) THEN
    ALTER TABLE public.project_expenses ADD COLUMN payee text NOT NULL DEFAULT '';
  END IF;
END $$;
