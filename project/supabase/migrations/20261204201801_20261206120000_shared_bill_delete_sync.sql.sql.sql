/*
# Shared bill deletion sync across all portals

1. Plain-English summary
- Deleting a shared (Shared / General Stock) bill from Main Expenses left a
  ghost copy in the Supervisor portal and the Shared Bills tab. Cause: the
  approved supervisor bill keeps a receipt link to the Main Expenses entry
  (`supervisor_bills.general_expense_id`), and that link is defined as
  ON DELETE SET NULL — so deleting the Main Expenses row emptied the link but
  left the supervisor bill itself in place, still visible with stale totals.
- From now on, deleting a Main Expenses entry also permanently deletes every
  supervisor bill row that points at it, so the bill immediately disappears
  from Main Expenses, the Shared Bills tab, and the Supervisor portal, with no
  orphaned records and no stale totals anywhere.

2. New functions
- `fn_delete_shared_expense(p_admin_id, p_expense_id)` — SECURITY DEFINER.
  Verifies the caller is an admin in `portal_users` (this app has no Supabase
  auth session, so the actor id is passed and checked inside the function,
  same pattern as `fn_review_supervisor_bill`). It first deletes the linked
  supervisor bill rows (`general_expense_id = p_expense_id`; their audit
  history cascades), then deletes the Main Expenses row — which also cascades
  all project allocations through `project_expenses.shared_expense_id`.
  Returns the deleted expense id, or NULL when the row was already gone.
  Deleting the bill rows BEFORE the expense row means the SET NULL rule never
  fires, so nothing is orphaned even if the call fails midway.

3. One-time data cleanup
- Approves shared bills created before this fix whose Main Expenses entry was
  already deleted: their receipt link was nulled, so they are exact orphans
  (approved/edited-approved shared bills with no link to either expense
  table). These ghost rows are deleted permanently. Pending and rejected
  submissions are never touched.

4. Security
- EXECUTE revoked from PUBLIC and granted to anon + authenticated (the
  frontend client uses the anon key); admin verification happens inside the
  function, matching the existing review RPC grant pattern.

5. Notes
- Idempotent: CREATE OR REPLACE FUNCTION + a re-runnable cleanup DELETE.
  No schema or column changes; no existing data modified other than the
  documented orphan cleanup.
*/

CREATE OR REPLACE FUNCTION public.fn_delete_shared_expense(
  p_admin_id uuid,
  p_expense_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $function$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM portal_users WHERE id = p_admin_id AND role = 'admin'
  ) THEN
    RAISE EXCEPTION 'not authorized';
  END IF;

  DELETE FROM supervisor_bills WHERE general_expense_id = p_expense_id;

  DELETE FROM expenses WHERE id = p_expense_id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  RETURN p_expense_id;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.fn_delete_shared_expense(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_delete_shared_expense(uuid, uuid) TO anon, authenticated;

DELETE FROM supervisor_bills
WHERE is_shared = true
  AND status IN ('approved', 'edited_approved')
  AND general_expense_id IS NULL
  AND expense_id IS NULL;
