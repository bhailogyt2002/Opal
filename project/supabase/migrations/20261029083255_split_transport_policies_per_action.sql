/*
# Split transport policies into per-action rules

1. Modified Tables
- `vehicles`, `vehicle_documents`, `petrol_bills`, `maintenance_logs`: the single "all actions" policy from the previous transport migration is replaced with four policies (select, insert, update, delete).

2. Security
- Access stays the same: the app's browser roles can read and write these tables.
- Splitting the policies makes each allowed action explicit and easier to review.

3. Notes
- No data is changed. Only policy definitions are replaced.
*/

DROP POLICY IF EXISTS "anon_all_vehicles" ON vehicles;
DROP POLICY IF EXISTS "anon_select_vehicles" ON vehicles;
CREATE POLICY "anon_select_vehicles" ON vehicles FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "anon_insert_vehicles" ON vehicles;
CREATE POLICY "anon_insert_vehicles" ON vehicles FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "anon_update_vehicles" ON vehicles;
CREATE POLICY "anon_update_vehicles" ON vehicles FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "anon_delete_vehicles" ON vehicles;
CREATE POLICY "anon_delete_vehicles" ON vehicles FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_all_vehicle_documents" ON vehicle_documents;
DROP POLICY IF EXISTS "anon_select_vehicle_documents" ON vehicle_documents;
CREATE POLICY "anon_select_vehicle_documents" ON vehicle_documents FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "anon_insert_vehicle_documents" ON vehicle_documents;
CREATE POLICY "anon_insert_vehicle_documents" ON vehicle_documents FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "anon_update_vehicle_documents" ON vehicle_documents;
CREATE POLICY "anon_update_vehicle_documents" ON vehicle_documents FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "anon_delete_vehicle_documents" ON vehicle_documents;
CREATE POLICY "anon_delete_vehicle_documents" ON vehicle_documents FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_all_petrol_bills" ON petrol_bills;
DROP POLICY IF EXISTS "anon_select_petrol_bills" ON petrol_bills;
CREATE POLICY "anon_select_petrol_bills" ON petrol_bills FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "anon_insert_petrol_bills" ON petrol_bills;
CREATE POLICY "anon_insert_petrol_bills" ON petrol_bills FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "anon_update_petrol_bills" ON petrol_bills;
CREATE POLICY "anon_update_petrol_bills" ON petrol_bills FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "anon_delete_petrol_bills" ON petrol_bills;
CREATE POLICY "anon_delete_petrol_bills" ON petrol_bills FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_all_maintenance_logs" ON maintenance_logs;
DROP POLICY IF EXISTS "anon_select_maintenance_logs" ON maintenance_logs;
CREATE POLICY "anon_select_maintenance_logs" ON maintenance_logs FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "anon_insert_maintenance_logs" ON maintenance_logs;
CREATE POLICY "anon_insert_maintenance_logs" ON maintenance_logs FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "anon_update_maintenance_logs" ON maintenance_logs;
CREATE POLICY "anon_update_maintenance_logs" ON maintenance_logs FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "anon_delete_maintenance_logs" ON maintenance_logs;
CREATE POLICY "anon_delete_maintenance_logs" ON maintenance_logs FOR DELETE TO anon, authenticated USING (true);
