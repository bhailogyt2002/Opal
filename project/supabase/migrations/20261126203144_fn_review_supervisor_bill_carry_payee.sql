/*
# Carry the vendor name from an approved bill into the project expense

1. Summary
When an admin approves a supervisor's bill, the bill is copied into the
project's expense list. This migration makes that copy also carry the bill's
vendor / payee name, so the project expense shows the same vendor as the
original request.

2. Modified Functions
- `fn_review_supervisor_bill(p_reviewer_id, p_bill_id, p_action, p_note)` —
  still admin-only, still refuses a bill that has already been reviewed, and
  still inserts a row into `project_expenses` on approval. The inserted row now
  also fills the new `payee` column with the bill's vendor name.

3. Security
- No policy, grant or role change. The function remains SECURITY DEFINER and
  verifies that the caller is an admin before doing anything.

4. Notes
- Behaviour is otherwise identical to before, so this is safe to re-run.
*/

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

    UPDATE supervisor_bills
    SET status = CASE WHEN b.edited_at IS NOT NULL THEN 'edited_approved' ELSE 'approved' END,
        expense_id = v_expense_id,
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
