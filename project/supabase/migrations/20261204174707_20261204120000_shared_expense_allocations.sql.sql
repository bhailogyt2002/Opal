/*
# Shared / General Stock expense allocations

1. Plain-English summary
- Bulk material bills and other general expenses live in the `expenses` table and
  are counted once in "Main Expenses". Until now there was no way to attribute
  portions of such a shared bill to individual projects.
- This migration lets an admin allocate parts of a shared (general) expense to
  specific projects. Each allocation is a row in `project_expenses` linked back
  to the shared bill, so it updates that project's expense total WITHOUT being
  added a second time to Main Expenses.

2. Modified tables
- `project_expenses`
  - New nullable column `shared_expense_id` (uuid) referencing `expenses(id)`.
  - NULL (default) = a normal, standalone project expense. Non-NULL = this row
    is an allocation of that shared expense; the shared bill's own amount in
    `expenses` remains the single source of truth for Main Expenses.

3. Data safety
- Additive change only: no existing rows or columns are modified or dropped.
- `ON DELETE CASCADE`: if the shared bill in `expenses` is deleted, its project
  allocations are removed with it, so no orphaned allocation rows can remain.

4. Security
- No new grants or policies: `project_expenses` already has RLS enabled with
  CRUD grants for anon + authenticated, which is the existing app-wide model.
- An index on `shared_expense_id` keeps per-bill allocation lookups fast.
*/

ALTER TABLE project_expenses
  ADD COLUMN IF NOT EXISTS shared_expense_id uuid REFERENCES expenses(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_project_expenses_shared_expense
  ON project_expenses (shared_expense_id);
