/*
# Lock down writes on vehicle_assignments

## What this fixes
Supabase grants every new table in `public` full INSERT / UPDATE / DELETE to the
`anon` and `authenticated` roles by default. The handover table must not be
writable directly, otherwise a driver could bypass the app and:
- fake the handover timestamps (the whole point of the system),
- overwrite an odometer reading,
- delete a record they do not want the admin to see.

## Change
- Revoke INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES and TRIGGER on
  `vehicle_assignments` from `anon` and `authenticated`.
- Keep SELECT, which the driver and admin screens need.
- Every write now has to go through the SECURITY DEFINER functions
  (`fn_take_vehicle`, `fn_return_vehicle`, `fn_admin_close_assignment`), which run
  as the table owner and set `taken_at` / `returned_at` from `now()` on the
  server, validate the odometer, and never clear `admin_note`.

## Notes
1. Deleting a vehicle still removes its handover rows through the foreign key
   cascade, which runs with the table owner's rights, so this revoke does not
   block it.
2. Safe to re-run.
*/

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
  ON vehicle_assignments FROM anon, authenticated;

GRANT SELECT ON vehicle_assignments TO anon, authenticated;
