import { supabase } from '@/lib/supabase';
import type { PortalUser } from '@/lib/auth';
import type { ExpenseLine } from '@/lib/supabase';
import { deductedHolidayDates } from '@/lib/holidayRule';

export type ExpenseSource = 'expenses' | 'project_expenses' | 'fuel' | 'maintenance' | 'salary';

export type AllExpenseRow = {
  key: string;
  source: ExpenseSource;
  date: string;
  category: string;
  amount: number;
  currency: string;
  payee: string;
  description: string;
  projectId: string | null;
  projectName: string;
  attachmentPath: string;
  items: ExpenseLine[];
  locked: boolean;
  rawId: string;
  /** True when this general expense already has project allocations. */
  shared: boolean;
  /** For project rows: the shared general expense this allocation belongs to. */
  sharedExpenseId?: string | null;
};

export type IncomeRow = {
  key: string;
  date: string;
  amount: number;
  currency: string;
  clientName: string;
  projectName: string;
  method: string;
};

export type MonthData = {
  rows: AllExpenseRow[];
  income: IncomeRow[];
  totals: {
    income: number;
    expense: number;
    net: number;
    salary: number;
    petrol: number;
    maintenance: number;
    salaryAccrued: number;
    salaryPaid: boolean;
    byCategory: Record<string, number>;
    bySource: Record<string, number>;
    byProject: { id: string; name: string; expense: number; income: number }[];
    entryCount: number;
  };
};

export const emptyMonthData = (): MonthData => ({
  rows: [],
  income: [],
  totals: {
    income: 0, expense: 0, net: 0, salary: 0, petrol: 0, maintenance: 0,
    salaryAccrued: 0, salaryPaid: false,
    byCategory: {}, bySource: {}, byProject: [], entryCount: 0,
  },
});

export function monthRange(month: string): { start: string; end: string } {
  const [year, mon] = month.split('-').map(Number);
  const endDay = new Date(year, mon, 0).getDate();
  return { start: `${month}-01`, end: `${month}-${String(endDay).padStart(2, '0')}` };
}

/**
 * Every expense of every project in one place: general expenses, project
 * expenses, vehicle fuel, maintenance and the paid salary settlement. A
 * payment produced by an approved supervisor bill is skipped because its
 * amount already sits in project_expenses.
 *
 * Attendance-earned wages are NOT cash expenses: they stay accrued in the
 * Salary/Payroll tracking until an admin marks the month paid (salary_payments
 * -> one 'salary' expense row). Unpaid months report totals.salaryAccrued
 * separately and contribute nothing to the expense/net figures.
 */
