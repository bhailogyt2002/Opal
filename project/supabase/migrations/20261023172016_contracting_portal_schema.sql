/*
# Contracting Business Portal - Full Schema

1. New Tables
- `employees`: Staff/labour database with role, rates, contact, joining date
- `attendance`: Daily attendance log (present/absent/half-day/leave), overtime, advance
- `projects`: Construction project portfolio with status, photos (jsonb array of storage paths)
- `payments`: Incoming client payment vouchers
- `inventory`: Scaffolding & construction material stock tracking
- `expenses`: Daily business expenses by category
- `employee_documents`: Document attachments (visa, ID, contracts) with storage path

2. Storage
- `documents` bucket: employee documents
- `project-photos` bucket: project portfolio photos

3. Security
- Single-tenant (no auth). All tables use `TO anon, authenticated` with USING(true).
- Storage buckets are public-read, authenticated-write.
*/

-- Employees
CREATE TABLE IF NOT EXISTS employees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  role text NOT NULL DEFAULT '',
  pay_type text NOT NULL DEFAULT 'daily' CHECK (pay_type IN ('daily','monthly')),
  rate numeric NOT NULL DEFAULT 0,
  phone text DEFAULT '',
  email text DEFAULT '',
  joining_date date NOT NULL DEFAULT CURRENT_DATE,
  overtime_rate numeric NOT NULL DEFAULT 0,
  notes text DEFAULT '',
  created_at timestamptz DEFAULT now()
);
ALTER TABLE employees ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON employees TO anon, authenticated;
DROP POLICY IF EXISTS "anon_crud_employees" ON employees;
CREATE POLICY "anon_crud_employees" ON employees FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "anon_insert_employees" ON employees;
CREATE POLICY "anon_insert_employees" ON employees FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "anon_update_employees" ON employees;
CREATE POLICY "anon_update_employees" ON employees FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "anon_delete_employees" ON employees;
CREATE POLICY "anon_delete_employees" ON employees FOR DELETE TO anon, authenticated USING (true);

-- Attendance
CREATE TABLE IF NOT EXISTS attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  date date NOT NULL,
  status text NOT NULL DEFAULT 'present' CHECK (status IN ('present','absent','half_day','leave')),
  overtime_hours numeric NOT NULL DEFAULT 0,
  advance_payment numeric NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'PKR',
  notes text DEFAULT '',
  created_at timestamptz DEFAULT now(),
  UNIQUE (employee_id, date)
);
ALTER TABLE attendance ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON attendance TO anon, authenticated;
CREATE INDEX IF NOT EXISTS idx_attendance_date ON attendance(date);
CREATE INDEX IF NOT EXISTS idx_attendance_employee ON attendance(employee_id);
DROP POLICY IF EXISTS "anon_crud_attendance" ON attendance;
CREATE POLICY "anon_crud_attendance" ON attendance FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "anon_insert_attendance" ON attendance;
CREATE POLICY "anon_insert_attendance" ON attendance FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "anon_update_attendance" ON attendance;
CREATE POLICY "anon_update_attendance" ON attendance FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "anon_delete_attendance" ON attendance;
CREATE POLICY "anon_delete_attendance" ON attendance FOR DELETE TO anon, authenticated USING (true);

-- Projects
CREATE TABLE IF NOT EXISTS projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  location text DEFAULT '',
  client_name text DEFAULT '',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed')),
  start_date date,
  end_date date,
  description text DEFAULT '',
  photos jsonb NOT NULL DEFAULT '[]'::jsonb,
  budget numeric NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'PKR',
  created_at timestamptz DEFAULT now()
);
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON projects TO anon, authenticated;
DROP POLICY IF EXISTS "anon_crud_projects" ON projects;
CREATE POLICY "anon_crud_projects" ON projects FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "anon_insert_projects" ON projects;
CREATE POLICY "anon_insert_projects" ON projects FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "anon_update_projects" ON projects;
CREATE POLICY "anon_update_projects" ON projects FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "anon_delete_projects" ON projects;
CREATE POLICY "anon_delete_projects" ON projects FOR DELETE TO anon, authenticated USING (true);

-- Payments / Vouchers
CREATE TABLE IF NOT EXISTS payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  voucher_no text NOT NULL,
  payment_date date NOT NULL,
  client_name text NOT NULL DEFAULT '',
  project_id uuid REFERENCES projects(id) ON DELETE SET NULL,
  amount numeric NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'PKR',
  payment_method text NOT NULL DEFAULT 'cash' CHECK (payment_method IN ('cash','bank_transfer','cheque','online','other')),
  notes text DEFAULT '',
  created_at timestamptz DEFAULT now()
);
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON payments TO anon, authenticated;
CREATE INDEX IF NOT EXISTS idx_payments_date ON payments(payment_date);
CREATE INDEX IF NOT EXISTS idx_payments_project ON payments(project_id);
DROP POLICY IF EXISTS "anon_crud_payments" ON payments;
CREATE POLICY "anon_crud_payments" ON payments FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "anon_insert_payments" ON payments;
CREATE POLICY "anon_insert_payments" ON payments FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "anon_update_payments" ON payments;
CREATE POLICY "anon_update_payments" ON payments FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "anon_delete_payments" ON payments;
CREATE POLICY "anon_delete_payments" ON payments FOR DELETE TO anon, authenticated USING (true);

