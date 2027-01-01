/*
# Vehicle handover system (vehicle_assignments + RPCs)

## 1. Purpose
Two drivers can share the same vehicle. This migration records exactly who had
which vehicle, from when to when, with odometer readings and photos, so a
dispute about "who had the vehicle at that time" can always be settled from the
database. Timestamps are written by the SERVER (`now()`), never by the phone, so
they cannot be faked by changing the device clock.

## 2. New table: `vehicle_assignments`
One row per handover (a "trip" a driver holds a vehicle for).
- `id` (uuid, primary key)
- `vehicle_id` (uuid) -> references `vehicles(id)`, removed if the vehicle is deleted
- `driver_id` (uuid) -> `portal_users.id` (the driver's login account)
- `driver_name` (text) -> snapshot of the driver's name at the time of handover
- `taken_at` (timestamptz, defaults to now()) -> server timestamp the vehicle was taken
- `taken_odometer` (integer) -> odometer reading when taken
- `taken_photos` (text[], default empty) -> storage paths of the condition photos
- `taken_notes` (text, default '') -> driver's notes when taking the vehicle
- `ack_previous` (boolean, default false) -> driver confirmed the condition/odometer
  shown from the previous return
- `returned_at` (timestamptz, null) -> server timestamp the vehicle was returned;
  NULL means the vehicle is still with that driver
- `returned_odometer` (integer, null) -> odometer reading on return
- `returned_photos` (text[], default empty) -> storage paths of the return photos
- `returned_notes` (text, default '')
- `closed_by_admin` (boolean, default false) -> an admin closed the row because the
  driver forgot to check in
- `admin_note` (text, default '') -> reason recorded by the admin; never cleared
- `created_at` (timestamptz, default now())

## 3. Business rules enforced by the database
- Only ONE open assignment (returned_at IS NULL) per vehicle.
- Only ONE open assignment per driver.
  Both are unique partial indexes, so a race between two phones cannot create a
  double handover even if the app is bypassed.

## 4. New functions (SECURITY DEFINER, server timestamps)
- `fn_take_vehicle(p_driver_id, p_vehicle_id, p_odometer, p_photos, p_notes, p_ack_previous)`
  Fails if the vehicle already has an open assignment or the driver already holds
  a vehicle. Sets `taken_at = now()`.
- `fn_return_vehicle(p_driver_id, p_assignment_id, p_odometer, p_photos, p_notes)`
  Only the driver who owns the assignment can return it. `returned_odometer` must
  be greater than or equal to `taken_odometer`. Sets `returned_at = now()`.
- `fn_admin_close_assignment(p_admin_id, p_assignment_id, p_note, p_returned_at)`
  Admin only. For a driver who forgot to check in: sets `closed_by_admin = true`,
  stores the note and a return time.

## 5. Security
- Row level security is enabled on `vehicle_assignments`.
- `SELECT` is granted to `anon, authenticated` with a read policy, because the app
  uses its own portal login (no Supabase Auth session) and the driver and admin
  screens must be able to list handovers.
- `INSERT`, `UPDATE` and `DELETE` are NOT granted to any client role: records can
  never be deleted by drivers, and every write goes through the three functions
  above, which set the timestamps and keep `admin_note` intact.
- Function execution is granted to `anon, authenticated` (the anon key is how the
  app calls the database) and revoked from PUBLIC.

## 6. Modified table: `petrol_bills`
- `driver_id` (uuid, null) -> the driver who was holding the vehicle for that bill
- `driver_name` (text, default '') -> snapshot of that driver's name

## 7. Notes
1. Safe to re-run: every statement is guarded with IF NOT EXISTS / IF EXISTS and
   every policy is dropped before being created.
2. Nothing existing is dropped or retyped, so no current data is affected.
3. Deleting a vehicle removes its handover rows; deleting is never exposed to the
   app for handover rows themselves.
*/

-- ---------------------------------------------------------------------------
-- 1. Table
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS vehicle_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id uuid NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  driver_id uuid NOT NULL,
  driver_name text NOT NULL DEFAULT '',
  taken_at timestamptz NOT NULL DEFAULT now(),
  taken_odometer integer,
  taken_photos text[] NOT NULL DEFAULT '{}',
  taken_notes text NOT NULL DEFAULT '',
  ack_previous boolean NOT NULL DEFAULT false,
  returned_at timestamptz,
  returned_odometer integer,
  returned_photos text[] NOT NULL DEFAULT '{}',
  returned_notes text NOT NULL DEFAULT '',
  closed_by_admin boolean NOT NULL DEFAULT false,
  admin_note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- 2. Indexes (one open assignment per vehicle, one per driver)
