/*
# Supervisor bill editing, audit trail, and "Edited & Approved" status

1. Purpose
- Lets an admin correct a supervisor's submitted bill (project, date, category,
  amount, currency, payee, description, receipt) before approving or rejecting it.
- Records every edit in an audit trail so nothing is silently changed.

2. Modified table: supervisor_bills
- `edited_at` (timestamptz)      when the bill was last corrected by an admin.
- `edited_by` (text)             the admin's display name who made the correction.
- The status check now also allows `edited_approved`, which is what a bill
  becomes when it was corrected and then approved (shown as "Edited & Approved").
- The original submitted values are preserved in `original_values` (jsonb) the
  first time a bill is corrected, so the supervisor's original entry is never lost.

3. New table: supervisor_bill_audit
- One row per correction, holding the bill, the actor, a field-by-field change
  list (old value -> new value) and the timestamp.

4. New / replaced functions
- `fn_edit_supervisor_bill(...)`  admin-only; corrects a pending bill and writes
  an audit row. Refuses if the bill was already reviewed.
- `fn_review_supervisor_bill(...)` replaced so an approval of a corrected bill
  becomes `edited_approved` instead of `approved`.

5. Security
- Row level security stays on. The browser (anon role) keeps read access to bills
  and to the audit trail so the admin screens can render them, and can still only
  insert fresh pending bills. All corrections go through the admin-checked
  SECURITY DEFINER function, which is the only path that can change a bill.
- Execute on the new function is revoked from PUBLIC and granted to anon/authenticated
  (the app uses the anon key with its own portal login).

6. Notes
- Existing rows are untouched: the new columns default to NULL/empty and the
  original statuses (pending, approved, rejected) still validate.
- Safe to re-run: table/column creation is guarded and the function is replaced.
*/

ALTER TABLE supervisor_bills
  ADD COLUMN IF NOT EXISTS edited_at timestamptz,
  ADD COLUMN IF NOT EXISTS edited_by text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS original_values jsonb;

ALTER TABLE supervisor_bills DROP CONSTRAINT IF EXISTS supervisor_bills_status_check;
ALTER TABLE supervisor_bills
  ADD CONSTRAINT supervisor_bills_status_check
  CHECK (status IN ('pending', 'approved', 'edited_approved', 'rejected'));

CREATE TABLE IF NOT EXISTS supervisor_bill_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bill_id uuid NOT NULL REFERENCES supervisor_bills(id) ON DELETE CASCADE,
  action text NOT NULL DEFAULT 'edit',
  actor_id uuid,
  actor_name text NOT NULL DEFAULT '',
  changes jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS supervisor_bill_audit_bill_idx ON supervisor_bill_audit (bill_id, created_at DESC);

ALTER TABLE supervisor_bill_audit ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON supervisor_bill_audit FROM anon, authenticated;
GRANT SELECT ON supervisor_bill_audit TO anon, authenticated;

DROP POLICY IF EXISTS "anon_select_supervisor_bill_audit" ON supervisor_bill_audit;
CREATE POLICY "anon_select_supervisor_bill_audit" ON supervisor_bill_audit FOR SELECT
  TO anon, authenticated USING (true);

CREATE OR REPLACE FUNCTION fn_edit_supervisor_bill(
  p_actor_id uuid,
  p_bill_id uuid,
  p_project_id uuid,
  p_bill_date date,
  p_category text,
  p_amount numeric,
  p_currency text,
  p_payee text,
  p_description text,
  p_attachment_path text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  b supervisor_bills%ROWTYPE;
  v_actor portal_users%ROWTYPE;
  v_changes jsonb := '[]'::jsonb;
  v_original jsonb;
BEGIN
  SELECT * INTO v_actor FROM portal_users WHERE id = p_actor_id AND role = 'admin';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not authorized';
  END IF;

  SELECT * INTO b FROM supervisor_bills WHERE id = p_bill_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'bill not found';
  END IF;
  IF b.status <> 'pending' THEN
    RAISE EXCEPTION 'bill already reviewed';
  END IF;

  IF p_project_id IS DISTINCT FROM b.project_id THEN
    v_changes := v_changes || jsonb_build_array(jsonb_build_object('field', 'project_id', 'from', b.project_id::text, 'to', p_project_id::text));
  END IF;
  IF p_bill_date IS DISTINCT FROM b.bill_date THEN
    v_changes := v_changes || jsonb_build_array(jsonb_build_object('field', 'bill_date', 'from', b.bill_date::text, 'to', p_bill_date::text));
  END IF;
  IF p_category IS DISTINCT FROM b.category THEN
    v_changes := v_changes || jsonb_build_array(jsonb_build_object('field', 'category', 'from', b.category, 'to', p_category));
  END IF;
  IF p_amount IS DISTINCT FROM b.amount THEN
    v_changes := v_changes || jsonb_build_array(jsonb_build_object('field', 'amount', 'from', b.amount::text, 'to', p_amount::text));
  END IF;
  IF p_currency IS DISTINCT FROM b.currency THEN
    v_changes := v_changes || jsonb_build_array(jsonb_build_object('field', 'currency', 'from', b.currency, 'to', p_currency));
  END IF;
  IF p_payee IS DISTINCT FROM b.payee THEN
    v_changes := v_changes || jsonb_build_array(jsonb_build_object('field', 'payee', 'from', b.payee, 'to', p_payee));
  END IF;
  IF p_description IS DISTINCT FROM b.description THEN
    v_changes := v_changes || jsonb_build_array(jsonb_build_object('field', 'description', 'from', b.description, 'to', p_description));
  END IF;
  IF p_attachment_path IS DISTINCT FROM b.attachment_path THEN
    v_changes := v_changes || jsonb_build_array(jsonb_build_object('field', 'attachment_path', 'from', b.attachment_path, 'to', p_attachment_path));
  END IF;

  IF jsonb_array_length(v_changes) = 0 THEN
    RETURN jsonb_build_object('success', true, 'changed', false);
  END IF;

  v_original := COALESCE(b.original_values, jsonb_build_object(
    'project_id', b.project_id,
    'bill_date', b.bill_date,
    'category', b.category,
    'amount', b.amount,
    'currency', b.currency,
    'payee', b.payee,
    'description', b.description,
    'attachment_path', b.attachment_path,
    'submitted_by', b.submitted_by
  ));

  UPDATE supervisor_bills SET
    project_id = p_project_id,
    bill_date = p_bill_date,
    category = p_category,
    amount = p_amount,
    currency = p_currency,
    payee = p_payee,
    description = p_description,
    attachment_path = p_attachment_path,
    edited_at = now(),
    edited_by = COALESCE(NULLIF(v_actor.display_name, ''), v_actor.username),
    original_values = v_original
  WHERE id = p_bill_id;

  INSERT INTO supervisor_bill_audit (bill_id, action, actor_id, actor_name, changes)
  VALUES (p_bill_id, 'edit', p_actor_id, COALESCE(NULLIF(v_actor.display_name, ''), v_actor.username), v_changes);

  RETURN jsonb_build_object('success', true, 'changed', true, 'changes', v_changes);
END;
$$;

REVOKE EXECUTE ON FUNCTION fn_edit_supervisor_bill(uuid, uuid, uuid, date, text, numeric, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_edit_supervisor_bill(uuid, uuid, uuid, date, text, numeric, text, text, text, text) TO anon, authenticated;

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
$$;

REVOKE EXECUTE ON FUNCTION fn_review_supervisor_bill(uuid, uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_review_supervisor_bill(uuid, uuid, text, text) TO anon, authenticated;