export async function loadMonthData(month: string, user: PortalUser): Promise<MonthData> {
  const { start, end } = monthRange(month);
  const can = (p: string) => user.role === 'admin' || (user.permissions ?? []).includes(p);

  const [exp, pex, pay, ppay, petrol, maint, paidSalary, att, emps, projs, bills] = await Promise.all([
    can('expenses') ? supabase.from('expenses').select('*').gte('expense_date', start).lte('expense_date', end) : null,
    can('projects') ? supabase.from('project_expenses').select('*').gte('expense_date', start).lte('expense_date', end) : null,
    can('payments') ? supabase.from('payments').select('*').gte('payment_date', start).lte('payment_date', end) : null,
    can('projects') ? supabase.from('project_payments').select('*').gte('payment_date', start).lte('payment_date', end) : null,
    can('transport') ? supabase.from('petrol_bills').select('*').gte('bill_date', start).lte('bill_date', end) : null,
    can('transport') ? supabase.from('maintenance_logs').select('*').gte('service_date', start).lte('service_date', end) : null,
    supabase.from('salary_payments').select('id, employee_id, employee_name, earned, advance_paid, net_paid, currency, expense_id, paid_at').eq('month', month),
    can('employees') ? supabase.from('attendance').select('employee_id, date, status, overtime_hours, advance_payment').gte('date', start).lte('date', end) : null,
    can('employees') ? supabase.from('employees').select('id, name, rate, overtime_rate') : null,
    can('projects') || can('payments') || can('expenses') ? supabase.from('projects').select('id, name') : null,
    can('expenses') || can('projects') ? supabase.from('supervisor_bills').select('id, expense_id, general_expense_id, is_shared') : null,
  ]);

  const failure = [exp, pex, pay, ppay, petrol, maint, paidSalary, att, emps, projs, bills].find((r) => r?.error);
  if (failure?.error) throw new Error('Could not load the month data. Please try again.');

  const sharedIds = new Set(
    ((pex?.data ?? []) as { shared_expense_id?: string | null }[])
      .map((e) => e.shared_expense_id)
      .filter((v): v is string => Boolean(v)),
  );

  // A general expense is a Shared / General Stock bill when an approved
  // supervisor bill flagged is_shared points at it — independent of whether
  // any project allocation exists or falls inside the visible month.
  const sharedStockIds = new Set(
    ((bills?.data ?? []) as { general_expense_id: string | null; is_shared: boolean | null }[])
      .filter((b) => b.is_shared && b.general_expense_id)
      .map((b) => b.general_expense_id as string),
  );

  const projectNames = new Map<string, string>(
    ((projs?.data ?? []) as { id: string; name: string }[]).map((p) => [p.id, p.name]),
  );

  const rows: AllExpenseRow[] = [];
  const incomeRows: IncomeRow[] = [];
  const byCategory: Record<string, number> = {};
  const bySource: Record<string, number> = {};
  const projectTotals = new Map<string, { expense: number; income: number }>();

  const addProject = (id: string | null | undefined, expense: number, income: number) => {
    if (!id) return;
    const cur = projectTotals.get(id) ?? { expense: 0, income: 0 };
    projectTotals.set(id, { expense: cur.expense + expense, income: cur.income + income });
  };
  const addCategory = (key: string, amount: number) => { byCategory[key] = (byCategory[key] || 0) + amount; };
  const addSource = (key: ExpenseSource, amount: number) => { bySource[key] = (bySource[key] || 0) + amount; };

  let salary = 0;
  let petrolTotal = 0;
  let maintenanceTotal = 0;
  let income = 0;

  for (const e of (exp?.data ?? []) as {
    id: string; expense_date: string; category: string; amount: number; currency: string;
    payee: string; description: string; attachment_path: string; items?: ExpenseLine[] | null; project_ref_id?: string | null;
  }[]) {
    const amount = Number(e.amount);
    // Rows stamped with a project (approved project bills pushed here) are not
    // shared stock even though a project row links back to them.
    const isShared = (e.project_ref_id ? false : sharedIds.has(e.id)) || sharedStockIds.has(e.id);
    rows.push({
      key: `exp:${e.id}`, source: 'expenses', date: e.expense_date, category: e.category,
      amount, currency: e.currency || 'AED', payee: e.payee || '', description: e.description || '',
      projectId: e.project_ref_id ?? null, projectName: e.project_ref_id ? projectNames.get(e.project_ref_id) ?? '—' : '',
      attachmentPath: e.attachment_path || '',
      items: e.items ?? [], locked: false, rawId: e.id, shared: isShared, sharedExpenseId: null,
    });
    addCategory(e.category, amount);
    addSource('expenses', amount);
  }

  for (const e of (pex?.data ?? []) as {
    id: string; project_id: string; expense_date: string; category: string; amount: number; currency: string;
    notes: string; payee: string; attachment_path: string; items?: ExpenseLine[] | null; shared_expense_id?: string | null;
  }[]) {
    const amount = Number(e.amount);
    rows.push({
      key: `pex:${e.id}`, source: 'project_expenses', date: e.expense_date, category: e.category,
      amount, currency: e.currency || 'AED', payee: e.payee || '', description: e.notes || '',
      projectId: e.project_id, projectName: projectNames.get(e.project_id) ?? '—',
      attachmentPath: e.attachment_path || '', items: e.items ?? [], locked: false, rawId: e.id,
      shared: false, sharedExpenseId: e.shared_expense_id ?? null,
    });
    addCategory(e.category, amount);
    addSource('project_expenses', amount);
    addProject(e.project_id, amount, 0);
  }

  for (const b of (petrol?.data ?? []) as {
    id: string; bill_date: string; amount: number; currency: string; station: string; notes: string; liters: number;
  }[]) {
    const amount = Number(b.amount);
    rows.push({
      key: `fuel:${b.id}`, source: 'fuel', date: b.bill_date, category: 'fuel',
      amount, currency: b.currency || 'AED', payee: b.station || '',
      description: [b.liters ? `${b.liters} L` : '', b.notes || ''].filter(Boolean).join(' · '),
      projectId: null, projectName: '', attachmentPath: '', items: [], locked: false, rawId: b.id, shared: false, sharedExpenseId: null,
    });
    addCategory('fuel', amount);
    addSource('fuel', amount);
    petrolTotal += amount;
  }

  for (const m of (maint?.data ?? []) as {
    id: string; service_date: string; cost: number; service_type: string; vendor: string; notes: string;
  }[]) {
    const amount = Number(m.cost);
    rows.push({
      key: `maint:${m.id}`, source: 'maintenance', date: m.service_date, category: 'maintenance',
      amount, currency: 'AED', payee: m.vendor || '',
      description: [m.service_type || '', m.notes || ''].filter(Boolean).join(' · '),
      projectId: null, projectName: '', attachmentPath: '', items: [], locked: false, rawId: m.id, shared: false, sharedExpenseId: null,
    });
    addCategory('maintenance', amount);
    addSource('maintenance', amount);
    maintenanceTotal += amount;
  }

  // Salary: only a settled payroll month counts as a cash expense. The
  // settlement already nets advances in (one row = gross earned, advance
  // included), so nothing is double-counted. Unpaid months keep the earned
  // figure as accrued-only information.
  const paidRows = ((paidSalary?.data ?? []) as {
    id: string; employee_id: string; employee_name: string; earned: number;
    advance_paid: number; net_paid: number; currency: string; expense_id: string | null; paid_at: string | null;
  }[]);
  const salaryPaid = paidRows.length > 0;

  let salaryAccrued = 0;
  if (!salaryPaid) {
    const employeeById = new Map<string, { rate: number; overtime_rate: number }>(
      ((emps?.data ?? []) as { id: string; rate: number; overtime_rate: number }[])
        .map((e) => [e.id, e]),
    );
    const attRows = (att?.data ?? []) as {
      employee_id: string; date: string; status: string; overtime_hours: number;
    }[];
    // same sandwich rule as the payroll tab: consecutive public holidays
    // before an absent day are unpaid
    const deductedHolidays = deductedHolidayDates(attRows);
    for (const a of attRows) {
      const emp = employeeById.get(a.employee_id);
      if (!emp) continue;
      const base = Number(emp.rate);
      let daily: number;
      if (a.status === 'present') daily = base;
      else if (a.status === 'half_day') daily = base / 2;
      else if (a.status === 'public_holiday') daily = deductedHolidays.has(a.date) ? 0 : base;
      else daily = 0;
      daily += Number(a.overtime_hours) * Number(emp.overtime_rate || 0);
      salaryAccrued += daily;
    }
  }

  const paidDate = paidRows[0]?.paid_at ? paidRows[0].paid_at.slice(0, 10) : end;
  for (const p of paidRows) {
    const net = Number(p.net_paid);
    const advance = Number(p.advance_paid);
    const gross = net + advance;
    rows.push({
      key: `salpay:${p.id}`, source: 'salary', date: paidDate, category: 'salary',
      amount: gross, currency: p.currency || 'AED', payee: p.employee_name,
      description: advance > 0 ? `Net ${net} + advances ${advance}` : '',
      projectId: null, projectName: '', attachmentPath: '', items: [], locked: true, rawId: p.id, shared: false, sharedExpenseId: null,
    });
    salary += gross;
    addSource('salary', gross);
  }
  if (salary > 0) addCategory('salary', salary);

  const fromBills = new Set(
    ((bills?.data ?? []) as { expense_id: string | null }[])
      .map((b) => b.expense_id).filter((v): v is string => Boolean(v)),
  );

  for (const p of (pay?.data ?? []) as {
    id: string; payment_date: string; amount: number; currency: string; client_name: string;
    project_id: string | null; payment_method: string; reference_no: string;
  }[]) {
    const amount = Number(p.amount);
    income += amount;
    incomeRows.push({
      key: `pay:${p.id}`, date: p.payment_date, amount, currency: p.currency || 'AED',
      clientName: p.client_name || '', projectName: p.project_id ? projectNames.get(p.project_id) ?? '—' : '',
      method: p.payment_method || '',
    });
    addProject(p.project_id, 0, amount);
  }

  for (const p of (ppay?.data ?? []) as {
    id: string; project_id: string; payment_date: string; amount: number; currency: string;
    payment_method: string; reference_no: string;
  }[]) {
    if (fromBills.has(p.id)) continue;
    const amount = Number(p.amount);
    income += amount;
    incomeRows.push({
      key: `ppay:${p.id}`, date: p.payment_date, amount, currency: p.currency || 'AED',
      clientName: '', projectName: projectNames.get(p.project_id) ?? '—', method: p.payment_method || '',
    });
    addProject(p.project_id, 0, amount);
  }

  const expense = rows.reduce((s, r) => s + r.amount, 0);

  const byProject = Array.from(projectTotals.entries())
    .map(([id, v]) => ({ id, name: projectNames.get(id) ?? '—', ...v }))
    .sort((a, b) => b.expense + b.income - (a.expense + a.income));

  return {
    rows,
    income: incomeRows,
    totals: {
      income, expense, net: income - expense, salary, petrol: petrolTotal, maintenance: maintenanceTotal,
      salaryAccrued, salaryPaid, byCategory, bySource, byProject, entryCount: rows.length,
    },
  };
}
