/*
# Paid Salary tracking + salary expense sync

1. Plain-English summary
   Attendance-earned wages stay as unpaid/accrued in Salary/Payroll and are no
   longer treated as cash expenses. A new table records, per month, which
   employees were actually paid when an admin presses "Paid Salary". Paying a
   month writes ONE expense row (category "salary") so the month summary shows
   the real cash outflow exactly once — advances already handed out during the
   month are netted inside the same record, never counted twice.

2. New table `salary_payments`
   - `id` (uuid, primary key)
   - `month` (text 'YYYY-MM', not null) — payroll month being settled
   - `employee_id` (uuid, not null, FK employees ON DELETE CASCADE)
   - `employee_name` (text) — snapshot of the name at pay time
   - `earned` (numeric) — gross wage earned from attendance (present/half-day
     days x rate + overtime)
   - `advance_paid` (numeric) — advances already settled within that payroll
   - `net_paid` (numeric) — earned minus advance (the settlement amount)
   - `currency` (text, default 'AED')
   - `expense_id` (uuid, FK expenses ON DELETE SET NULL) — the single salary
     expense row created for the month
   - `paid_by` (text) — admin display name/username
   - `paid_at` (timestamptz)
   - UNIQUE (month, employee_id) — a month can only be paid once per employee

3. Modified tables
   - `expenses`: the category CHECK constraint now also allows 'salary' so the
     RPC can file the monthly settlement under the Salary category. Manual form
     dropdowns in the app do not offer 'salary'; it is written by the RPC only.
     No existing data is touched — the constraint is only loosened.

4. New function `fn_pay_salary(p_admin_id uuid, p_month text)`
   - SECURITY DEFINER, validates the caller is an admin in `portal_users`
     (same pattern as fn_close_expense_month) and the month format (YYYY-MM).
   - Refuses when the month is already paid (any salary_payments rows exist) or
     when the expense month is closed.
   - Computes each employee's earned wage + advances for the month from
     `attendance` x `employees` (present = full rate, half day = half rate,
     plus overtime hours x overtime rate; advances summed separately).
   - Inserts one `salary_payments` row per employee and ONE `expenses` row for
     the whole payroll (amount = gross earned = net + advances, so advances are
     included but never double-counted), links it via `expense_id`.
   - Returns jsonb with per-employee figures and totals for the UI.

5. Security
   - RLS enabled on `salary_payments`; permissive anon/authenticated CRUD
     policies (the app uses a custom portal session, not Supabase Auth, so the
     anon key performs reads; writes for the payroll flow go through the RPC).
   - `fn_pay_salary` is REVOKEd from PUBLIC and granted to anon +
     authenticated; it self-checks the admin role server-side.
*/

-- widen the expenses category check to allow the RPC-written 'salary' category
ALTER TABLE expenses DROP CONSTRAINT IF EXISTS expenses_category_check;
ALTER TABLE expenses ADD CONSTRAINT expenses_category_check
  CHECK (category IN ('fuel','material_purchase','site_expenses','tea_food','miscellaneous','salary'));

CREATE TABLE IF NOT EXISTS salary_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  month text NOT NULL,
  employee_id uuid NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  employee_name text NOT NULL DEFAULT '',
  earned numeric NOT NULL DEFAULT 0,
  advance_paid numeric NOT NULL DEFAULT 0,
  net_paid numeric NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'AED',
  expense_id uuid REFERENCES expenses(id) ON DELETE SET NULL,
  paid_by text NOT NULL DEFAULT '',
  paid_at timestamptz DEFAULT now(),
  UNIQUE (month, employee_id)
);

ALTER TABLE salary_payments ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON salary_payments TO anon, authenticated;

DROP POLICY IF EXISTS "anon_select_salary_payments" ON salary_payments;
CREATE POLICY "anon_select_salary_payments"
ON salary_payments FOR SELECT
TO anon, authenticated
USING (true);

DROP POLICY IF EXISTS "anon_insert_salary_payments" ON salary_payments;
CREATE POLICY "anon_insert_salary_payments"
ON salary_payments FOR INSERT
TO anon, authenticated
WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_salary_payments" ON salary_payments;
CREATE POLICY "anon_update_salary_payments"
ON salary_payments FOR UPDATE
TO anon, authenticated
USING (true)
WITH CHECK (true);

