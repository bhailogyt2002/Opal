import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Wallet, Plus, FileDown, Pencil, Trash2, Search, Upload, Camera, Paperclip, Eye, X, AlertCircle,
  Lock, Unlock, TrendingUp, ArrowDownRight, ArrowUpRight, Check, Layers, Share2,
} from 'lucide-react';
import { supabase, type ProjectExpense } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { formatCurrency, formatDate, monthOptions } from '@/lib/format';
import { uploadToR2, getR2DownloadUrl, deleteFromR2 } from '@/lib/r2';
import Modal from '@/components/ui/Modal';
import ModalPreviewOverlay from '@/components/ui/ModalPreviewOverlay';
import Button from '@/components/ui/Button';
import { Field, Input, Select } from '@/components/ui/FormField';
import EmptyState from '@/components/ui/EmptyState';
import FileActionButtons from '@/components/ui/FileActionButtons';
import PrivacyToggle, { HIDDEN_AMOUNT } from '@/components/ui/PrivacyToggle';
import BillScanButton from '@/components/BillScanButton';
import type { ScannedBill } from '@/lib/billScan';
import ExpenseFormFields, { emptyExpenseForm, itemsToLines, linesToItems, type ExpenseFormState } from '@/components/bills/ExpenseFormFields';
import { expenseCategoryLabels, expenseCategoryColors } from '@/lib/expenseCategories';
import { loadMonthData, emptyMonthData, type AllExpenseRow, type ExpenseSource, type MonthData } from '@/lib/expensesData';
import { exportMonthReport } from '@/lib/monthReport';
import { useMonthClosure } from '@/lib/useMonthClosure';
import { useAmountPrivacy, useExpenseMonths } from '@/lib/useAmountPrivacy';
import { useRecentExpenseLines } from '@/lib/useRecentExpenseLines';
import { useProjectOptions } from '@/lib/useProjectOptions';
import { useI18n, type TranslationKey } from '@/i18n';

const SOURCE_KEYS: Record<ExpenseSource, TranslationKey> = {
  expenses: 'exp.otherExpenses',
  project_expenses: 'exp.projectExpenses',
  fuel: 'exp.petrolFuel',
  maintenance: 'exp.maintenance',
  salary: 'exp.salary',
};

const CATEGORY_KEYS: Record<string, TranslationKey> = {
  salary: 'exp.salary',
  maintenance: 'exp.maintenance',
  fuel: 'exp.petrolFuel',
};

