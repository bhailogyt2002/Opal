import { fetchAsDataUrl } from '@/lib/r2';
import { getBranding } from '@/lib/branding';
import { getR2DownloadUrl } from '@/lib/r2';
import { formatCurrency, formatDate } from '@/lib/format';
import { expenseCategoryLabels } from '@/lib/expenseCategories';
import type { MonthData } from '@/lib/expensesData';
import type { PortalUser } from '@/lib/auth';
import { loadMonthData } from '@/lib/expensesData';

const COMPANY = 'Aura Stone Technical Services LLC';

export const categoryLabel = (key: string) =>
  expenseCategoryLabels[key]
  ?? (key === 'salary' ? 'Salary'
    : key === 'maintenance' ? 'Vehicle Maintenance'
      : key === 'payments_out' ? 'Payments (out)'
        : key);

export const SOURCE_ORDER = ['expenses', 'project_expenses', 'fuel', 'maintenance', 'salary', 'payments_out'] as const;

export const sourceLabel = (key: string) =>
  key === 'expenses' ? 'Other Expenses'
    : key === 'project_expenses' ? 'Project Expenses'
      : key === 'fuel' ? 'Petrol / Fuel'
        : key === 'maintenance' ? 'Vehicle Maintenance'
          : key === 'salary' ? 'Salary'
            : key === 'payments_out' ? 'Payments (out)'
              : key;

export async function letterheadDataUrl(): Promise<string | undefined> {
  try {
    const branding = await getBranding(false);
    const path = branding.letterheadPath;
    const url = path ? await getR2DownloadUrl(path) : '/Letterhead.jpg';
    return await fetchAsDataUrl(url);
  } catch {
    return undefined;
  }
}

/**
 * Builds the month PDF. Works for a month that is still open as well as one
 * that has already been closed — the figures are recalculated from the source
 * records, so an open month always reflects its latest entries.
 */
export async function exportMonthReport(month: string, user: PortalUser, data?: MonthData) {
  const { generatePDF } = await import('@/lib/pdf');
  const monthData = data ?? await loadMonthData(month, user);
  const { totals, rows } = monthData;

  const [year, mon] = month.split('-');
  const monthLabel = new Date(Number(year), Number(mon) - 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

  const categoryRows = Object.entries(totals.byCategory)
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => [categoryLabel(k), formatCurrency(v)]);

  const projectRows = totals.byProject.map((p) => [
    p.name,
    formatCurrency(p.income),
    formatCurrency(p.expense),
    formatCurrency(p.income - p.expense),
  ]);

  const detailRows = rows
    .slice()
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .map((r) => [
      formatDate(r.date),
      r.projectName || '—',
      sourceLabel(r.source),
      categoryLabel(r.category),
      r.payee || '—',
      formatCurrency(r.amount, r.currency),
    ]);

  generatePDF(
    'Monthly Income & Expense Report',
    `${COMPANY} · ${monthLabel} · Generated ${new Date().toLocaleDateString('en-GB')}`,
    {
      head: [['Date', 'Project', 'Source', 'Category', 'Payee', 'Amount']],
      body: detailRows,
    },
    [
      { label: 'Total Income (received)', value: formatCurrency(totals.income) },
      { label: 'Total Expense', value: formatCurrency(totals.expense) },
      { label: 'Net Profit', value: formatCurrency(totals.net) },
      { label: 'Entries', value: String(totals.entryCount) },
      ...categoryRows.map(([label, value]) => ({ label: `Expense · ${label}`, value })),
      ...projectRows.map(([name, income, expense, net]) => ({
        label: `Project · ${name}`,
        value: `Income ${income} · Expense ${expense} · Net ${net}`,
      })),
    ],
    `month-report-${month}.pdf`,
    { letterheadDataUrl: await letterheadDataUrl() },
  );
}
