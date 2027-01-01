import { supabase } from '@/lib/supabase';
import { monthRange } from '@/lib/expensesData';
import { deductedHolidayDates } from '@/lib/holidayRule';

/**
 * Days in the month that fall before the employee's joining date. A mid-month
 * joiner's monthly base must be reduced by these days at the daily rate
 * (monthly base / 30), matching the payslip's calculation summary.
 */
export function countPreJoiningDays(joiningDate: string, start: string, end: string): number {
  if (!joiningDate || joiningDate <= start || joiningDate > end) return 0;
  const day = Number(joiningDate.slice(8, 10));
  return day - 1;
}

export type PayrollEmployee = {
  id: string;
  name: string;
  earned: number;
  advance: number;
  net: number;
  paidDays: number;
  deductedDays: number;
  holidayDeducted: number;
};

export type PayrollMonth = {
  month: string;
  paid: boolean;
  paidAt: string | null;
  paidBy: string | null;
  employees: PayrollEmployee[];
  totalEarned: number;
  totalAdvance: number;
  totalNet: number;
  totalPaidDays: number;
  totalDeductedDays: number;
  totalHolidayDed: number;
};

/**
 * Payroll figures for one month. Before settlement the amounts are accrued
 * only: earned wages from attendance (present and public holidays = full
 * rate, half day = half rate, plus overtime) with advances tracked beside
 * them — none of it counts as a cash expense until an admin pays the month.
 * Consecutive public holidays followed by an absent day are deducted (the
 * sandwich rule) via deductedHolidayDates. After settlement the stored
 * salary_payments rows are the source of truth.
 */
export async function computePayrollMonth(month: string): Promise<PayrollMonth> {
  const { start, end } = monthRange(month);

  const [att, emps, paid] = await Promise.all([
    supabase.from('attendance')
      .select('employee_id, date, status, overtime_hours, advance_payment, late_minutes')
      .gte('date', start).lte('date', end)
      .order('date'),
    supabase.from('employees').select('id, name, rate, overtime_rate'),
    supabase.from('salary_payments')
      .select('employee_id, employee_name, earned, advance_paid, net_paid, paid_by, paid_at, paid_days, deducted_days, holiday_deducted_days')
      .eq('month', month),
  ]);

  const failure = [att, emps, paid].find((r) => r?.error);
  if (failure?.error) throw new Error('Could not load the payroll data. Please try again.');

  const paidRows = (paid.data ?? []) as {
    employee_id: string; employee_name: string; earned: number;
    advance_paid: number; net_paid: number; paid_by: string; paid_at: string | null;
    paid_days: number; deducted_days: number; holiday_deducted_days: number;
  }[];

  if (paidRows.length > 0) {
    return {
      month,
      paid: true,
      paidAt: paidRows[0]?.paid_at ?? null,
      paidBy: paidRows[0]?.paid_by ?? null,
      employees: paidRows.map((p) => ({
        id: p.employee_id, name: p.employee_name, earned: Number(p.earned),
        advance: Number(p.advance_paid), net: Number(p.net_paid),
        paidDays: Number(p.paid_days), deductedDays: Number(p.deducted_days),
        holidayDeducted: Number(p.holiday_deducted_days),
      })),
      totalEarned: paidRows.reduce((s, p) => s + Number(p.earned), 0),
      totalAdvance: paidRows.reduce((s, p) => s + Number(p.advance_paid), 0),
      totalNet: paidRows.reduce((s, p) => s + Number(p.net_paid), 0),
      totalPaidDays: paidRows.reduce((s, p) => s + Number(p.paid_days), 0),
      totalDeductedDays: paidRows.reduce((s, p) => s + Number(p.deducted_days), 0),
      totalHolidayDed: paidRows.reduce((s, p) => s + Number(p.holiday_deducted_days), 0),
    };
  }

  const rateById = new Map<string, { name: string; rate: number; overtime_rate: number }>(
    ((emps.data ?? []) as { id: string; name: string; rate: number; overtime_rate: number }[])
      .map((e) => [e.id, e]),
  );

  const attRows = (att.data ?? []) as {
    employee_id: string; date: string; status: string; overtime_hours: number; advance_payment: number; late_minutes: number;
  }[];
  // Sandwich rule: consecutive public holidays before an absent day are unpaid
  const deductedHolidays = deductedHolidayDates(attRows);

  const byEmployee = new Map<string, PayrollEmployee>();
  for (const a of attRows) {
    const emp = rateById.get(a.employee_id);
    if (!emp) continue;
    const cur = byEmployee.get(a.employee_id)
      ?? { id: a.employee_id, name: emp.name, earned: 0, advance: 0, net: 0, paidDays: 0, deductedDays: 0, holidayDeducted: 0 };
    const base = Number(emp.rate);
    if (a.status === 'present' || a.status === 'late') {
      cur.earned += base;
      cur.paidDays += 1;
    } else if (a.status === 'half_day') {
      cur.earned += base / 2;
      cur.paidDays += 0.5;
    } else if (a.status === 'public_holiday') {
      if (deductedHolidays.has(a.date)) {
        cur.deductedDays += 1;
        cur.holidayDeducted += 1;
      } else {
        cur.earned += base;
        cur.paidDays += 1;
      }
    } else if (a.status === 'absent') {
      cur.deductedDays += 1;
    }
    cur.earned += Number(a.overtime_hours) * Number(emp.overtime_rate || 0);
    cur.advance += Number(a.advance_payment);
    byEmployee.set(a.employee_id, cur);
  }

  const employees = Array.from(byEmployee.values())
    .filter((e) => e.earned > 0 || e.advance > 0)
    .map((e) => ({ ...e, net: e.earned - e.advance }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return {
    month,
    paid: false,
    paidAt: null,
    paidBy: null,
    employees,
    totalEarned: employees.reduce((s, e) => s + e.earned, 0),
    totalAdvance: employees.reduce((s, e) => s + e.advance, 0),
    totalNet: employees.reduce((s, e) => s + e.net, 0),
    totalPaidDays: employees.reduce((s, e) => s + e.paidDays, 0),
    totalDeductedDays: employees.reduce((s, e) => s + e.deductedDays, 0),
    totalHolidayDed: employees.reduce((s, e) => s + e.holidayDeducted, 0),
  };
}