DROP POLICY IF EXISTS "anon_delete_salary_payments" ON salary_payments;
CREATE POLICY "anon_delete_salary_payments"
ON salary_payments FOR DELETE
TO anon, authenticated
USING (true);

CREATE INDEX IF NOT EXISTS idx_salary_payments_month ON salary_payments(month);

CREATE OR REPLACE FUNCTION fn_pay_salary(
  p_admin_id uuid,
  p_month text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_actor portal_users%ROWTYPE;
  v_start date;
  v_end date;
  v_closed text;
  v_rows record;
  v_total_earned numeric := 0;
  v_total_advance numeric := 0;
  v_total_net numeric := 0;
  v_count int := 0;
  v_expense_id uuid;
BEGIN
  SELECT * INTO v_actor FROM portal_users WHERE id = p_admin_id AND role = 'admin';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not authorized';
  END IF;
  IF p_month !~ '^\d{4}-\d{2}$' THEN
    RAISE EXCEPTION 'invalid month';
  END IF;

  v_start := (p_month || '-01')::date;
  v_end := (v_start + interval '1 month' - interval '1 day')::date;

  IF EXISTS (SELECT 1 FROM salary_payments WHERE month = p_month) THEN
    RAISE EXCEPTION 'salary already paid for this month';
  END IF;

  SELECT status INTO v_closed FROM expense_month_closures WHERE month = p_month;
  IF v_closed = 'closed' THEN
    RAISE EXCEPTION 'month is closed; reopen it before paying salary';
  END IF;

  INSERT INTO expenses (expense_date, category, amount, currency, description, payee)
  VALUES (v_end, 'salary', 0, 'AED', '', 'Staff Salary')
  RETURNING id INTO v_expense_id;

  FOR v_rows IN
    SELECT a.employee_id,
           MIN(e.name) AS emp_name,
           SUM(
             CASE a.status
               WHEN 'present' THEN e.rate
               WHEN 'half_day' THEN e.rate / 2
               ELSE 0
             END + COALESCE(a.overtime_hours, 0) * e.overtime_rate
           ) AS earned,
           SUM(COALESCE(a.advance_payment, 0)) AS advance
    FROM attendance a
    JOIN employees e ON e.id = a.employee_id
    WHERE a.date >= v_start AND a.date <= v_end
    GROUP BY a.employee_id
    HAVING SUM(
             CASE a.status
               WHEN 'present' THEN e.rate
               WHEN 'half_day' THEN e.rate / 2
               ELSE 0
             END + COALESCE(a.overtime_hours, 0) * e.overtime_rate
           ) > 0
        OR SUM(COALESCE(a.advance_payment, 0)) > 0
  LOOP
    INSERT INTO salary_payments (
      month, employee_id, employee_name, earned, advance_paid, net_paid,
      currency, expense_id, paid_by, paid_at
    ) VALUES (
      p_month, v_rows.employee_id, v_rows.emp_name,
      v_rows.earned, v_rows.advance, v_rows.earned - v_rows.advance,
      'AED', v_expense_id,
      COALESCE(NULLIF(v_actor.display_name, ''), v_actor.username), now()
    );
    v_total_earned := v_total_earned + v_rows.earned;
    v_total_advance := v_total_advance + v_rows.advance;
    v_total_net := v_total_net + (v_rows.earned - v_rows.advance);
    v_count := v_count + 1;
  END LOOP;

  UPDATE expenses
  SET amount = v_total_earned,
      description = 'Monthly salary settlement — net ' || v_total_net::text
                    || ' + advances ' || v_total_advance::text
                    || ' (' || v_count || ' employees)'
  WHERE id = v_expense_id;

  RETURN jsonb_build_object(
    'success', true,
    'paid_count', v_count,
    'total_earned', v_total_earned,
    'total_advance', v_total_advance,
    'total_net', v_total_net,
    'expense_id', v_expense_id
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION fn_pay_salary(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_pay_salary(uuid, text) TO anon, authenticated;
