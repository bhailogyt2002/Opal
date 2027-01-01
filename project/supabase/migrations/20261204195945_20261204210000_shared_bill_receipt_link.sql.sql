/*
# Fix shared bill approval: separate receipt link for Main Expenses entries

1. Plain-English summary
- Approving a bill submitted as "Shared / General Stock" failed with a foreign
  key error. Cause: every supervisor bill stores the receipt (expense) it
  produced in `expense_id`, but that column may only point at the per-project
  expense table (`project_expenses`). Shared bills are correctly recorded in
  the Main Expenses table (`expenses`) instead, so saving the link failed and
  the whole approval was rolled back.

2. Modified tables
- `supervisor_bills`: new nullable column `general_expense_id uuid
  REFERENCES expenses(id) ON DELETE SET NULL`. It stores the Main Expenses
  receipt produced by an approved shared bill. `expense_id` keeps its original
  meaning (project expense receipt) and stays NULL for shared bills.

3. Modified functions
- `fn_review_supervisor_bill`: on approving a shared bill, the new
  `general_expense_id` column now receives the `expenses` row id (previously
  the function tried to write it into `expense_id`, which failed). Project
  bill approval is unchanged and still writes `expense_id`. The shared bill is
  still counted exactly once in Main Expenses; allocations continue to link
  through `project_expenses.shared_expense_id`.

4. Security
- No policy, grant or role change. Column inherits existing table RLS.

5. Notes
- Idempotent: ADD COLUMN IF NOT EXISTS + CREATE OR REPLACE FUNCTION. Safe to
  re-run. No existing data is modified or deleted.
*/

ALTER TABLE supervisor_bills ADD COLUMN IF NOT EXISTS general_expense_id uuid REFERENCES expenses(id) ON DELETE SET NULL;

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
  v_expense_id uuid;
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
    IF b.is_shared THEN
      -- Shared / General Stock bill: counted once in Main Expenses, never
      -- attached to a project. The receipt link goes to general_expense_id
      -- because expense_id may only reference a project expense.
      INSERT INTO expenses (expense_date, category, amount, currency, payee, description, attachment_path)
      VALUES (
        b.bill_date,
        b.category,
        b.amount,
        b.currency,
        COALESCE(b.payee, ''),
        COALESCE(b.description, ''),
        b.attachment_path
      )
      RETURNING id INTO v_expense_id;
    ELSE
      INSERT INTO project_expenses (project_id, expense_date, category, amount, currency, payee, notes, attachment_path)
      VALUES (
        b.project_id,
        b.bill_date,
        b.category,
        b.amount,
        b.currency,
        COALESCE(b.payee, ''),
        COALESCE(b.description, ''),
        b.attachment_path
      )
      RETURNING id INTO v_expense_id;
    END IF;

    UPDATE supervisor_bills
    SET status = CASE WHEN b.edited_at IS NOT NULL THEN 'edited_approved' ELSE 'approved' END,
        expense_id = CASE WHEN b.is_shared THEN NULL ELSE v_expense_id END,
        general_expense_id = CASE WHEN b.is_shared THEN v_expense_id ELSE NULL END,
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

  RETURN v_expense_id;
END;
$function$;
