/*
# Fix voucher_documents permissions (grants + RLS policies)

1. Purpose
- Vault document edits and deletes were failing with permission-denied (42501) errors on `public.voucher_documents`.
- Root causes found in the live database:
  - The `anon` UPDATE grant had been narrowed to signature columns only, but the
    portal edits ordinary document columns (title, document body, kind, header, project).
  - No DELETE policy existed, so deletes failed RLS even though the DELETE grant was present.
- This app uses custom auth (`portal_users`, no Supabase sessions), so signed-in
  portal users still run as the `anon` role. Permissive anon + authenticated
  grants/policies are the canonical pattern for this project; row visibility is
  enforced in the application pages.

2. Privileges (grants)
- `authenticated`: SELECT, INSERT, UPDATE, DELETE on `public.voucher_documents`.
- `anon`: SELECT, INSERT, UPDATE, DELETE on `public.voucher_documents` (all columns),
  restoring ordinary vault edits while keeping the sign page working.
- No `service_role` changes: no edge function reads or writes this table.

3. Row Level Security (policies)
- RLS stays enabled.
- Per-verb policies (SELECT / INSERT / UPDATE / DELETE), each `TO anon, authenticated`,
  idempotent via DROP POLICY IF EXISTS + CREATE POLICY, permissive (`USING`/`WITH CHECK (true)`)
  because the table is intentionally shared across the staff portal in this
  custom-auth application. A previously missing DELETE policy is added.

4. Notes
- Fully idempotent: safe to re-run; also correct on a fresh database replay.
- No columns are added, removed, or altered; no data is touched.
*/

GRANT SELECT, INSERT, UPDATE, DELETE ON public.voucher_documents TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.voucher_documents TO anon;

DROP POLICY IF EXISTS "anon_select_voucher_documents" ON voucher_documents;
CREATE POLICY "anon_select_voucher_documents"
ON voucher_documents FOR SELECT
TO anon, authenticated
USING (true);

DROP POLICY IF EXISTS "anon_insert_voucher_documents" ON voucher_documents;
CREATE POLICY "anon_insert_voucher_documents"
ON voucher_documents FOR INSERT
TO anon, authenticated
WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_voucher_documents" ON voucher_documents;
CREATE POLICY "anon_update_voucher_documents"
ON voucher_documents FOR UPDATE
TO anon, authenticated
USING (true)
WITH CHECK (true);

DROP POLICY IF EXISTS "anon_delete_voucher_documents" ON voucher_documents;
CREATE POLICY "anon_delete_voucher_documents"
ON voucher_documents FOR DELETE
TO anon, authenticated
USING (true);
