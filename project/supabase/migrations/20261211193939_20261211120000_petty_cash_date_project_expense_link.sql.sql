/*
# Petty cash: dates, project link, description and expense sync

1. Purpose
- Extend the Petty Cash page so every entry carries a business date, an
  optional project, and an optional description.
- Link spent ("out") entries to a row in `expenses` once the admin verifies
  them, so the same spending can be added to the main expense report exactly
  once (the link prevents duplicates).

2. Modified Tables
- `petty_cash_entries` — new columns, all optional for existing rows:
  - `entry_date` (date, not null, default CURRENT_DATE) — business date of the entry
  - `project_id` (uuid, nullable) — optional project this entry belongs to; FK to
    `projects(id)` ON DELETE SET NULL so deleting a project never deletes cash records
  - `description` (text, not null, default '') — free-text note entered by the user
  - `expense_id` (uuid, nullable) — set when the admin adds this entry to the main
    `expenses` table; FK to `expenses(id)` ON DELETE SET NULL so removing the expense
    clears the link and allows it to be added again

3. Security
- No policy or grant changes: the new columns inherit the table's existing
  grants (SELECT, INSERT, UPDATE, DELETE for `anon`, `authenticated`) and the
  existing per-verb RLS policies.

4. Important notes
- Idempotent: each ADD COLUMN is guarded with IF NOT EXISTS.
- No data is removed or rewritten; existing rows keep working (new columns
  take their defaults / null).
*/

ALTER TABLE petty_cash_entries ADD COLUMN IF NOT EXISTS entry_date date NOT NULL DEFAULT CURRENT_DATE;
ALTER TABLE petty_cash_entries ADD COLUMN IF NOT EXISTS project_id uuid REFERENCES projects(id) ON DELETE SET NULL;
ALTER TABLE petty_cash_entries ADD COLUMN IF NOT EXISTS description text NOT NULL DEFAULT '';
ALTER TABLE petty_cash_entries ADD COLUMN IF NOT EXISTS expense_id uuid REFERENCES expenses(id) ON DELETE SET NULL;
