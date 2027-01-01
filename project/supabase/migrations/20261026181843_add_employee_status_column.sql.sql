/*
# Add employee work status column

1. New Columns
- `employees.status` (text, NOT NULL, default 'active')
  Tracks each employee's current work status. Allowed values:
    - 'active'   — currently working
    - 'on_leave' — on vacation / leave
    - 'inactive' — no longer with the company (left)

2. Backfill
- Existing rows get the default 'active' value via the column default,
  so no separate UPDATE is needed.

3. Security
- No changes to existing RLS policies or grants. The employees table
  already allows anon + authenticated full CRUD (USING (true)), which is
  the app's shared-data model. The new column is covered automatically by
  the existing table-level grants and permissive policies.
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'employees' AND column_name = 'status'
  ) THEN
    ALTER TABLE employees
      ADD COLUMN status text NOT NULL DEFAULT 'active'
      CHECK (status IN ('active', 'on_leave', 'inactive'));
  END IF;
END $$;
