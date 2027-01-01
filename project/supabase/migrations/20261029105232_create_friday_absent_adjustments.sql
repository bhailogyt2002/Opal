/*
# Friday absent adjustments

1. New Table
- `friday_absent_adjustments`: an admin-made change to the automatically linked Friday absents for one employee.
  - `employee_id` links to the employee.
  - `friday_date` is the Friday being adjusted.
  - `kind` is `relief` (the auto-linked Friday is waived and does not count) or `manual` (an extra Friday absent added by the admin).
  - `reason` is an optional note.
  - One adjustment per employee per Friday.

2. Security
- Row level security is enabled.
- Access is granted to anon and authenticated, matching the attendance table, because the portal uses the anon key.
- Separate policies for select, insert, update and delete.

3. Notes
- Actual absents remain in the attendance table and are never changed by this table.
*/

CREATE TABLE IF NOT EXISTS friday_absent_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  friday_date date NOT NULL,
  kind text NOT NULL CHECK (kind IN ('relief', 'manual')),
  reason text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (employee_id, friday_date)
);

CREATE INDEX IF NOT EXISTS friday_absent_adjustments_employee_idx ON friday_absent_adjustments (employee_id);

ALTER TABLE friday_absent_adjustments ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON friday_absent_adjustments TO anon, authenticated;

DROP POLICY IF EXISTS "anon_select_friday_adjustments" ON friday_absent_adjustments;
CREATE POLICY "anon_select_friday_adjustments" ON friday_absent_adjustments FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_friday_adjustments" ON friday_absent_adjustments;
CREATE POLICY "anon_insert_friday_adjustments" ON friday_absent_adjustments FOR INSERT
  TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_friday_adjustments" ON friday_absent_adjustments;
CREATE POLICY "anon_update_friday_adjustments" ON friday_absent_adjustments FOR UPDATE
  TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon_delete_friday_adjustments" ON friday_absent_adjustments;
CREATE POLICY "anon_delete_friday_adjustments" ON friday_absent_adjustments FOR DELETE
  TO anon, authenticated USING (true);