-- Inventory
CREATE TABLE IF NOT EXISTS inventory (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  category text NOT NULL DEFAULT 'general' CHECK (category IN ('scaffolding','cement','steel','bricks','tools','other')),
  total_qty numeric NOT NULL DEFAULT 0,
  dispatched_qty numeric NOT NULL DEFAULT 0,
  returned_qty numeric NOT NULL DEFAULT 0,
  damaged_qty numeric NOT NULL DEFAULT 0,
  unit text NOT NULL DEFAULT 'pcs',
  unit_cost numeric NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'PKR',
  notes text DEFAULT '',
  created_at timestamptz DEFAULT now()
);
ALTER TABLE inventory ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON inventory TO anon, authenticated;
DROP POLICY IF EXISTS "anon_crud_inventory" ON inventory;
CREATE POLICY "anon_crud_inventory" ON inventory FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "anon_insert_inventory" ON inventory;
CREATE POLICY "anon_insert_inventory" ON inventory FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "anon_update_inventory" ON inventory;
CREATE POLICY "anon_update_inventory" ON inventory FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "anon_delete_inventory" ON inventory;
CREATE POLICY "anon_delete_inventory" ON inventory FOR DELETE TO anon, authenticated USING (true);

-- Expenses
CREATE TABLE IF NOT EXISTS expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  expense_date date NOT NULL,
  category text NOT NULL DEFAULT 'miscellaneous' CHECK (category IN ('fuel','material_purchase','site_expenses','tea_food','miscellaneous')),
  amount numeric NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'PKR',
  description text DEFAULT '',
  payee text DEFAULT '',
  created_at timestamptz DEFAULT now()
);
ALTER TABLE expenses ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON expenses TO anon, authenticated;
CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(expense_date);
DROP POLICY IF EXISTS "anon_crud_expenses" ON expenses;
CREATE POLICY "anon_crud_expenses" ON expenses FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "anon_insert_expenses" ON expenses;
CREATE POLICY "anon_insert_expenses" ON expenses FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "anon_update_expenses" ON expenses;
CREATE POLICY "anon_update_expenses" ON expenses FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "anon_delete_expenses" ON expenses;
CREATE POLICY "anon_delete_expenses" ON expenses FOR DELETE TO anon, authenticated USING (true);

-- Employee Documents
CREATE TABLE IF NOT EXISTS employee_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  doc_type text NOT NULL DEFAULT 'other' CHECK (doc_type IN ('visa','id','contract','other')),
  file_name text NOT NULL,
  file_path text NOT NULL,
  uploaded_at timestamptz DEFAULT now()
);
ALTER TABLE employee_documents ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON employee_documents TO anon, authenticated;
CREATE INDEX IF NOT EXISTS idx_emp_docs_employee ON employee_documents(employee_id);
DROP POLICY IF EXISTS "anon_crud_emp_docs" ON employee_documents;
CREATE POLICY "anon_crud_emp_docs" ON employee_documents FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "anon_insert_emp_docs" ON employee_documents;
CREATE POLICY "anon_insert_emp_docs" ON employee_documents FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "anon_update_emp_docs" ON employee_documents;
CREATE POLICY "anon_update_emp_docs" ON employee_documents FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "anon_delete_emp_docs" ON employee_documents;
CREATE POLICY "anon_delete_emp_docs" ON employee_documents FOR DELETE TO anon, authenticated USING (true);

-- Storage buckets
INSERT INTO storage.buckets (id, name, public) VALUES ('documents', 'documents', true) ON CONFLICT (id) DO NOTHING;
INSERT INTO storage.buckets (id, name, public) VALUES ('project-photos', 'project-photos', true) ON CONFLICT (id) DO NOTHING;

-- Storage policies
DROP POLICY IF EXISTS "anon_read_documents" ON storage.objects;
CREATE POLICY "anon_read_documents" ON storage.objects FOR SELECT TO anon, authenticated USING (bucket_id = 'documents');
DROP POLICY IF EXISTS "anon_write_documents" ON storage.objects;
CREATE POLICY "anon_write_documents" ON storage.objects FOR INSERT TO anon, authenticated WITH CHECK (bucket_id = 'documents');
DROP POLICY IF EXISTS "anon_delete_documents" ON storage.objects;
CREATE POLICY "anon_delete_documents" ON storage.objects FOR DELETE TO anon, authenticated USING (bucket_id = 'documents');

DROP POLICY IF EXISTS "anon_read_project_photos" ON storage.objects;
CREATE POLICY "anon_read_project_photos" ON storage.objects FOR SELECT TO anon, authenticated USING (bucket_id = 'project-photos');
DROP POLICY IF EXISTS "anon_write_project_photos" ON storage.objects;
CREATE POLICY "anon_write_project_photos" ON storage.objects FOR INSERT TO anon, authenticated WITH CHECK (bucket_id = 'project-photos');
DROP POLICY IF EXISTS "anon_delete_project_photos" ON storage.objects;
CREATE POLICY "anon_delete_project_photos" ON storage.objects FOR DELETE TO anon, authenticated USING (bucket_id = 'project-photos');