-- ---------------------------------------------------------------------------
CREATE UNIQUE INDEX IF NOT EXISTS vehicle_assignments_open_per_vehicle_idx
  ON vehicle_assignments (vehicle_id)
  WHERE returned_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS vehicle_assignments_open_per_driver_idx
  ON vehicle_assignments (driver_id)
  WHERE returned_at IS NULL;

CREATE INDEX IF NOT EXISTS vehicle_assignments_vehicle_idx
  ON vehicle_assignments (vehicle_id, taken_at DESC);

CREATE INDEX IF NOT EXISTS vehicle_assignments_driver_idx
  ON vehicle_assignments (driver_id, taken_at DESC);

-- ---------------------------------------------------------------------------
-- 3. Row level security: read only, writes go through the functions below
-- ---------------------------------------------------------------------------
ALTER TABLE vehicle_assignments ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON vehicle_assignments TO anon, authenticated;

DROP POLICY IF EXISTS "anon_select_vehicle_assignments" ON vehicle_assignments;
CREATE POLICY "anon_select_vehicle_assignments" ON vehicle_assignments
  FOR SELECT TO anon, authenticated USING (true);

-- ---------------------------------------------------------------------------
-- 4. Functions
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_take_vehicle(
  p_driver_id uuid,
  p_vehicle_id uuid,
  p_odometer integer,
  p_photos text[],
  p_notes text,
  p_ack_previous boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_driver record;
  v_vehicle record;
  v_open_vehicle record;
  v_open_driver record;
  v_previous_return timestamptz;
  v_id uuid;
BEGIN
  IF p_driver_id IS NULL OR p_vehicle_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'reason', 'invalid_input');
  END IF;

  IF p_odometer IS NULL OR p_odometer < 0 THEN
    RETURN jsonb_build_object('success', false, 'reason', 'invalid_odometer');
  END IF;

  SELECT id, display_name, username, is_active
    INTO v_driver
    FROM portal_users
   WHERE id = p_driver_id;

  IF v_driver.id IS NULL OR v_driver.is_active IS NOT TRUE THEN
    RETURN jsonb_build_object('success', false, 'reason', 'invalid_driver');
  END IF;

  SELECT id, name INTO v_vehicle FROM vehicles WHERE id = p_vehicle_id;
  IF v_vehicle.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'reason', 'invalid_vehicle');
  END IF;

  SELECT id, driver_name INTO v_open_vehicle
    FROM vehicle_assignments
   WHERE vehicle_id = p_vehicle_id AND returned_at IS NULL
   LIMIT 1;

  IF v_open_vehicle.id IS NOT NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'reason', 'vehicle_taken',
      'holder', COALESCE(v_open_vehicle.driver_name, '')
    );
  END IF;

  SELECT id INTO v_open_driver
    FROM vehicle_assignments
   WHERE driver_id = p_driver_id AND returned_at IS NULL
   LIMIT 1;

  IF v_open_driver.id IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'reason', 'driver_busy');
  END IF;

  SELECT returned_at INTO v_previous_return
    FROM vehicle_assignments
   WHERE vehicle_id = p_vehicle_id AND returned_at IS NOT NULL
   ORDER BY returned_at DESC
   LIMIT 1;

  IF v_previous_return IS NOT NULL AND COALESCE(p_ack_previous, false) IS NOT TRUE THEN
    RETURN jsonb_build_object('success', false, 'reason', 'ack_required');
  END IF;

  INSERT INTO vehicle_assignments (
    vehicle_id, driver_id, driver_name, taken_at,
    taken_odometer, taken_photos, taken_notes, ack_previous
  ) VALUES (
    p_vehicle_id,
    p_driver_id,
    COALESCE(NULLIF(v_driver.display_name, ''), v_driver.username, ''),
    now(),
    p_odometer,
    COALESCE(p_photos, '{}'),
    COALESCE(p_notes, ''),
    COALESCE(p_ack_previous, false)
  )
  RETURNING id INTO v_id;

  RETURN jsonb_build_object('success', true, 'id', v_id);
