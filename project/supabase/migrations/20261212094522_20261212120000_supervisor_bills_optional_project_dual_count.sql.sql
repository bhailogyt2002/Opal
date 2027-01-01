/*
# Supervisor bills: optional project + dual counting on approval

1. Plain-English summary
- Supervisors can now submit a bill WITHOUT choosing a project: it becomes a
  general expense and lands in Main Expenses when approved (without the
  "Shared / General Stock" marker).
- Approving a bill that IS tied to a project now counts in BOTH places: a Main
  Expenses row is created (stamped with the project for display/filtering) and
  the project's own expense row is created and linked back to that Main
  Expenses row, exactly like an allocation. Deleting the Main Expenses row
  removes the bill and its project copy.

2. Schema changes
- `supervisor_bills`: new nullable column `main_expense_id uuid` — stores the
  Main Expenses (`expenses`) row id produced on approval for non-shared bills
  (project bills and no-project general bills). No foreign key on purpose, so
  both receipt styles coexist with `general_expense_id`.
- `expenses`: new nullable column `project_ref_id uuid` — the project a Main
  Expenses row belongs to (set when an approved project bill is pushed to Main
  Expenses). Nullable with no default, so existing rows are untouched.

3. Modified functions
- `fn_review_supervisor_bill(p_reviewer_id, p_bill_id, p_action, p_note)`:
  on approval,
  * shared bill (`is_shared = true`) → Main Expenses row only, receipt link in
    `general_expense_id` (unchanged behaviour, still no project stamp).
  * no-project bill (project_id is the "Shared / General Stock" sentinel or
    NULL, `is_shared = false`) → Main Expenses row only, no project stamp,
    receipt link in `main_expense_id`.
  * project bill → Main Expenses row with `project_ref_id` = the bill's
    project, receipt link in `main_expense_id`, AND a `project_expenses` row
    for that project with `shared_expense_id` = the Main Expenses row id
    (reusing the existing allocation link, so delete-sync and the
    "counts in both places" display keep working). `expense_id` still stores
    the project expense row id.
  Reject path and audit logging unchanged. Still SECURITY DEFINER, still
  verifies the caller is an admin in `portal_users`, still refuses double
  review.
- `fn_delete_shared_expense(p_admin_id, p_expense_id)`: now also deletes
  supervisor bill rows whose `main_expense_id` points at the deleted Main
  Expenses entry (covers project bills and no-project general bills), so no
  ghost bills are left behind.

4. Frontend (separate from this migration)
- SubmitBillModal: project selection becomes optional (empty = general
  expense); Shared / General Stock toggle unchanged.

5. Security
- No policy, grant or role changes. New columns inherit table RLS; function
  privilege sets unchanged.

6. Notes
- Idempotent: ADD COLUMN IF NOT EXISTS + CREATE OR REPLACE FUNCTION. Safe to
  re-run. No existing data modified.
*/

ALTER TABLE supervisor_bills ADD COLUMN IF NOT EXISTS main_expense_id uuid;
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS project_ref_id uuid;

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
  v_sentinel_id uuid;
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

  SELECT id INTO v_sentinel_id FROM projects WHERE name = 'Shared / General Stock' LIMIT 1;

  IF p_action = 'approve' THEN
    -- Every approved bill lands in Main Expenses. Shared bills keep the
    -- existing receipt link; project bills and no-project general bills use
    -- main_expense_id. Only real project bills stamp project_ref_id.
    INSERT INTO expenses (expense_date, category, amount, currency, payee, description, attachment_path, project_ref_id)
    VALUES (
      b.bill_date,
      b.category,
      b.amount,
      b.currency,
      COALESCE(b.payee, ''),
      COALESCE(b.description, ''),
      b.attachment_path,
      CASE WHEN NOT b.is_shared AND b.project_id IS NOT NULL AND b.project_id <> v_sentinel_id THEN b.project_id END
    )
    RETURNING id INTO v_main_id;

    IF NOT b.is_shared AND b.project_id IS NOT NULL AND b.project_id <> v_sentinel_id THEN
      -- Project bill: also create the project breakdown row, linked to the
      -- Main Expenses entry through the existing allocation link.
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

  DELETE FROM supervisor_bills WHERE general_expense_id = p_expense_id OR main_expense_id = p_expense_id;

  DELETE FROM expenses WHERE id = p_expense_id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  RETURN p_expense_id;
END;
$function$;
