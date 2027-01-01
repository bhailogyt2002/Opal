/*
# Shared supervisor bills + supervisor allocation scoping

1. Plain-English summary
- Supervisors can currently submit bills only against a single project. Bulk
  material bought for general/shared site use should instead land in Main
  Expenses once, exactly like a general ("shared") expense the admin adds by
  hand. This change lets a supervisor mark a bill as "Shared / General Stock"
  in the project picker, and routes the approval write accordingly.

2. Modified tables
- `supervisor_bills`: new nullable column `is_shared boolean NOT NULL DEFAULT false`.
  True when the supervisor submitted the bill as Shared / General Stock instead
  of against a specific project. `project_id` stays NOT NULL and is filled with
  a sentinel "no project" row (see below) so existing queries and constraints
  are untouched.

3. New data
- A single sentinel row in `projects` named "Shared / General Stock" (status
  'completed', no client/location) used only as a placeholder for shared bills.
  Its id is looked up by name, never hardcoded, so rebuilds stay correct.
  Shared bills are NOT counted per-project anywhere: the approval function
  writes them to `expenses` (Main Expenses), not `project_expenses`.

4. Modified functions
- `fn_review_supervisor_bill(p_reviewer_id, p_bill_id, p_action, p_note)`:
  on approval, a bill with `is_shared = true` now inserts into `expenses`
  (Main Expenses, counted once, no project) instead of `project_expenses`.
  Project bills behave exactly as before. Still SECURITY DEFINER, still
  admin-only, still refuses double review, still writes the audit row.

5. Security
- No policy, grant or role change. The new column inherits the table's existing
  RLS. The function's privilege set is unchanged.

6. Notes
- Idempotent: IF NOT EXISTS guards and CREATE OR REPLACE. Safe to re-run.
- Existing bills default to `is_shared = false`, so no behavior changes for
  previously submitted bills.
*/

ALTER TABLE supervisor_bills ADD COLUMN IF NOT EXISTS is_shared boolean NOT NULL DEFAULT false;

-- Sentinel project used only as the placeholder project_id for shared bills.
INSERT INTO projects (id, name, status)
SELECT gen_random_uuid(), 'Shared / General Stock', 'completed'
WHERE NOT EXISTS (SELECT 1 FROM projects WHERE name = 'Shared / General Stock');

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
      -- attached to a project. Admins can allocate portions to projects from
      -- the Expenses page afterwards.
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