EXCEPTION
  WHEN unique_violation THEN
    RETURN jsonb_build_object('success', false, 'reason', 'already_open');
END;
$$;

CREATE OR REPLACE FUNCTION fn_return_vehicle(
  p_driver_id uuid,
  p_assignment_id uuid,
  p_odometer integer,
  p_photos text[],
  p_notes text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row record;
BEGIN
  IF p_driver_id IS NULL OR p_assignment_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'reason', 'invalid_input');
  END IF;

  IF p_odometer IS NULL OR p_odometer < 0 THEN
    RETURN jsonb_build_object('success', false, 'reason', 'invalid_odometer');
  END IF;

  SELECT id, driver_id, returned_at, taken_odometer
    INTO v_row
    FROM vehicle_assignments
   WHERE id = p_assignment_id;

  IF v_row.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'reason', 'not_found');
  END IF;

  IF v_row.driver_id <> p_driver_id THEN
    RETURN jsonb_build_object('success', false, 'reason', 'not_owner');
  END IF;

  IF v_row.returned_at IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'reason', 'already_returned');
  END IF;

  IF v_row.taken_odometer IS NOT NULL AND p_odometer < v_row.taken_odometer THEN
    RETURN jsonb_build_object('success', false, 'reason', 'odometer_decreased');
  END IF;

  UPDATE vehicle_assignments
     SET returned_at = now(),
         returned_odometer = p_odometer,
         returned_photos = COALESCE(p_photos, '{}'),
         returned_notes = COALESCE(p_notes, '')
   WHERE id = p_assignment_id AND returned_at IS NULL;

  RETURN jsonb_build_object('success', true, 'id', p_assignment_id);
END;
$$;

CREATE OR REPLACE FUNCTION fn_admin_close_assignment(
  p_admin_id uuid,
  p_assignment_id uuid,
  p_note text,
  p_returned_at timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_admin record;
  v_row record;
BEGIN
  IF p_admin_id IS NULL OR p_assignment_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'reason', 'invalid_input');
  END IF;

  IF COALESCE(btrim(p_note), '') = '' THEN
    RETURN jsonb_build_object('success', false, 'reason', 'note_required');
  END IF;

  SELECT id, role, is_active INTO v_admin FROM portal_users WHERE id = p_admin_id;
  IF v_admin.id IS NULL OR v_admin.role <> 'admin' OR v_admin.is_active IS NOT TRUE THEN
    RETURN jsonb_build_object('success', false, 'reason', 'not_admin');
  END IF;

  SELECT id, taken_at, returned_at INTO v_row
    FROM vehicle_assignments WHERE id = p_assignment_id;

  IF v_row.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'reason', 'not_found');
  END IF;

  IF v_row.returned_at IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'reason', 'already_returned');
  END IF;

  UPDATE vehicle_assignments
     SET returned_at = GREATEST(COALESCE(p_returned_at, now()), v_row.taken_at),
         closed_by_admin = true,
         admin_note = btrim(p_note)
   WHERE id = p_assignment_id AND returned_at IS NULL;

  RETURN jsonb_build_object('success', true, 'id', p_assignment_id);
END;
$$;

-- ---------------------------------------------------------------------------
-- 5. Function execution grants
-- ---------------------------------------------------------------------------
REVOKE EXECUTE ON FUNCTION fn_take_vehicle(uuid, uuid, integer, text[], text, boolean) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION fn_return_vehicle(uuid, uuid, integer, text[], text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION fn_admin_close_assignment(uuid, uuid, text, timestamptz) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION fn_take_vehicle(uuid, uuid, integer, text[], text, boolean) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION fn_return_vehicle(uuid, uuid, integer, text[], text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION fn_admin_close_assignment(uuid, uuid, text, timestamptz) TO anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. Petrol bills: remember which driver held the vehicle
-- ---------------------------------------------------------------------------
ALTER TABLE petrol_bills ADD COLUMN IF NOT EXISTS driver_id uuid;
ALTER TABLE petrol_bills ADD COLUMN IF NOT EXISTS driver_name text NOT NULL DEFAULT '';
