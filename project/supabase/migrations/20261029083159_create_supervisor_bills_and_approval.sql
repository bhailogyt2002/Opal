/*
# Supervisor bill submissions and admin approval routing

1. New Tables
- `supervisor_bills`: bills and receipts submitted by supervisors for a project. Each row holds the project, date, category, amount, currency, payee, description, an optional attachment (stored in cloud storage), a review status (pending, approved, rejected), the reviewer note, and the link to the expense it created once approved.

2. Security
- Row level security is enabled on `supervisor_bills`.
- The browser (anon role) can read bills and insert new ones only as `pending`, with no review fields set. It cannot update or delete bills directly.
- Approval and rejection go through `fn_review_supervisor_bill`, which checks that the reviewer is an admin in `portal_users` before changing anything.

3. Approval routing
- Approving a bill creates a matching row in `project_expenses` (same project, date, category, amount, currency, attachment) and stores its id on the bill. Both steps happen in one transaction.

4. Notes
- Existing tables are not modified.
- The review function is idempotent per bill: a bill that is already approved or rejected cannot be reviewed again.
*/

CREATE TABLE IF NOT EXISTS supervisor_bills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  submitted_by text NOT NULL DEFAULT '',
  bill_date date NOT NULL DEFAULT CURRENT_DATE,
  category text NOT NULL DEFAULT 'miscellaneous',
  amount numeric NOT NULL DEFAULT 0 CHECK (amount >= 0),
  currency text NOT NULL DEFAULT 'AED',
  payee text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  attachment_path text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  review_note text NOT NULL DEFAULT '',
  expense_id uuid REFERENCES project_expenses(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz
);

CREATE INDEX IF NOT EXISTS supervisor_bills_status_idx ON supervisor_bills (status, created_at DESC);
CREATE INDEX IF NOT EXISTS supervisor_bills_project_idx ON supervisor_bills (project_id);

ALTER TABLE supervisor_bills ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON supervisor_bills FROM anon, authenticated;
GRANT SELECT, INSERT ON supervisor_bills TO anon, authenticated;

DROP POLICY IF EXISTS "anon_select_supervisor_bills" ON supervisor_bills;
CREATE POLICY "anon_select_supervisor_bills" ON supervisor_bills FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_pending_supervisor_bills" ON supervisor_bills;
CREATE POLICY "anon_insert_pending_supervisor_bills" ON supervisor_bills FOR INSERT
  TO anon, authenticated
  WITH CHECK (status = 'pending' AND reviewed_at IS NULL AND expense_id IS NULL AND review_note = '');

CREATE OR REPLACE FUNCTION fn_review_supervisor_bill(
  p_reviewer_id uuid,
  p_bill_id uuid,
  p_action text,
  p_note text DEFAULT ''
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  b supervisor_bills%ROWTYPE;
  v_expense_id uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM portal_users WHERE id = p_reviewer_id AND role = 'admin') THEN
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
    INSERT INTO project_expenses (project_id, expense_date, category, amount, currency, notes, attachment_path)
    VALUES (
      b.project_id,
      b.bill_date,
      b.category,
      b.amount,
      b.currency,
      concat_ws(' - ', NULLIF(b.payee, ''), NULLIF(b.description, '')),
      b.attachment_path
    )
    RETURNING id INTO v_expense_id;

    UPDATE supervisor_bills
    SET status = 'approved', expense_id = v_expense_id, review_note = COALESCE(p_note, ''), reviewed_at = now()
    WHERE id = p_bill_id;
  ELSE
    UPDATE supervisor_bills
    SET status = 'rejected', review_note = COALESCE(p_note, ''), reviewed_at = now()
    WHERE id = p_bill_id;
  END IF;

  RETURN v_expense_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION fn_review_supervisor_bill(uuid, uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_review_supervisor_bill(uuid, uuid, text, text) TO anon, authenticated;
