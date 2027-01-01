/*
# Vehicle documents: admin-only visibility flag

1. Modified Tables
- `vehicle_documents`: new column `admin_only` (boolean, NOT NULL, default `false`).
  When `true`, the document is intended for admins only; supervisors and other
  non-admin users should not see it.

2. Security
- No policy changes. The app uses custom auth (`portal_users`, no Supabase
  session), so row-level policies cannot identify the caller's role; role-based
  visibility is enforced in the application layer (the Transport page filters
  `admin_only = false` for non-admin users), following the same pattern used by
  `supervisor_bills`, `sticky_notes` and `petty_cash_entries`.
- Existing grants (`SELECT, INSERT, UPDATE, DELETE` to `anon, authenticated`)
  already cover reads/writes of the new column.

3. Notes
- Idempotent: uses `ADD COLUMN IF NOT EXISTS` and a conditional CHECK-constraint
  validation, so re-running is safe.
- All existing rows default to `admin_only = false` (visible to everyone), which
  preserves current behaviour.
*/

ALTER TABLE vehicle_documents
  ADD COLUMN IF NOT EXISTS admin_only boolean NOT NULL DEFAULT false;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'vehicle_documents_admin_only_check'
      AND conrelid = 'vehicle_documents'::regclass
  ) THEN
    ALTER TABLE vehicle_documents
      ADD CONSTRAINT vehicle_documents_admin_only_check CHECK (admin_only IN (true, false));
  END IF;
END $$;
