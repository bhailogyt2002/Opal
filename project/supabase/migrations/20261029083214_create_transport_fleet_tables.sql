/*
# Transport and fleet management

1. New Tables
- `vehicles`: company vehicles with name, registration number, make, model, year, type, fuel type, status and notes.
- `vehicle_documents`: documents for a vehicle (registration, insurance, driver ID, other) with an optional expiry date and an attached file (PDF or image).
- `petrol_bills`: monthly fuel bills for a vehicle with the bill date, month, litres, amount, station, notes and attached file.
- `maintenance_logs`: service history for a vehicle with service date, type, odometer reading, cost, vendor, next due date, notes and an optional attached file.

2. Security
- Row level security is enabled on every new table.
- Following the app's existing model (custom sign-in, browser uses the anon role), the anon and authenticated roles get full read and write access to these tables through policies.

3. Notes
- Deleting a vehicle removes its documents, petrol bills and maintenance logs (cascade).
- Attached files are stored in cloud storage; these rows only keep the storage key.
*/

CREATE TABLE IF NOT EXISTS vehicles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  registration_no text NOT NULL DEFAULT '',
  make text NOT NULL DEFAULT '',
  model text NOT NULL DEFAULT '',
  year integer,
  vehicle_type text NOT NULL DEFAULT 'truck',
  fuel_type text NOT NULL DEFAULT 'petrol',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'in_service', 'retired')),
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS vehicle_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id uuid NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  doc_type text NOT NULL DEFAULT 'other' CHECK (doc_type IN ('registration', 'insurance', 'driver_id', 'other')),
  title text NOT NULL DEFAULT '',
  expiry_date date,
  file_path text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS petrol_bills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id uuid NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  bill_month text NOT NULL,
  bill_date date NOT NULL DEFAULT CURRENT_DATE,
  liters numeric NOT NULL DEFAULT 0 CHECK (liters >= 0),
  amount numeric NOT NULL DEFAULT 0 CHECK (amount >= 0),
  currency text NOT NULL DEFAULT 'AED',
  station text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  file_path text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS maintenance_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id uuid NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  service_date date NOT NULL DEFAULT CURRENT_DATE,
  service_type text NOT NULL DEFAULT '',
  odometer_km numeric CHECK (odometer_km IS NULL OR odometer_km >= 0),
  cost numeric NOT NULL DEFAULT 0 CHECK (cost >= 0),
  vendor text NOT NULL DEFAULT '',
  next_due_date date,
  notes text NOT NULL DEFAULT '',
  file_path text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS vehicle_documents_vehicle_idx ON vehicle_documents (vehicle_id);
CREATE INDEX IF NOT EXISTS petrol_bills_vehicle_idx ON petrol_bills (vehicle_id, bill_month);
CREATE INDEX IF NOT EXISTS maintenance_logs_vehicle_idx ON maintenance_logs (vehicle_id, service_date DESC);

ALTER TABLE vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE vehicle_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE petrol_bills ENABLE ROW LEVEL SECURITY;
ALTER TABLE maintenance_logs ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON vehicles, vehicle_documents, petrol_bills, maintenance_logs TO anon, authenticated;

DROP POLICY IF EXISTS "anon_all_vehicles" ON vehicles;
CREATE POLICY "anon_all_vehicles" ON vehicles FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon_all_vehicle_documents" ON vehicle_documents;
CREATE POLICY "anon_all_vehicle_documents" ON vehicle_documents FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon_all_petrol_bills" ON petrol_bills;
CREATE POLICY "anon_all_petrol_bills" ON petrol_bills FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon_all_maintenance_logs" ON maintenance_logs;
CREATE POLICY "anon_all_maintenance_logs" ON maintenance_logs FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
