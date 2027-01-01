/*
# Public Holiday attendance status + sandwich-rule payroll deduction

1. Plain-English summary
   Adds a "Public Holiday" attendance status. Holidays are paid by default
   (full daily wage, like Present). If an employee is marked Absent on the
   working day right after one or more consecutive Public Holiday days, those
   holidays automatically become unpaid (deducted like an Absent day) in that
   employee's monthly salary. The Salary/Payroll settlement now stores how the
   month was composed — paid days, deducted days and how many of those
   deductions were holiday deductions — so admins can verify the numbers.

2. Modified tables
   - `attendance`: the status CHECK now also allows 'public_holiday'.
     No existing rows are touched.
   - `salary_payments`: three new columns (default 0, never null):
     `paid_days` (present + paid holidays, half days count 0.5),
     `deducted_days` (absents + holiday deductions),
     `holiday_deducted_days` (the holiday portion of deducted_days).

3. Modified function `fn_pay_salary(p_admin_id uuid, p_month text)`
   - Same admin check, month format check, already-paid check and closed-month
     check as before.
   - Per employee, walks the month's attendance rows in date order:
     * present = full rate, half day = half rate, absent = deducted,
     * a run of consecutive Public Holiday days is paid (full rate per day)
       unless the next marked day after the run is Absent — then the whole
       run is deducted and counted as holiday deductions,
     * overtime hours × overtime rate always add to the earned wage,
     * advances are summed separately (never double-counted).
   - Employees with nothing earned and no advances are skipped, exactly like
     the previous version.
   - Writes the three breakdown columns on every salary_payments row.

4. Security
   - No policy changes: `salary_payments` keeps its existing RLS policies and
     grants; the new columns are readable/writable through the same grants.
   - `fn_pay_salary` keeps its REVOKE from PUBLIC and grants to anon +
     authenticated; it self-checks the admin role server-side.
*/

-- 1. widen the attendance status check
ALTER TABLE attendance DROP CONSTRAINT IF EXISTS attendance_status_check;
ALTER TABLE attendance ADD CONSTRAINT attendance_status_check
  CHECK (status IN ('present','absent','half_day','leave','public_holiday'));

-- 2. payroll breakdown columns
ALTER TABLE salary_payments ADD COLUMN IF NOT EXISTS paid_days numeric NOT NULL DEFAULT 0;
ALTER TABLE salary_payments ADD COLUMN IF NOT EXISTS deducted_days numeric NOT NULL DEFAULT 0;
ALTER TABLE salary_payments ADD COLUMN IF NOT EXISTS holiday_deducted_days numeric NOT NULL DEFAULT 0;

-- 3. settlement function with holiday sandwich rule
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
  v_emp record;
  v_dates date[];
  v_statuses text[];
  v_ot numeric[];
  v_adv numeric[];
  v_rate numeric;
  v_ot_rate numeric;
  i int;
  j int;
  n int;
  l_status text;
  l_deduct boolean;
  v_earned numeric;
  v_advance numeric;
  v_paid_days numeric;
  v_deducted_days numeric;
  v_holiday_ded numeric;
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

  FOR v_emp IN
    SELECT a.employee_id,
           MIN(e.name) AS emp_name,
           MAX(e.rate) AS rate,
           MAX(e.overtime_rate) AS overtime_rate
    FROM attendance a
    JOIN employees e ON e.id = a.employee_id
    WHERE a.date >= v_start AND a.date <= v_end
    GROUP BY a.employee_id
  LOOP
    v_rate := COALESCE(v_emp.rate, 0);
    v_ot_rate := COALESCE(v_emp.overtime_rate, 0);

    SELECT array_agg(date ORDER BY date),
           array_agg(status ORDER BY date),
           array_agg(COALESCE(overtime_hours, 0) ORDER BY date),
           array_agg(COALESCE(advance_payment, 0) ORDER BY date)
    INTO v_dates, v_statuses, v_ot, v_adv
    FROM attendance
    WHERE employee_id = v_emp.employee_id
      AND date >= v_start AND date <= v_end;

    v_earned := 0;
    v_advance := 0;
    v_paid_days := 0;
    v_deducted_days := 0;
    v_holiday_ded := 0;
    n := COALESCE(array_length(v_dates, 1), 0);
    i := 1;
    WHILE i <= n LOOP
      l_status := v_statuses[i];

      -- Public Holiday run: paid unless the next marked day after the run is Absent
      IF l_status = 'public_holiday' THEN
        j := i;
        WHILE j < n AND v_statuses[j + 1] = 'public_holiday'
              AND v_dates[j + 1] - v_dates[j] = 1 LOOP
          j := j + 1;
        END LOOP;
        l_deduct := j < n AND v_statuses[j + 1] = 'absent';
        IF l_deduct THEN
          v_holiday_ded := v_holiday_ded + (j - i + 1);
          v_deducted_days := v_deducted_days + (j - i + 1);
        ELSE
          v_earned := v_earned + v_rate * (j - i + 1);
          v_paid_days := v_paid_days + (j - i + 1);
        END IF;
        v_earned := v_earned + v_ot[i] * v_ot_rate;
        v_advance := v_advance + v_adv[i];
        i := j + 1;
        CONTINUE;
      END IF;

      IF l_status = 'present' THEN
        v_earned := v_earned + v_rate;
        v_paid_days := v_paid_days + 1;
      ELSIF l_status = 'half_day' THEN
        v_earned := v_earned + v_rate / 2;
        v_paid_days := v_paid_days + 0.5;
      ELSIF l_status = 'absent' THEN
        v_deducted_days := v_deducted_days + 1;
      END IF;
      v_earned := v_earned + v_ot[i] * v_ot_rate;
      v_advance := v_advance + v_adv[i];
      i := i + 1;
    END LOOP;

    IF v_earned > 0 OR v_advance > 0 THEN
      INSERT INTO salary_payments (
        month, employee_id, employee_name, earned, advance_paid, net_paid,
        currency, expense_id, paid_by, paid_at,
        paid_days, deducted_days, holiday_deducted_days
      ) VALUES (
        p_month, v_emp.employee_id, v_emp.emp_name,
        v_earned, v_advance, v_earned - v_advance,
        'AED', v_expense_id,
        COALESCE(NULLIF(v_actor.display_name, ''), v_actor.username), now(),
        v_paid_days, v_deducted_days, v_holiday_ded
      );
      v_total_earned := v_total_earned + v_earned;
      v_total_advance := v_total_advance + v_advance;
      v_total_net := v_total_net + (v_earned - v_advance);
      v_count := v_count + 1;
    END IF;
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
