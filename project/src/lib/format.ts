export function formatCurrency(amount: number, currency: string = 'AED'): string {
  void currency;
  return `AED ${Number(amount || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DISPLAY_DATE = /^(\d{2})\/(\d{2})\/(\d{4})$/;

export function isoToDisplayDate(iso: string): string {
  const m = ISO_DATE.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}

export function displayToIsoDate(text: string): string | null {
  const m = DISPLAY_DATE.exec(text);
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

export function formatDate(date: string | null): string {
  if (!date) return '—';
  const dateOnly = isoToDisplayDate(date);
  if (dateOnly) return dateOnly;
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return '—';
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

export function formatMonth(date: string): string {
  return new Date(date).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
}

export function getMonthYear(date: string): string {
  const d = new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function todayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

export function monthOptions(count: number = 12): { value: string; label: string }[] {
  const now = new Date();
  const opts: { value: string; label: string }[] = [];
  for (let i = 0; i < count; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const label = d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
    opts.push({ value, label });
  }
  return opts;
}