export default function Expenses() {
  const { t } = useI18n();
  const { user } = useAuth();
  const { visible: showAmounts, toggle: toggleAmounts } = useAmountPrivacy();
  const { options: projectOptions } = useProjectOptions(false);
  const { knownItems, recentSizes } = useRecentExpenseLines();
  const dataMonths = useExpenseMonths();

  const [month, setMonth] = useState(() => monthOptions(1)[0].value);
  const [projectFilter, setProjectFilter] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [search, setSearch] = useState('');

  const [data, setData] = useState<MonthData>(emptyMonthData);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const [busy, setBusy] = useState(false);

  const { closure, closed, loading: closureLoading, setClosure } = useMonthClosure(month);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ExpenseFormState>(emptyExpenseForm);
  const [saving, setSaving] = useState(false);
  const [uploadingAtt, setUploadingAtt] = useState(false);
  const [pendingAttachment, setPendingAttachment] = useState<File | null>(null);
  const [scanFile, setScanFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const [allocOpen, setAllocOpen] = useState<AllExpenseRow | null>(null);
  const [allocProject, setAllocProject] = useState('');
  const [allocAmount, setAllocAmount] = useState('');
  const [allocNote, setAllocNote] = useState('');
  const [allocSaving, setAllocSaving] = useState(false);

  const [expTarget, setExpTarget] = useState<'shared' | 'project'>('shared');
  const [expProjectId, setExpProjectId] = useState('');

  const monthLabel = useMemo(() => {
    const [y, m] = month.split('-');
    return new Date(Number(y), Number(m) - 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  }, [month]);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError('');
    try {
      setData(await loadMonthData(month, user));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('exp.noData'));
      setData(emptyMonthData());
    }
    setLoading(false);
  }, [month, user, t]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(id);
  }, [toast]);

  const monthList = useMemo(() => {
    const opts = monthOptions(12);
    const seen = new Set(opts.map((o) => o.value));
    const extra = dataMonths
      .filter((m) => !seen.has(m))
      .map((m) => ({
        value: m,
        label: new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }),
      }));
    return [...opts, ...extra];
  }, [dataMonths]);

  const categoryLabel = useCallback((key: string) => {
    const i18nKey = CATEGORY_KEYS[key];
    if (i18nKey) return t(i18nKey);
    return expenseCategoryLabels[key] ?? key;
  }, [t]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.rows
      .filter((r) => !projectFilter || r.projectId === projectFilter)
      .filter((r) => !catFilter || r.category === catFilter)
      .filter((r) => !q || r.payee.toLowerCase().includes(q) || r.description.toLowerCase().includes(q) || r.projectName.toLowerCase().includes(q))
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  }, [data.rows, projectFilter, catFilter, search]);

  const categoryChoices = useMemo(
    () => Array.from(new Set([...Object.keys(expenseCategoryLabels), ...Object.keys(data.totals.byCategory)])),
    [data.totals.byCategory],
  );

  const filteredExpense = filtered.reduce((s, r) => s + r.amount, 0);

  const allocationsFor = (expenseId: string) =>
    data.rows.filter((r) => r.source === 'project_expenses' && r.sharedExpenseId === expenseId);

  const allocatedFor = (expenseId: string) =>
    allocationsFor(expenseId).reduce((s, r) => s + r.amount, 0);

  const openAllocate = (row: AllExpenseRow) => {
    setAllocOpen(row);
    setAllocProject('');
    setAllocAmount('');
    setAllocNote(`Allocation of shared bill ${formatDate(row.date)}`);
    setError('');
  };

  const saveAllocation = async () => {
    if (!allocOpen || !user) return;
    const amount = Number(allocAmount);
    if (!allocProject) { setError(t('exp.errNoProject')); return; }
    if (!(amount > 0)) { setError(t('bill.errAmount')); return; }
    if (amount > allocOpen.amount - allocatedFor(allocOpen.rawId) + 0.001) {
      setError(t('exp.errOverAllocate'));
      return;
    }
    if (closed) { setError(t('exp.monthClosedTitle')); return; }
    setAllocSaving(true);
    const { error: writeError } = await supabase.from('project_expenses').insert({
      project_id: allocProject,
      expense_date: allocOpen.date,
      category: allocOpen.category as ProjectExpense['category'],
      amount,
      currency: allocOpen.currency,
      notes: allocNote.trim() || `Allocated from shared bill (${formatDate(allocOpen.date)})`,
      payee: allocOpen.payee,
      attachment_path: allocOpen.attachmentPath,
      shared_expense_id: allocOpen.rawId,
    });
    setAllocSaving(false);
    if (writeError) { setError(writeError.message); return; }
    setAllocOpen(null);
    setToast({ message: t('exp.allocSaved'), type: 'success' });
    load();
  };

  const removeAllocation = async (row: AllExpenseRow) => {
    if (!confirm(t('exp.allocDeleteConfirm'))) return;
    const { error: delError } = await supabase.from('project_expenses').delete().eq('id', row.rawId);
    if (delError) { setToast({ message: delError.message, type: 'error' }); return; }
    load();
  };

  const openAdd = () => {
    setEditingId(null);
    setError('');
    setExpTarget('shared');
    setExpProjectId('');
    setPendingAttachment(null);
    setScanFile(null);
    setForm({ ...emptyExpenseForm(), expense_date: `${month}-01` });
    setModalOpen(true);
  };

  const openEdit = (row: AllExpenseRow) => {
    setEditingId(row.rawId);
    setError('');
    setScanFile(null);
    setForm({
      expense_date: row.date,
      category: row.category,
      amount: String(row.amount),
      currency: row.currency,
      payee: row.payee,
      notes: row.description,
      attachment_path: row.attachmentPath,
      items: itemsToLines(row.items),
    });
    setModalOpen(true);
  };

  const uploadAttachment = async (file: File) => {
    if (!editingId) return;
    setUploadingAtt(true);
    setError('');
    try {
      if (form.attachment_path) await deleteFromR2(form.attachment_path).catch(() => {});
      const path = await uploadToR2('expenses', editingId, file);
      await supabase.from('expenses').update({ attachment_path: path }).eq('id', editingId);
      setForm((f) => ({ ...f, attachment_path: path }));
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('exp.uploading'));
    } finally {
      setUploadingAtt(false);
    }
  };

  const removeAttachment = async () => {
    if (!editingId || !form.attachment_path) return;
    setUploadingAtt(true);
    setError('');
    try {
      await deleteFromR2(form.attachment_path);
      await supabase.from('expenses').update({ attachment_path: '' }).eq('id', editingId);
      setForm((f) => ({ ...f, attachment_path: '' }));
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('exp.uploading'));
    } finally {
      setUploadingAtt(false);
    }
  };

  const pickAttachment = (file: File) => {
    setScanFile(file);
    if (editingId) void uploadAttachment(file);
    else setPendingAttachment(file);
  };

  const applyScan = (d: ScannedBill) => {
    setForm((f) => ({
      ...f,
      payee: d.vendor || f.payee,
      expense_date: d.date || f.expense_date,
      amount: d.total || f.amount,
      notes: [f.notes.trim(), d.vatNumber ? `TRN ${d.vatNumber}` : '', d.referenceNo ? `Ref ${d.referenceNo}` : '']
        .filter(Boolean)
        .join(' · '),
    }));
  };

  /** Uploads the pending create-mode file once the row id exists, then stores its path. */
  const attachPendingFile = async (table: 'expenses' | 'project_expenses', rowId: string, file: File) => {
    const path = await uploadToR2('expenses', rowId, file);
    const { error: upError } = await supabase.from(table).update({ attachment_path: path }).eq('id', rowId);
    if (upError) throw upError;
  };

  const save = async () => {
    setError('');
    if (!form.amount || Number(form.amount) <= 0) { setError(t('bill.errAmount')); return; }
    if (!editingId && expTarget === 'project') {
      if (!expProjectId) { setError(t('exp.errNoProject')); return; }
      setSaving(true);
      const { data: pexInserted, error: pexError } = await supabase.from('project_expenses').insert({
        project_id: expProjectId,
        expense_date: form.expense_date,
        category: form.category as ProjectExpense['category'],
        amount: Number(form.amount) || 0,
        currency: form.currency,
        payee: form.payee,
        notes: form.notes,
        attachment_path: form.attachment_path,
        items: linesToItems(form),
      }).select();
      setSaving(false);
      if (pexError) { setError(pexError.message); return; }
      const newId = pexInserted?.[0]?.id;
      if (newId && pendingAttachment) {
        setSaving(true);
        try {
          await attachPendingFile('project_expenses', newId, pendingAttachment);
        } catch (err) {
          setToast({ message: err instanceof Error ? err.message : t('exp.uploading'), type: 'error' });
        }
        setSaving(false);
      }
      setPendingAttachment(null);
      setModalOpen(false);
      load();
      return;
    }
    setSaving(true);
    const payload = {
      expense_date: form.expense_date,
      category: form.category,
      amount: Number(form.amount) || 0,
      currency: form.currency,
      description: form.notes,
      payee: form.payee,
      attachment_path: form.attachment_path,
      items: linesToItems(form),
    };
    const { data: inserted, error: writeError } = editingId
      ? await supabase.from('expenses').update(payload).eq('id', editingId).select()
      : await supabase.from('expenses').insert(payload).select();
    setSaving(false);
    if (writeError) { setError(writeError.message); return; }
    const newId = !editingId && inserted?.[0] ? inserted[0].id : null;
    if (newId && pendingAttachment) {
      setSaving(true);
      try {
        await attachPendingFile('expenses', newId, pendingAttachment);
      } catch (err) {
        setToast({ message: err instanceof Error ? err.message : t('exp.uploading'), type: 'error' });
      }
      setSaving(false);
    }
    setPendingAttachment(null);
    if (!editingId && inserted?.[0]) setEditingId(inserted[0].id);
    setModalOpen(false);
    load();
  };

  const remove = async (row: AllExpenseRow) => {
    if (!user || !confirm(t('exp.confirmDelete'))) return;
    if (row.attachmentPath) await deleteFromR2(row.attachmentPath).catch(() => {});
    // Shared/general rows carry approved supervisor bills linked through
    // general_expense_id; the RPC removes those first so nothing is orphaned
    // in the Supervisor portal or the Shared Bills tab.
    const { error: delError } = await supabase.rpc('fn_delete_shared_expense', {
      p_admin_id: user.id,
      p_expense_id: row.rawId,
    });
    if (delError) { setToast({ message: delError.message, type: 'error' }); return; }
    load();
  };

  const showAttachment = async (path: string) => {
    try {
      const url = await getR2DownloadUrl(path);
      if (path.toLowerCase().endsWith('.pdf')) window.open(url, '_blank');
      else setPreviewUrl(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('exp.noData'));
    }
  };

  const closeMonth = async () => {
    if (!user || !closure) return;
    if (!confirm(t('exp.closeConfirm', { month: monthLabel }))) return;
    setBusy(true);
    const { error: rpcError } = await supabase.rpc('fn_close_expense_month', {
      p_admin_id: user.id,
      p_month: month,
      p_snapshot: {
        totals: data.totals,
        income: data.totals.income,
        expense: data.totals.expense,
        net: data.totals.net,
        entry_count: data.totals.entryCount,
      },
    });
    setBusy(false);
    if (rpcError) { setToast({ message: t('exp.errClose'), type: 'error' }); return; }
    setClosure((prev) => prev
      ? { ...prev, status: 'closed', closed_by: user.display_name || user.username, closed_at: new Date().toISOString(), snapshot: data.totals as unknown as Record<string, unknown> }
      : {
        id: '', month, status: 'closed', snapshot: data.totals as unknown as Record<string, unknown>,
        closed_by: user.display_name || user.username, closed_at: new Date().toISOString(),
        reopened_by: '', reopened_at: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
      });
    setToast({ message: t('exp.snapshotSaved'), type: 'success' });
  };

  const reopenMonth = async () => {
    if (!user) return;
    if (!confirm(t('exp.reopenConfirm', { month: monthLabel }))) return;
    setBusy(true);
    const { error: rpcError } = await supabase.rpc('fn_reopen_expense_month', { p_admin_id: user.id, p_month: month });
    setBusy(false);
    if (rpcError) { setToast({ message: t('exp.errReopen'), type: 'error' }); return; }
    setClosure((prev) => (prev ? { ...prev, status: 'open', reopened_by: user.display_name || user.username, reopened_at: new Date().toISOString() } : prev));
    setToast({ message: t('exp.monthReopened'), type: 'success' });
  };

  const downloadReport = async () => {
    if (!user) return;
    setBusy(true);
    try {
      await exportMonthReport(month, user, data);
    } catch {
      setToast({ message: t('exp.noData'), type: 'error' });
    }
    setBusy(false);
  };

  const locked = closed && user?.role !== 'admin';
  const canManage = user?.role === 'admin';

  const breakdownCards = [
    { key: 'exp.totalIncome', value: data.totals.income, icon: ArrowUpRight, tone: 'text-emerald-300' },
    { key: 'exp.totalExpense', value: data.totals.expense, icon: ArrowDownRight, tone: 'text-rose-300' },
    { key: 'exp.netProfit', value: data.totals.net, icon: TrendingUp, tone: data.totals.net >= 0 ? 'text-emerald-300' : 'text-rose-300' },
  ] as { key: TranslationKey; value: number; icon: typeof TrendingUp; tone: string }[];

  return (
    <div className="space-y-6">
      {toast && (
        <div className="fixed top-4 right-4 z-[60] animate-[fadeIn_0.2s_ease-out]">
          <div className={`flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg ${toast.type === 'success' ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'}`}>
            {toast.type === 'success' ? <Check size={18} /> : <AlertCircle size={18} />}
            <span className="text-sm font-medium">{toast.message}</span>
          </div>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-100">{t('exp.title')}</h1>
          <p className="text-slate-400 text-sm mt-1">{t('exp.allOver')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <PrivacyToggle visible={showAmounts} onToggle={toggleAmounts} />
          <Button variant="secondary" icon={<FileDown size={16} />} onClick={downloadReport} loading={busy}>
            {t('exp.monthReport')}
          </Button>
          {canManage && !closed && (
            <Button variant="secondary" icon={<Lock size={16} />} onClick={closeMonth} loading={busy}>
              {t('exp.closeMonth')}
            </Button>
          )}
          {canManage && closed && (
            <Button variant="secondary" icon={<Unlock size={16} />} onClick={reopenMonth} loading={busy}>
              {t('exp.reopenMonth')}
            </Button>
          )}
          <Button icon={<Plus size={16} />} onClick={openAdd} disabled={locked}>
            {t('exp.addExpense')}
          </Button>
        </div>
      </div>

      {closed && !closureLoading && (
        <div className="flex items-start gap-3 p-4 rounded-2xl bg-amber-500/10 border border-amber-400/30 text-amber-200">
          <Lock size={18} className="mt-0.5 flex-shrink-0" />
          <div className="min-w-0 text-sm">
            <p className="font-semibold">{t('exp.monthClosedTitle')}</p>
            <p className="text-amber-200/80 mt-0.5">{t('exp.monthClosedMsg', { month: monthLabel })}</p>
            {closure?.closed_by && <p className="text-xs text-amber-200/70 mt-1">{t('exp.closedBy', { name: closure.closed_by })}</p>}
          </div>
        </div>
      )}

      <div className="flex flex-col lg:flex-row gap-3">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input placeholder={t('exp.searchPlaceholder')} value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
        </div>
        <Select value={month} onChange={(e) => setMonth(e.target.value)} className="lg:w-48">
          {monthList.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
        </Select>
        <Select value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)} className="lg:w-52">
          <option value="">{t('exp.allProjects')}</option>
          {projectOptions.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
        <Select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="lg:w-48">
          <option value="">{t('exp.all')}</option>
          {categoryChoices.map((c) => <option key={c} value={c}>{categoryLabel(c)}</option>)}
        </Select>
      </div>

      <section className="glass bg-white/[0.055] rounded-2xl border border-white/10 p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-100">{t('exp.monthSummary')}</h2>
            <p className="text-xs text-slate-400 mt-0.5">{monthLabel} · {data.totals.entryCount} {t('exp.entryCount')}</p>
          </div>
          <Layers size={18} className="text-slate-400 flex-shrink-0" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {breakdownCards.map((card) => (
            <div key={card.key} className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
              <div className="flex items-center gap-2">
                <card.icon size={14} className={card.tone} />
                <p className="text-xs text-slate-400">{t(card.key)}</p>
              </div>
              <p className={`text-lg font-bold mt-1.5 ${card.tone}`}>{showAmounts ? formatCurrency(card.value) : HIDDEN_AMOUNT}</p>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
          {([
            { key: 'exp.salaryAccrued', value: data.totals.salaryAccrued },
            { key: 'exp.petrolFuel', value: data.totals.petrol },
            { key: 'exp.maintenance', value: data.totals.maintenance },
            { key: 'exp.salary', value: data.totals.salary },
          ] as { key: TranslationKey; value: number }[]).map((chip) => (
            <div key={chip.key} className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2.5">
              <p className="text-[11px] text-slate-400 truncate">{t(chip.key)}</p>
              <p className="text-sm font-semibold text-slate-200 mt-0.5 truncate">{showAmounts ? formatCurrency(chip.value) : HIDDEN_AMOUNT}</p>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2">
          <div>
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-2">{t('exp.categoryBreakup')}</p>
            {Object.keys(data.totals.byCategory).length === 0 ? (
              <p className="text-sm text-slate-400">{t('exp.noData')}</p>
            ) : (
              <div className="space-y-1.5">
                {Object.entries(data.totals.byCategory).sort((a, b) => b[1] - a[1]).map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between gap-3 rounded-lg bg-white/[0.03] px-3 py-2">
                    <span className="text-xs text-slate-300 truncate">{categoryLabel(k)}</span>
                    <span className="text-xs font-semibold text-slate-100 flex-shrink-0">{showAmounts ? formatCurrency(v) : HIDDEN_AMOUNT}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-2">{t('exp.projectBreakup')}</p>
            {data.totals.byProject.length === 0 ? (
              <p className="text-sm text-slate-400">{t('exp.noData')}</p>
            ) : (
              <div className="space-y-1.5">
                {data.totals.byProject.map((p) => (
                  <div key={p.id} className="rounded-lg bg-white/[0.03] px-3 py-2">
                    <p className="text-xs font-medium text-slate-200 truncate">{p.name}</p>
                    <div className="flex items-center justify-between gap-2 mt-1">
                      <span className="text-[11px] text-emerald-300">{t('exp.totalIncome')} {showAmounts ? formatCurrency(p.income) : HIDDEN_AMOUNT}</span>
                      <span className="text-[11px] text-rose-300">{t('exp.totalExpense')} {showAmounts ? formatCurrency(p.expense) : HIDDEN_AMOUNT}</span>
                      <span className="text-[11px] font-semibold text-slate-200">{showAmounts ? formatCurrency(p.income - p.expense) : HIDDEN_AMOUNT}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {error && (
        <div className="flex items-center gap-2 p-3 rounded-xl bg-red-500/10 border border-red-500/25 text-red-300 text-sm">
          <AlertCircle size={16} /> {error}
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-20"><div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" /></div>
      ) : filtered.length === 0 ? (
        <EmptyState icon={Wallet} title={t('exp.noExpenses')} message={t('exp.noData')} />
      ) : (
        <div className="glass bg-white/[0.055] rounded-2xl shadow-sm border border-white/10 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="bg-white/[0.03] border-b border-white/10">
                  <th className="text-left text-xs font-semibold text-slate-400 px-4 py-3">{t('exp.date')}</th>
                  <th className="text-left text-xs font-semibold text-slate-400 px-4 py-3">{t('exp.source')}</th>
                  <th className="text-left text-xs font-semibold text-slate-400 px-4 py-3">{t('exp.project')}</th>
                  <th className="text-left text-xs font-semibold text-slate-400 px-4 py-3">{t('exp.category')}</th>
                  <th className="text-left text-xs font-semibold text-slate-400 px-4 py-3">{t('exp.payee')}</th>
                  <th className="text-left text-xs font-semibold text-slate-400 px-4 py-3">{t('exp.description')}</th>
                  <th className="text-right text-xs font-semibold text-slate-400 px-4 py-3">{t('exp.amount')}</th>
                  <th className="text-right text-xs font-semibold text-slate-400 px-4 py-3">{t('exp.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {filtered.map((row) => {
                  const isSharedRow = row.source === 'expenses' && row.shared;
                  return (
                  <tr key={row.key} className={`group transition-colors ${isSharedRow ? 'bg-gradient-to-r from-amber-400/[0.14] via-teal-500/[0.08] to-transparent border-l-2 border-l-teal-300/80 hover:from-amber-400/[0.2] hover:via-teal-500/[0.12]' : 'hover:bg-white/[0.06]'}`}>
                    <td className="px-4 py-3 text-sm text-slate-400 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5">
                        {closed && <Lock size={12} className="text-amber-300" aria-label={t('exp.lockedHint')} />}
                        {formatDate(row.date)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="px-2.5 py-1 text-xs font-medium rounded-full bg-white/[0.06] text-slate-300 whitespace-nowrap">{t(SOURCE_KEYS[row.source])}</span>
                    </td>
                    <td className="px-4 py-3 text-sm text-slate-300 max-w-[180px] truncate">
                      {isSharedRow ? (
                        <span
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-full bg-teal-500/15 text-teal-200 border border-teal-400/40 whitespace-nowrap transition-shadow duration-200 group-hover:shadow-[0_0_14px_rgba(45,212,191,0.35)]"
                          title={t('exp.sharedHint')}
                        >
                          <Share2 size={11} /> {t('exp.sharedTag')}
                        </span>
                      ) : (
                        row.projectName || '—'
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`px-2.5 py-1 text-xs font-medium rounded-full whitespace-nowrap ${expenseCategoryColors[row.category] ?? 'bg-white/[0.03] text-slate-200'}`}>
                        {categoryLabel(row.category)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-sm text-slate-400 max-w-[160px] truncate">{row.payee || '—'}</td>
                    <td className="px-4 py-3 text-sm text-slate-400 max-w-[240px]">
                      {row.source === 'expenses' && row.shared && allocationsFor(row.rawId).length > 0 && (
                        <div className="text-xs text-cyan-300/90 mb-1">
                          {t('exp.allocatedOf', {
                            allocated: formatCurrency(allocatedFor(row.rawId), row.currency),
                            total: formatCurrency(row.amount, row.currency),
                          })}
                        </div>
                      )}
                      {row.source === 'project_expenses' && row.sharedExpenseId && (
                        <div className="text-xs text-cyan-300/90 mb-1">{t('exp.fromSharedBill')}</div>
                      )}
                      {row.description || (row.items.length === 0 ? '—' : '')}
                      {row.items.map((l, i) => (
                        <div key={i} className="text-xs text-slate-400 mt-0.5">
                          {l.item || 'Item'}{l.size ? ` ${l.size} ${l.unit}` : ''} · {l.boxes} × {l.pcs_per_box}
                        </div>
                      ))}
                    </td>
                    <td className="px-4 py-3 text-right text-sm font-bold text-slate-100 whitespace-nowrap">{showAmounts ? formatCurrency(row.amount, row.currency) : HIDDEN_AMOUNT}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        {row.attachmentPath && (
                          <button onClick={() => showAttachment(row.attachmentPath)} className="p-2 rounded-lg text-blue-300 hover:bg-blue-500/15 transition-colors" title={t('exp.billReceipt')}>
                            <Paperclip size={15} />
                          </button>
                        )}
                        {row.attachmentPath && <FileActionButtons path={row.attachmentPath} title={t('exp.billReceipt')} onError={setError} />}
                        {row.source === 'expenses' && canManage && (
                          <>
                            <button
                              onClick={() => openAllocate(row)}
                              disabled={locked}
                              className="p-2 rounded-lg text-cyan-300 hover:bg-cyan-500/15 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                              title={t('exp.allocate')}
                            >
                              <Share2 size={15} />
                            </button>
                            <button onClick={() => openEdit(row)} disabled={locked} className="p-2 rounded-lg text-slate-400 hover:bg-white/10 transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
                              <Pencil size={15} />
                            </button>
                            <button onClick={() => remove(row)} disabled={locked} className="p-2 rounded-lg text-red-400 hover:bg-red-500/15 transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
                              <Trash2 size={15} />
                            </button>
                          </>
                        )}
                        {row.source === 'project_expenses' && row.sharedExpenseId && canManage && (
                          <button onClick={() => removeAllocation(row)} disabled={locked} className="p-2 rounded-lg text-red-400 hover:bg-red-500/15 transition-colors disabled:opacity-40 disabled:cursor-not-allowed" title={t('exp.allocRemove')}>
                            <Trash2 size={15} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between gap-3 px-4 py-3 border-t border-white/10 bg-white/[0.02]">
            <span className="text-xs text-slate-400">{filtered.length} {t('exp.entryCount')}</span>
            <span className="text-sm font-bold text-slate-100">{t('exp.totalExpense')}: {showAmounts ? formatCurrency(filteredExpense) : HIDDEN_AMOUNT}</span>
          </div>
        </div>
      )}

      <Modal open={allocOpen !== null} onClose={() => setAllocOpen(null)} title={t('exp.allocateTitle')}
        footer={
          <>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setAllocOpen(null)}>{t('exp.cancel')}</Button>
              <Button onClick={saveAllocation} loading={allocSaving}>{t('exp.allocSave')}</Button>
            </div>
          </>
        }
      >
        {allocOpen && (
          <div className="space-y-4">
            <div className="rounded-xl bg-white/[0.03] border border-white/10 p-3 text-sm">
              <p className="text-slate-200 font-medium">{categoryLabel(allocOpen.category)} · {formatDate(allocOpen.date)}</p>
              <p className="text-slate-400 text-xs mt-1">{t('exp.allocBillTotal')}: <span className="font-semibold text-slate-100">{formatCurrency(allocOpen.amount, allocOpen.currency)}</span></p>
              <p className="text-slate-400 text-xs mt-0.5">{t('exp.allocRemaining')}: <span className="font-semibold text-cyan-300">{formatCurrency(allocOpen.amount - allocatedFor(allocOpen.rawId), allocOpen.currency)}</span></p>
            </div>
            <Field label={t('exp.project')}>
              <Select value={allocProject} onChange={(e) => setAllocProject(e.target.value)}>
                <option value="">{t('exp.allProjects')}</option>
                {projectOptions.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select>
            </Field>
            <Field label={t('exp.amount')}>
              <Input type="number" min="0" step="0.01" value={allocAmount} onChange={(e) => setAllocAmount(e.target.value)} placeholder="0.00" />
            </Field>
            <Field label={t('exp.notes')}>
              <Input value={allocNote} onChange={(e) => setAllocNote(e.target.value)} />
            </Field>
            <p className="text-xs text-slate-400">{t('exp.allocHint')}</p>
          </div>
        )}
      </Modal>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editingId ? t('exp.editExpense') : t('exp.addExpense')}
        footer={
          <>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setModalOpen(false)}>{t('exp.cancel')}</Button>
              <Button onClick={save} loading={saving}>{editingId ? t('exp.update') : t('exp.addExpense')}</Button>
            </div>
          </>
        }
      >
        <div className="space-y-4">
          {error && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-red-500/10 text-red-400 text-sm">
              <AlertCircle size={16} /> {error}
            </div>
          )}

          {!editingId && (
            <Field label={t('bill.fieldProject')}>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setExpTarget('shared')}
                  className={`px-3 py-2.5 rounded-xl text-sm font-medium border text-start transition-colors ${expTarget === 'shared' ? 'bg-cyan-500/15 border-cyan-400 text-cyan-200' : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.07]'}`}
                >
                  {t('shared.submitTitle')}
                </button>
                <button
                  type="button"
                  onClick={() => setExpTarget('project')}
                  className={`px-3 py-2.5 rounded-xl text-sm font-medium border text-start transition-colors ${expTarget === 'project' ? 'bg-amber-500/15 border-amber-400 text-amber-200' : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.07]'}`}
                >
                  {t('bill.fieldProject')}
                </button>
              </div>
              {expTarget === 'shared' ? (
                <p className="mt-2 text-xs text-cyan-300/80">{t('shared.submitHint')}</p>
              ) : (
                <div className="mt-2">
                  <Select value={expProjectId} onChange={(e) => setExpProjectId(e.target.value)}>
                    <option value="">{t('bill.selectProject')}</option>
                    {projectOptions.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </Select>
                </div>
              )}
            </Field>
          )}

          <ExpenseFormFields form={form} onChange={setForm} recentSizes={recentSizes} knownItems={knownItems} idPrefix="expense-page" />

          <div className="pt-3 border-t border-white/10">
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-2">{t('exp.billReceipt')}</p>
            {form.attachment_path ? (
              <div className="flex items-center justify-between p-3 rounded-xl bg-white/[0.03]">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-blue-500/20 flex items-center justify-center flex-shrink-0">
                    <Paperclip size={16} className="text-blue-300" />
                  </div>
                  <span className="text-sm font-medium text-slate-200 truncate">{t('exp.receiptAttached')}</span>
                </div>
                <div className="flex items-center gap-1 flex-shrink-0">
                  <button onClick={() => showAttachment(form.attachment_path)} className="p-2 rounded-lg text-blue-300 hover:bg-blue-500/15 transition-colors">
                    <Eye size={15} />
                  </button>
                  <button onClick={removeAttachment} className="p-2 rounded-lg text-red-400 hover:bg-red-500/15 transition-colors">
                    <X size={15} />
                  </button>
                </div>
              </div>
            ) : pendingAttachment ? (
              <div className="flex items-center justify-between p-3 rounded-xl bg-white/[0.03]">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-blue-500/20 flex items-center justify-center flex-shrink-0">
                    <Paperclip size={16} className="text-blue-300" />
                  </div>
                  <span className="text-sm font-medium text-slate-200 truncate">{pendingAttachment.name}</span>
                </div>
                <button onClick={() => setPendingAttachment(null)} className="p-2 rounded-lg text-red-400 hover:bg-red-500/15 transition-colors flex-shrink-0">
                  <X size={15} />
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <label className="flex flex-col items-center justify-center gap-2 p-4 rounded-xl border-2 border-dashed border-white/10 hover:border-amber-400 hover:bg-amber-400/15 cursor-pointer transition-all">
                  <Upload size={20} className="text-slate-400" />
                  <span className="text-sm text-slate-400 text-center">{uploadingAtt ? t('exp.uploading') : t('exp.uploadBill')}</span>
                  <input type="file" className="hidden" accept="image/*,.pdf" onChange={(e) => { const f = e.target.files?.[0]; if (f) pickAttachment(f); e.target.value = ''; }} />
                </label>
                <label className="flex flex-col items-center justify-center gap-2 p-4 rounded-xl border-2 border-dashed border-white/10 hover:border-amber-400 hover:bg-amber-400/15 cursor-pointer transition-all">
                  <Camera size={20} className="text-slate-400" />
                  <span className="text-sm text-slate-400 text-center">{uploadingAtt ? t('exp.uploading') : t('exp.takePhoto')}</span>
                  <input type="file" className="hidden" accept="image/*" capture="environment" onChange={(e) => { const f = e.target.files?.[0]; if (f) pickAttachment(f); e.target.value = ''; }} />
                </label>
              </div>
            )}
            {scanFile && (
              <div className="mt-2">
                <BillScanButton file={scanFile} onScan={applyScan} />
              </div>
            )}
          </div>
        </div>
      </Modal>

      <ModalPreviewOverlay url={previewUrl} onClose={() => setPreviewUrl(null)} />
    </div>
  );
}
