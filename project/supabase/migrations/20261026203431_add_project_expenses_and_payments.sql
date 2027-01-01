/*
# Add project-scoped expenses and payments tables

## Purpose
Each project (e.g. Mabani Al Sharq) gets its own dedicated ledger for expenses
and incoming client payments, with file/image attachment support via R2.
This enables a per-project financial detail view showing Total Expenses vs
Total Payments Received and the net balance.

## New Tables

### project_expenses
- `id` (uuid, PK)
- `project_id` (uuid, FK → projects.id ON DELETE CASCADE)
- `expense_date` (date, defaults to today)
- `category` (text): fuel | material_purchase | site_expenses | tea_food | miscellaneous
- `amount` (numeric, default 0)
- `currency` (text, default 'AED')
- `notes` (text, default '')
- `attachment_path` (text, default '') — R2 object key for bill/receipt
- `created_at` (timestamptz, default now())

### project_payments
- `id` (uuid, PK)
- `project_id` (uuid, FK → projects.id ON DELETE CASCADE)
- `payment_date` (date, defaults to today)
- `amount` (numeric, default 0)
- `currency` (text, default 'AED')
- `payment_method` (text): cash | bank_transfer | cheque | online | other
- `reference_no` (text, default '')
- `notes` (text, default '')
- `attachment_path` (text, default '') — R2 object key for voucher/receipt
- `created_at` (timestamptz, default now())

## Security
- RLS enabled on both tables.
- Grants: SELECT, INSERT, UPDATE, DELETE to anon, authenticated (single-tenant app, no auth screen).
- Policies: full CRUD for anon + authenticated (intentionally shared data, same pattern as existing expenses/payments tables).

## Notes
1. Attachments use the existing R2 edge function (r2-media) with the 'expenses' and 'payments' folder prefixes already allowlisted. Record IDs are UUIDs so keys never collide with the general expenses/payments tables.
2. Deleting a project cascades to delete its project_expenses and project_payments rows automatically.
*/

CREATE TABLE IF NOT EXISTS project_expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  expense_date date NOT NULL DEFAULT CURRENT_DATE,
  category text NOT NULL DEFAULT 'miscellaneous' CHECK (category IN ('fuel', 'material_purchase', 'site_expenses', 'tea_food', 'miscellaneous')),
  amount numeric NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'AED',
  notes text NOT NULL DEFAULT '',
  attachment_path text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS project_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  payment_date date NOT NULL DEFAULT CURRENT_DATE,
  amount numeric NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'AED',
  payment_method text NOT NULL DEFAULT 'cash' CHECK (payment_method IN ('cash', 'bank_transfer', 'cheque', 'online', 'other')),
  reference_no text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  attachment_path text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE project_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_payments ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON project_expenses TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON project_payments TO anon, authenticated;

DROP POLICY IF EXISTS "anon_select_project_expenses" ON project_expenses;
CREATE POLICY "anon_select_project_expenses" ON project_expenses FOR SELECT
  TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "anon_insert_project_expenses" ON project_expenses;
CREATE POLICY "anon_insert_project_expenses" ON project_expenses FOR INSERT
  TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "anon_update_project_expenses" ON project_expenses;
CREATE POLICY "anon_update_project_expenses" ON project_expenses FOR UPDATE
  TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "anon_delete_project_expenses" ON project_expenses;
CREATE POLICY "anon_delete_project_expenses" ON project_expenses FOR DELETE
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_select_project_payments" ON project_payments;
CREATE POLICY "anon_select_project_payments" ON project_payments FOR SELECT
  TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "anon_insert_project_payments" ON project_payments;
CREATE POLICY "anon_insert_project_payments" ON project_payments FOR INSERT
  TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "anon_update_project_payments" ON project_payments;
CREATE POLICY "anon_update_project_payments" ON project_payments FOR UPDATE
  TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "anon_delete_project_payments" ON project_payments;
CREATE POLICY "anon_delete_project_payments" ON project_payments FOR DELETE
  TO anon, authenticated USING (true);

CREATE INDEX IF NOT EXISTS idx_project_expenses_project_id ON project_expenses(project_id);
CREATE INDEX IF NOT EXISTS idx_project_payments_project_id ON project_payments(project_id);
