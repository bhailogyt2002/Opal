import { useCallback, useEffect, useMemo, useState } from 'react';
import { Share2, Plus, Check, AlertCircle } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { formatCurrency, formatDate, monthOptions } from '@/lib/format';
import { monthRange } from '@/lib/expensesData';
import { expenseCategoryLabels } from '@/lib/expenseCategories';
import { useProjectOptions } from '@/lib/useProjectOptions';
import { useMonthClosure } from '@/lib/useMonthClosure';
import { useI18n } from '@/i18n';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import { Field, Input, Select } from '@/components/ui/FormField';
import ProjectSelect from '@/components/bills/ProjectSelect';
import EmptyState from '@/components/ui/EmptyState';

type SharedBill = {
  id: string;
  bill_date: string;
  category: string;
  amount: number;
  currency: string;
  payee: string;
  description: string;
  status: string;
  general_expense_id: string | null;
};

/**
 * Supervisor-facing view of approved shared (general stock) bills. Shows only
 * the bills and their remaining unallocated balance — never Main Expenses,
 * company totals or other projects. Allocating a portion adds it to the chosen
 * project's expenses; the bill itself stays counted once in Main Expenses.
 */
export default function SharedBills() {
  const { user } = useAuth();
  const { t } = useI18n();
  const { options: projectOptions, loading: projectsLoading } = useProjectOptions(true);

  const [month, setMonth] = useState(() => monthOptions(1)[0].value);
  const [bills, setBills] = useState<SharedBill[]>([]);
  const [allocated, setAllocated] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const [allocBill, setAllocBill] = useState<SharedBill | null>(null);
  const [allocProject, setAllocProject] = useState('');
  const [allocAmount, setAllocAmount] = useState('');
  const [allocNote, setAllocNote] = useState('');
  const [saving, setSaving] = useState(false);

  const { closed } = useMonthClosure(month);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(id);
  }, [toast]);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    const { start, end } = monthRange(month);
    const [billsRes, allocsRes] = await Promise.all([
      supabase
        .from('supervisor_bills')
        .select('id, bill_date, category, amount, currency, payee, description, status, general_expense_id')
        .eq('is_shared', true)
        .in('status', ['approved', 'edited_approved'])
        .gte('bill_date', start)
        .lte('bill_date', end)
        .order('bill_date', { ascending: false }),
      supabase
        .from('project_expenses')
        .select('amount, shared_expense_id')
        .not('shared_expense_id', 'is', null)
        .gte('expense_date', start)
        .lte('expense_date', end),
    ]);
    if (billsRes.error || allocsRes.error) {
      setLoadError(t('shared.loadError'));
      setBills([]);
      setAllocated({});
      setLoading(false);
      return;
    }
    const rows = (billsRes.data ?? []) as unknown as SharedBill[];
    setBills(rows);
    const sums: Record<string, number> = {};
    for (const a of (allocsRes.data ?? []) as { amount: number; shared_expense_id: string | null }[]) {
      if (!a.shared_expense_id) continue;
      sums[a.shared_expense_id] = (sums[a.shared_expense_id] || 0) + Number(a.amount);
    }
    setAllocated(sums);
    setLoading(false);
  }, [month, t]);

  useEffect(() => { load(); }, [load]);

  const allocatedFor = (expenseId: string | null) => (expenseId ? allocated[expenseId] ?? 0 : 0);

  const totals = useMemo(() => {
    const total = bills.reduce((s, b) => s + Number(b.amount), 0);
    const alloc = bills.reduce((s, b) => s + allocatedFor(b.general_expense_id), 0);
    return { total, alloc, remaining: total - alloc };
  }, [bills, allocated]);

  const openAllocate = (bill: SharedBill) => {
    setError('');
    setAllocBill(bill);
    setAllocProject('');
    setAllocAmount('');
    setAllocNote(`Allocation of shared bill ${formatDate(bill.bill_date)}`);
  };

  const saveAllocation = async () => {
    if (!allocBill || !user) return;
    const amount = Number(allocAmount);
    if (!allocProject) { setError(t('shared.noProject')); return; }
    if (!(amount > 0)) { setError(t('bill.errAmount')); return; }
    if (amount > allocBill.amount - allocatedFor(allocBill.general_expense_id) + 0.001) {
      setError(t('shared.overAllocate'));
      return;
    }
    if (closed) { setError(t('shared.monthClosed')); return; }
    setSaving(true);
    const { error: writeError } = await supabase.from('project_expenses').insert({
      project_id: allocProject,
      expense_date: allocBill.bill_date,
      category: allocBill.category as 'fuel' | 'material_purchase' | 'site_expenses' | 'tea_food' | 'miscellaneous',
      amount,
      currency: allocBill.currency,
      notes: allocNote.trim() || `Allocated from shared bill (${formatDate(allocBill.bill_date)})`,
      payee: allocBill.payee || '',
      shared_expense_id: allocBill.general_expense_id,
    });
    setSaving(false);
    if (writeError) { setError(writeError.message); return; }
    setAllocBill(null);
    setToast({ message: t('shared.saved'), type: 'success' });
    load();
  };

  const monthLabel = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1)
    .toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

  return (
    <div className="space-y-6">
      {toast && (
        <div className="fixed top-4 right-4 z-[60]">
          <div className={`flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg ${toast.type === 'success' ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'}`}>
            {toast.type === 'success' ? <Check size={18} /> : <AlertCircle size={18} />}
            <span className="text-sm font-medium">{toast.message}</span>
          </div>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-100">{t('shared.tabTitle')}</h1>
          <p className="text-slate-400 text-sm mt-1">{t('shared.tabSubtitle')}</p>
        </div>
        <Select value={month} onChange={(e) => setMonth(e.target.value)} className="sm:w-48" aria-label="Shared bills month">
          {monthOptions(12).map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
        </Select>
      </div>

      {closed && (
        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-400/30 text-amber-200 text-sm">
          {t('shared.monthClosed')}
        </div>
      )}

      {!loading && bills.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
            <p className="text-xs text-slate-400">{t('shared.billTotal')}</p>
            <p className="text-lg font-bold text-slate-100 mt-1">{formatCurrency(totals.total)}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
            <p className="text-xs text-slate-400">{t('shared.allocated')}</p>
            <p className="text-lg font-bold text-emerald-300 mt-1">{formatCurrency(totals.alloc)}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
            <p className="text-xs text-slate-400">{t('shared.remainingUnallocated')}</p>
            <p className="text-lg font-bold text-cyan-300 mt-1">{formatCurrency(totals.remaining)}</p>
          </div>
        </div>
      )}

      {loadError && <p className="text-sm text-red-400">{loadError}</p>}

      {loading ? (
        <div className="flex justify-center py-20"><div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" /></div>
      ) : bills.length === 0 ? (
        <EmptyState icon={Share2} title={t('shared.empty')} message={t('shared.emptyMsg')} />
      ) : (
        <div className="space-y-3">
          {bills.map((bill) => {
            const alloc = allocatedFor(bill.general_expense_id);
            const remaining = Number(bill.amount) - alloc;
            const pct = Number(bill.amount) > 0 ? Math.min(100, (alloc / Number(bill.amount)) * 100) : 0;
            return (
              <div key={bill.id} className="glass bg-white/[0.055] rounded-2xl shadow-sm border border-white/10 p-4 sm:p-5">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium rounded-full bg-cyan-500/10 text-cyan-300 border border-cyan-400/30">
                        <Share2 size={11} /> {t('shared.submitTitle')}
                      </span>
                      <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-white/[0.06] text-slate-300">
                        {expenseCategoryLabels[bill.category] ?? bill.category}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400">{formatDate(bill.bill_date)}</p>
                    {(bill.payee || bill.description) && (
                      <p className="text-sm text-slate-400 truncate">{[bill.payee, bill.description].filter(Boolean).join(' - ')}</p>
                    )}
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className="text-base font-bold text-slate-100">{formatCurrency(bill.amount, bill.currency)}</p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {t('shared.allocated')}: <span className="text-emerald-300 font-semibold">{formatCurrency(alloc, bill.currency)}</span>
                      {' · '}
                      {t('shared.remaining')}: <span className="text-cyan-300 font-semibold">{formatCurrency(remaining, bill.currency)}</span>
                    </p>
                  </div>
                </div>
                <div className="mt-3 h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                  <div className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all" style={{ width: `${pct}%` }} />
                </div>
                <div className="mt-3 pt-3 border-t border-white/10 flex justify-end">
                  <Button size="sm" variant="secondary" icon={<Plus size={14} />} onClick={() => openAllocate(bill)} disabled={closed || remaining <= 0.001}>
                    {t('shared.allocateBtn')}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal open={allocBill !== null} onClose={() => setAllocBill(null)} title={t('shared.allocateTitle')}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setAllocBill(null)}>{t('exp.cancel')}</Button>
            <Button onClick={saveAllocation} loading={saving}>{t('exp.allocSave')}</Button>
          </div>
        }
      >
        {allocBill && (
          <div className="space-y-4">
            <div className="rounded-xl bg-white/[0.03] border border-white/10 p-3 text-sm">
              <p className="text-slate-200 font-medium">
                {expenseCategoryLabels[allocBill.category] ?? allocBill.category} · {formatDate(allocBill.bill_date)}
              </p>
              <p className="text-slate-400 text-xs mt-1">{t('shared.billTotal')}: <span className="font-semibold text-slate-100">{formatCurrency(allocBill.amount, allocBill.currency)}</span></p>
              <p className="text-slate-400 text-xs mt-0.5">{t('shared.remainingUnallocated')}: <span className="font-semibold text-cyan-300">{formatCurrency(allocBill.amount - allocatedFor(allocBill.general_expense_id), allocBill.currency)}</span></p>
            </div>
            <Field label={t('exp.project')}>
              <ProjectSelect
                options={projectOptions}
                value={allocProject}
                onChange={setAllocProject}
                loading={projectsLoading}
                labels={{
                  placeholder: t('bill.selectProject'),
                  search: t('bill.searchProject'),
                  empty: t('bill.noProjects'),
                  loading: t('bill.loadingProjects'),
                  change: t('bill.change'),
                  noLocation: t('proj.locationNotSet'),
                  noClient: t('proj.noClient'),
                }}
              />
            </Field>
            <Field label={t('exp.amount')}>
              <Input type="number" min="0" step="0.01" value={allocAmount} onChange={(e) => setAllocAmount(e.target.value)} placeholder="0.00" />
            </Field>
            <Field label={t('shared.note')}>
              <Input value={allocNote} onChange={(e) => setAllocNote(e.target.value)} />
            </Field>
            <p className="text-xs text-slate-400">{t('shared.hint')}</p>
            {error && <p className="text-sm text-red-400">{error}</p>}
          </div>
        )}
      </Modal>
    </div>
  );
}
