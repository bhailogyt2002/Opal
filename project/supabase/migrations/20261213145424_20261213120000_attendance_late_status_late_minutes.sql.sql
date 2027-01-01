/*
# Late attendance status with late minutes

1. Plain-English summary
   Adds a "Late" attendance status: an employee who showed up but arrived late.
   Late days are PAID in full (the employee worked), but the minutes late are
   recorded so the salary slip can list every late date and the total late
   time for the month.

2. Schema changes
   - `attendance`: the status CHECK now also allows 'late'.
   - `attendance`: new column `late_minutes integer NOT NULL DEFAULT 0` —
     minutes late for that day (0 for non-late statuses; informational only,
     no pay impact).
   No existing rows are touched.

3. Modified function `fn_pay_salary(p_admin_id uuid, p_month text)`
   - Same admin check, month check, already-paid check and closed-month check.
   - 'late' status is now treated as a paid day (full daily rate), same as
     'present', so late-marked employees are paid correctly.

4. Security
   - No policy or grant changes; new column inherits existing attendance RLS
     and grants.

5. Notes
   - Idempotent: constraint drop/re-add + ADD COLUMN IF NOT EXISTS +
     CREATE OR REPLACE FUNCTION. Safe to re-run.
*/

ALTER TABLE attendance DROP CONSTRAINT IF EXISTS attendance_status_check;
ALTER TABLE attendance ADD CONSTRAINT attendance_status_check
  CHECK (status IN ('present','absent','half_day','leave','public_holiday','late'));

ALTER TABLE attendance ADD COLUMN IF NOT EXISTS late_minutes integer NOT NULL DEFAULT 0;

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

      IF l_status IN ('present', 'late') THEN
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
