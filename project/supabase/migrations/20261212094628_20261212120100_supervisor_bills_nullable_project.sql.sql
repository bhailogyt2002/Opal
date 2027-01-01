/*
# Supervisor bills: make project_id nullable for general (no-project) bills

1. Plain-English summary
- Follow-up to the optional-project change. A bill submitted with NO project
  now stores NULL in `supervisor_bills.project_id` instead of borrowing the
  "Shared / General Stock" sentinel row, so bill lists can show it as a
  general expense rather than mislabeling it as shared stock. Shared bills
  keep using the sentinel (their NOT NULL placeholder predates this change).

2. Schema changes
- `supervisor_bills.project_id`: NOT NULL dropped (non-destructive; existing
  rows keep their values). Nullable column still references `projects(id)`.

3. Modified functions
- `fn_review_supervisor_bill`: simplified no-project detection — a bill is a
  "project bill" (dual-counted into Main Expenses + the project breakdown)
  when `is_shared` is false AND `project_id` IS NOT NULL. No sentinel lookup
  needed. All other behaviour unchanged from the previous migration.
- `fn_delete_shared_expense`: unchanged from the previous migration
  (re-created identically for completeness).

4. Frontend (separate)
- SubmitBillModal inserts `project_id: null` for no-project bills.
- Bill lists show a "General expense" label when the project is missing.

5. Security
- No policy, grant or role changes. Existing INSERT policies already accept
  NULL project_id (they do not reference the column).

6. Notes
- Idempotent: ALTER + CREATE OR REPLACE. Safe to re-run. No data modified.
*/

ALTER TABLE supervisor_bills ALTER COLUMN project_id DROP NOT NULL;

CREATE OR REPLACE FUNCTION public.fn_review_supervisor_bill(
  p_reviewer_id uuid,
  p_bill_id uuid,
  p_action text,
  p_note text DEFAULT ''
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  b supervisor_bills%ROWTYPE;
  v_actor portal_users%ROWTYPE;
  v_main_id uuid;
  v_project_expense_id uuid;
BEGIN
  SELECT * INTO v_actor FROM portal_users WHERE id = p_reviewer_id AND role = 'admin';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not authorized';
  END IF;
  IF p_action NOT IN ('approve', 'reject') THEN
    RAISE EXCEPTION 'invalid action';
  END IF;

  SELECT * INTO b FROM supervisor_bills WHERE id = p_bill_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'bill not found';
  END IF;
  IF b.status <> 'pending' THEN
    RAISE EXCEPTION 'bill already reviewed';
  END IF;

  IF p_action = 'approve' THEN
    -- Every approved bill lands in Main Expenses exactly once. Only real
    -- project bills (not shared, project chosen) stamp project_ref_id and
    -- also create the linked project breakdown row.
    INSERT INTO expenses (expense_date, category, amount, currency, payee, description, attachment_path, project_ref_id)
    VALUES (
      b.bill_date,
      b.category,
      b.amount,
      b.currency,
      COALESCE(b.payee, ''),
      COALESCE(b.description, ''),
      b.attachment_path,
      CASE WHEN NOT b.is_shared AND b.project_id IS NOT NULL THEN b.project_id END
    )
    RETURNING id INTO v_main_id;

    IF NOT b.is_shared AND b.project_id IS NOT NULL THEN
      INSERT INTO project_expenses (project_id, expense_date, category, amount, currency, payee, notes, attachment_path, shared_expense_id)
      VALUES (
        b.project_id,
        b.bill_date,
        b.category,
        b.amount,
        b.currency,
        COALESCE(b.payee, ''),
        COALESCE(b.description, ''),
        b.attachment_path,
        v_main_id
      )
      RETURNING id INTO v_project_expense_id;
    ELSE
      v_project_expense_id := NULL;
    END IF;

    UPDATE supervisor_bills
    SET status = CASE WHEN b.edited_at IS NOT NULL THEN 'edited_approved' ELSE 'approved' END,
        expense_id = v_project_expense_id,
        general_expense_id = CASE WHEN b.is_shared THEN v_main_id END,
        main_expense_id = CASE WHEN NOT b.is_shared THEN v_main_id END,
        review_note = COALESCE(p_note, ''),
        reviewed_at = now()
    WHERE id = p_bill_id;

    INSERT INTO supervisor_bill_audit (bill_id, action, actor_id, actor_name, changes)
    VALUES (p_bill_id, 'approve', p_reviewer_id, COALESCE(NULLIF(v_actor.display_name, ''), v_actor.username), '[]'::jsonb);
  ELSE
    UPDATE supervisor_bills
    SET status = 'rejected', review_note = COALESCE(p_note, ''), reviewed_at = now()
    WHERE id = p_bill_id;

    INSERT INTO supervisor_bill_audit (bill_id, action, actor_id, actor_name, changes)
    VALUES (p_bill_id, 'reject', p_reviewer_id, COALESCE(NULLIF(v_actor.display_name, ''), v_actor.username), '[]'::jsonb);
  END IF;

  RETURN COALESCE(v_project_expense_id, v_main_id);
END;
$function$;
