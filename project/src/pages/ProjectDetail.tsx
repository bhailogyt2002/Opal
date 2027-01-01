import { useEffect, useState, useCallback } from 'react';
import { ArrowLeft, Wallet, Receipt, TrendingDown, TrendingUp, Scale, Plus, Pencil, Trash2, Upload, Paperclip, Eye, X, AlertCircle, MapPin, User, Calendar, Clock, CheckCircle2, Camera, FolderOpen, AudioLines } from 'lucide-react';
import { supabase, type Project, type ProjectExpense, type ProjectPayment } from '@/lib/supabase';
import { formatCurrency, formatDate, todayStr } from '@/lib/format';
import { uploadToR2, getR2DownloadUrl, deleteFromR2 } from '@/lib/r2';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import { Field, Input, Select, Textarea } from '@/components/ui/FormField';
import EmptyState from '@/components/ui/EmptyState';
import FileActionButtons from '@/components/ui/FileActionButtons';
import DateField from '@/components/ui/DateField';
import ExpenseFormFields, { emptyExpenseForm, itemsToLines, linesToItems, type ExpenseFormState } from '@/components/bills/ExpenseFormFields';
import { expenseCategoryLabels, expenseCategoryColors } from '@/lib/expenseCategories';
import ProjectDocuments from '@/components/projects/ProjectDocuments';
import VoiceProofLog from '@/components/projects/VoiceProofLog';
import { ReceiptText } from 'lucide-react';
import PaymentReceiptVoucherModal from '@/components/projects/PaymentReceiptVoucherModal';
import MediaPreview, { usePreviewUrls, type PreviewItem } from '@/components/ui/MediaPreview';

const methodLabels: Record<string, string> = {
  cash: 'Cash', bank_transfer: 'Bank Transfer', cheque: 'Cheque', online: 'Online', other: 'Other',
};

type ExpenseLine = { item: string; size: number; unit: 'mm' | 'cm' | 'm' | 'inch'; boxes: number; pcs_per_box: number };
type ExpenseWithItems = ProjectExpense & { items?: ExpenseLine[] | null };

const itemsOf = (e: ProjectExpense): ExpenseLine[] => (e as ExpenseWithItems).items ?? [];
const isDrumItem = (item: string) => ['glue', 'hardner', 'hardener'].includes(item.trim().toLowerCase());
const lineSummary = (l: ExpenseLine) =>
  isDrumItem(l.item)
    ? `${l.item || 'Item'} · ${l.boxes} drum × ${l.pcs_per_box} = ${l.boxes * l.pcs_per_box} pcs`
    : `${l.item || 'Item'}${l.size ? ` ${l.size} ${l.unit}` : ''} · ${l.boxes} box × ${l.pcs_per_box} = ${l.boxes * l.pcs_per_box} pcs`;

export default function ProjectDetail({ project, onBack, onProjectUpdate }: { project: Project; onBack: () => void; onProjectUpdate?: () => void }) {
  const [expenses, setExpenses] = useState<ProjectExpense[]>([]);
  const [payments, setPayments] = useState<ProjectPayment[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'summary' | 'expenses' | 'payments' | 'documents' | 'voice'>('summary');
  const [thumbnailUrl, setThumbnailUrl] = useState<string | null>(null);
  const [thumbUploading, setThumbUploading] = useState(false);

  // Expense modal state
  const [expModalOpen, setExpModalOpen] = useState(false);
  const [expEditing, setExpEditing] = useState<ProjectExpense | null>(null);
  const [expSaving, setExpSaving] = useState(false);
  const [expUploading, setExpUploading] = useState(false);
  const [expPendingFile, setExpPendingFile] = useState<File | null>(null);
  const [expForm, setExpForm] = useState<ExpenseFormState>(emptyExpenseForm);

  // Sizes/items used before (this project and others), so they can be picked with one tap
  const [pastLines, setPastLines] = useState<ExpenseLine[]>([]);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [a, b] = await Promise.all([
        supabase.from('project_expenses').select('items').order('created_at', { ascending: false }).limit(100),
        supabase.from('expenses').select('items').order('created_at', { ascending: false }).limit(100),
      ]);
      const rows = [...(a.data || []), ...(b.data || [])] as { items?: ExpenseLine[] | null }[];
      if (!cancelled) setPastLines(rows.flatMap((r) => r.items ?? []));
    })();
    return () => { cancelled = true; };
  }, []);

  const allLines: ExpenseLine[] = [...expenses.flatMap((e) => itemsOf(e)), ...pastLines];
  const knownItems: string[] = Array.from(new Set<string>(['Angle', 'Glue', 'Hardner', ...allLines.map((l) => l.item).filter(Boolean)]));
  const recentSizeMap = new Map<string, ExpenseLine>();
  for (const l of allLines) {
    if (l.size && !recentSizeMap.has(`${l.size}|${l.unit}`)) recentSizeMap.set(`${l.size}|${l.unit}`, l);
  }
  const recentSizes: ExpenseLine[] = Array.from(recentSizeMap.values()).slice(0, 8);

  // Payment modal state
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payEditing, setPayEditing] = useState<ProjectPayment | null>(null);
  const [paySaving, setPaySaving] = useState(false);
  const [payUploading, setPayUploading] = useState(false);
  const [payPendingFile, setPayPendingFile] = useState<File | null>(null);
  const [payForm, setPayForm] = useState({
      payment_date: todayStr(), amount: '', payment_method: 'cash', reference_no: '', notes: '', attachment_path: '',
  });
const [voucherPayment, setVoucherPayment] = useState<ProjectPayment | null>(null);
  const [error, setError] = useState('');
  const { previewItems, previewIndex, setPreviewIndex, previewOpen, openPreview, closePreview } = usePreviewUrls();

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const [expRes, payRes] = await Promise.all([
      supabase.from('project_expenses').select('*').eq('project_id', project.id).order('expense_date', { ascending: false }),
      supabase.from('project_payments').select('*').eq('project_id', project.id).order('payment_date', { ascending: false }),
    ]);
    if (expRes.error) {
      setError(`Failed to load expenses: ${expRes.error.message}`);
    } else if (payRes.error) {
      setError(`Failed to load payments: ${payRes.error.message}`);
    }
    setExpenses((expRes.data || []) as ProjectExpense[]);
    setPayments((payRes.data || []) as ProjectPayment[]);
    setLoading(false);
  }, [project.id]);

  useEffect(() => {
    load();
    if (project.thumbnail) {
      getR2DownloadUrl(project.thumbnail).then(setThumbnailUrl).catch(() => setThumbnailUrl(null));
    } else {
      setThumbnailUrl(null);
    }
  }, [load, project.thumbnail]);

  const totalExpenses = expenses.reduce((s, e) => s + Number(e.amount), 0);
  const totalPayments = payments.reduce((s, p) => s + Number(p.amount), 0);
  const netBalance = totalPayments - totalExpenses;

  // --- Expense CRUD ---
  const openAddExpense = () => {
    setExpEditing(null);
    setExpJustSaved(false);
    setExpPendingFile(null);
    setError('');
    setExpForm(emptyExpenseForm());
    setExpModalOpen(true);
  };

  const openEditExpense = (e: ProjectExpense) => {
    setExpEditing(e);
    setExpJustSaved(false);
    setExpPendingFile(null);
    setError('');
    setExpForm({
      expense_date: e.expense_date, category: e.category, amount: String(e.amount), currency: e.currency || 'AED',
      payee: e.payee || '', notes: e.notes, attachment_path: e.attachment_path || '', items: itemsToLines(itemsOf(e)),
    });
    setExpModalOpen(true);
  };

  const [expJustSaved, setExpJustSaved] = useState(false);

  const saveExpense = async () => {
    if (!expForm.amount) return;
    setExpSaving(true);
    setError('');
    const payload = {
      project_id: project.id,
      expense_date: expForm.expense_date,
      category: expForm.category,
      amount: Number(expForm.amount) || 0,
      currency: expForm.currency,
      payee: expForm.payee,
      notes: expForm.notes,
      attachment_path: expForm.attachment_path,
      items: linesToItems(expForm),
    };
    if (expEditing) {
      const { error: uerr } = await supabase.from('project_expenses').update(payload).eq('id', expEditing.id);
      if (uerr) { setError(`Update failed: ${uerr.message}`); setExpSaving(false); return; }
      setExpSaving(false);
      setExpModalOpen(false);
    } else {
      const { data, error: ierr } = await supabase.from('project_expenses').insert(payload).select();
      if (ierr) { setError(`Add failed: ${ierr.message}`); setExpSaving(false); return; }
      const created = data?.[0] as ProjectExpense | undefined;
      if (created) {
        setExpEditing(created);
        setExpJustSaved(true);
        if (expPendingFile) {
          setExpUploading(true);
          try {
            const key = await uploadToR2('expenses', created.id, expPendingFile);
            await supabase.from('project_expenses').update({ attachment_path: key }).eq('id', created.id);
            setExpForm((prev) => ({ ...prev, attachment_path: key }));
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Attachment upload failed.');
          } finally {
            setExpUploading(false);
            setExpPendingFile(null);
          }
        }
      } else {
        setExpModalOpen(false);
      }
      setExpSaving(false);
    }
    load();
  };

  const removeExpense = async (e: ProjectExpense) => {
    if (!confirm('Delete this project expense?')) return;
    if (e.attachment_path) await deleteFromR2(e.attachment_path).catch(() => {});
    const { error: derr } = await supabase.from('project_expenses').delete().eq('id', e.id);
    if (derr) { setError(`Delete failed: ${derr.message}`); return; }
    load();
  };

  const uploadExpenseAttachment = async (file: File) => {
    if (!expEditing) return;
    setExpUploading(true);
    setError('');
    try {
      if (expForm.attachment_path) await deleteFromR2(expForm.attachment_path).catch(() => {});
      const key = await uploadToR2('expenses', expEditing.id, file);
      await supabase.from('project_expenses').update({ attachment_path: key }).eq('id', expEditing.id);
      setExpForm((prev) => ({ ...prev, attachment_path: key }));
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setExpUploading(false);
    }
  };

  const removeExpenseAttachment = async () => {
    if (!expEditing || !expForm.attachment_path) return;
    setExpUploading(true);
    try {
      await deleteFromR2(expForm.attachment_path);
      await supabase.from('project_expenses').update({ attachment_path: '' }).eq('id', expEditing.id);
      setExpForm((prev) => ({ ...prev, attachment_path: '' }));
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Removal failed.');
    } finally {
      setExpUploading(false);
    }
  };

  // --- Payment CRUD ---
  const openAddPayment = () => {
    setPayEditing(null);
    setPayJustSaved(false);
    setPayPendingFile(null);
    setError('');
    setPayForm({ payment_date: todayStr(), amount: '', payment_method: 'cash', reference_no: '', notes: '', attachment_path: '' });
    setPayModalOpen(true);
  };

  const openEditPayment = (p: ProjectPayment) => {
    setPayEditing(p);
    setPayJustSaved(false);
    setPayPendingFile(null);
    setError('');
    setPayForm({ payment_date: p.payment_date, amount: String(p.amount), payment_method: p.payment_method, reference_no: p.reference_no, notes: p.notes, attachment_path: p.attachment_path || '' });
    setPayModalOpen(true);
  };

  const [payJustSaved, setPayJustSaved] = useState(false);

  const savePayment = async () => {
    if (!payForm.amount) return;
    setPaySaving(true);
    setError('');
    const payload = {
      project_id: project.id,
      payment_date: payForm.payment_date,
      amount: Number(payForm.amount) || 0,
      payment_method: payForm.payment_method,
      reference_no: payForm.reference_no,
      notes: payForm.notes,
      attachment_path: payForm.attachment_path,
    };
    if (payEditing) {
      const { error: uerr } = await supabase.from('project_payments').update(payload).eq('id', payEditing.id);
      if (uerr) { setError(`Update failed: ${uerr.message}`); setPaySaving(false); return; }
      setPaySaving(false);
      setPayModalOpen(false);
    } else {
      const { data, error: ierr } = await supabase.from('project_payments').insert(payload).select();
      if (ierr) { setError(`Add failed: ${ierr.message}`); setPaySaving(false); return; }
      const created = data?.[0] as ProjectPayment | undefined;
      if (created) {
        setPayEditing(created);
        setPayJustSaved(true);
        if (payPendingFile) {
          setPayUploading(true);
          try {
            const key = await uploadToR2('payments', created.id, payPendingFile);
            await supabase.from('project_payments').update({ attachment_path: key }).eq('id', created.id);
            setPayForm((prev) => ({ ...prev, attachment_path: key }));
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Attachment upload failed.');
          } finally {
            setPayUploading(false);
            setPayPendingFile(null);
          }
        }
      } else {
        setPayModalOpen(false);
      }
      setPaySaving(false);
    }
    load();
  };

  const removePayment = async (p: ProjectPayment) => {
    if (!confirm('Delete this payment record?')) return;
    if (p.attachment_path) await deleteFromR2(p.attachment_path).catch(() => {});
    const { error: derr } = await supabase.from('project_payments').delete().eq('id', p.id);
    if (derr) { setError(`Delete failed: ${derr.message}`); return; }
    load();
  };

  const uploadPaymentAttachment = async (file: File) => {
    if (!payEditing) return;
    setPayUploading(true);
    setError('');
    try {
      if (payForm.attachment_path) await deleteFromR2(payForm.attachment_path).catch(() => {});
      const key = await uploadToR2('payments', payEditing.id, file);
      await supabase.from('project_payments').update({ attachment_path: key }).eq('id', payEditing.id);
      setPayForm((prev) => ({ ...prev, attachment_path: key }));
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setPayUploading(false);
    }
  };

  const removePaymentAttachment = async () => {
    if (!payEditing || !payForm.attachment_path) return;
    setPayUploading(true);
    try {
      await deleteFromR2(payForm.attachment_path);
      await supabase.from('project_payments').update({ attachment_path: '' }).eq('id', payEditing.id);
      setPayForm((prev) => ({ ...prev, attachment_path: '' }));
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Removal failed.');
    } finally {
      setPayUploading(false);
    }
  };

  const showAttachment = async (path: string) => {
    try {
      const url = await getR2DownloadUrl(path);
      const isPdf = path.toLowerCase().endsWith('.pdf');
      const item: PreviewItem = { url, type: isPdf ? 'pdf' : 'image', name: path.split('/').pop() };
      openPreview([item], 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load attachment.');
    }
  };

  const uploadThumbnail = async (file: File) => {
    setThumbUploading(true);
    setError('');
    try {
      if (project.thumbnail) await deleteFromR2(project.thumbnail).catch(() => {});
      const key = await uploadToR2('projects', project.id, file);
      const { error: uerr } = await supabase.from('projects').update({ thumbnail: key }).eq('id', project.id);
      if (uerr) throw new Error(`Thumbnail save failed: ${uerr.message}`);
      const url = await getR2DownloadUrl(key);
      setThumbnailUrl(url);
      onProjectUpdate?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Thumbnail upload failed.');
    } finally {
      setThumbUploading(false);
    }
  };

  const removeThumbnail = async () => {
    if (!project.thumbnail) return;
    setThumbUploading(true);
    try {
      await deleteFromR2(project.thumbnail);
      await supabase.from('projects').update({ thumbnail: '' }).eq('id', project.id);
      setThumbnailUrl(null);
      onProjectUpdate?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Removal failed.');
    } finally {
      setThumbUploading(false);
    }
  };

  const attachmentSection = (
    path: string,
    onUpload: (f: File) => void,
    onRemove: () => void,
    uploading: boolean,
    pendingFile?: File | null,
  ) => (
    <div className="pt-3 border-t border-white/10">
      <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-2">Bill / Receipt Attachment</p>
      {path ? (
        <div className="flex items-center justify-between p-3 rounded-xl bg-white/[0.03]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-blue-500/20 flex items-center justify-center flex-shrink-0">
              <Paperclip size={16} className="text-blue-300" />
            </div>
            <span className="text-sm font-medium text-slate-200 truncate">Receipt attached</span>
          </div>
          <div className="flex items-center gap-1 flex-shrink-0">
            <button type="button" onClick={() => showAttachment(path)} className="p-2 rounded-lg text-blue-300 hover:bg-blue-500/15 transition-colors">
              <Eye size={15} />
            </button>
            <button type="button" onClick={onRemove} className="p-2 rounded-lg text-red-400 hover:bg-red-500/15 transition-colors">
              <X size={15} />
            </button>
          </div>
        </div>
      ) : pendingFile ? (
        <div className="flex items-center justify-between p-3 rounded-xl bg-amber-500/10 border border-amber-400/30">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-amber-500/20 flex items-center justify-center flex-shrink-0">
              <Paperclip size={16} className="text-amber-300" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-200 truncate">{pendingFile.name}</p>
              <p className="text-xs text-slate-400">Selected — will upload after saving</p>
            </div>
          </div>
          <button type="button" onClick={onRemove} className="p-2 rounded-lg text-red-400 hover:bg-red-500/15 transition-colors flex-shrink-0">
            <X size={15} />
          </button>
        </div>
      ) : (
        <label className="flex flex-col items-center justify-center gap-2 p-4 rounded-xl border-2 border-dashed border-white/10 hover:border-amber-400 hover:bg-amber-400/15 cursor-pointer transition-all">
          <Upload size={20} className="text-slate-400" />
          <span className="text-sm text-slate-400">{uploading ? 'Uploading...' : 'Click to upload bill or receipt (PDF / Image)'}</span>
          <input type="file" className="hidden" accept="image/*,.pdf" onChange={(e) => { const f = e.target.files?.[0]; if (f) onUpload(f); e.target.value = ''; }} />
        </label>
      )}
    </div>
  );

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Thumbnail banner */}
      <div className="relative h-48 sm:h-56 rounded-2xl overflow-hidden bg-white/[0.08] group">
        {thumbnailUrl ? (
          <>
            <img src={thumbnailUrl} alt={project.name} className="w-full h-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
          </>
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <Camera size={36} className="text-slate-400" />
          </div>
        )}
        {/* Upload / change overlay */}
        <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-black/30">
          <label className="cursor-pointer flex items-center gap-2 px-4 py-2.5 rounded-xl glass-soft text-slate-200 text-sm font-medium hover:bg-white/15 transition-colors">
            <Camera size={16} /> {thumbnailUrl ? 'Change Thumbnail' : 'Upload Thumbnail'}
            <input type="file" className="hidden" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadThumbnail(f); e.target.value = ''; }} />
          </label>
          {thumbnailUrl && (
            <button onClick={removeThumbnail} className="ml-2 p-2.5 rounded-xl bg-red-500/90 text-white hover:bg-red-500 shadow-lg transition-colors" title="Remove thumbnail">
              <Trash2 size={16} />
            </button>
          )}
        </div>
        {thumbUploading && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/40 text-white text-sm font-medium">
            <div className="w-6 h-6 border-2 border-white border-t-transparent rounded-full animate-spin mr-2" /> Uploading...
          </div>
        )}
        {/* Back button overlaid on thumbnail */}
        <button onClick={onBack} className="absolute top-3 left-3 flex items-center gap-2 text-sm text-white bg-black/40 hover:bg-black/60 px-3 py-1.5 rounded-lg backdrop-blur-sm transition-colors z-10">
          <ArrowLeft size={16} /> Back
        </button>
      </div>

      {/* Top-level error banner */}
      {error && !expModalOpen && !payModalOpen && (
        <div className="flex items-center gap-2 p-3 rounded-xl bg-red-500/10 text-red-400 text-sm">
          <AlertCircle size={16} className="flex-shrink-0" /> {error}
        </div>
      )}

      {/* Project info header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-100">{project.name}</h1>
            <span className={`px-2.5 py-1 text-xs font-medium rounded-full flex items-center gap-1 ${project.status === 'active' ? 'bg-emerald-500 text-white' : 'bg-slate-700 text-white'}`}>
              {project.status === 'active' ? <Clock size={11} /> : <CheckCircle2 size={11} />}
              {project.status === 'active' ? 'Active' : 'Completed'}
            </span>
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-400">
            <span className="flex items-center gap-1.5"><MapPin size={14} className="text-slate-400" /> {project.location || 'Location not set'}</span>
            <span className="flex items-center gap-1.5"><User size={14} className="text-slate-400" /> {project.client_name || 'No client'}</span>
            <span className="flex items-center gap-1.5"><Calendar size={14} className="text-slate-400" /> {formatDate(project.start_date)} {project.end_date && `→ ${formatDate(project.end_date)}`}</span>
          </div>
        </div>
        {project.budget > 0 && (
          <div className="glass bg-white/[0.055] rounded-xl border border-white/10 px-4 py-2 shadow-sm">
            <p className="text-xs text-slate-400">Project Budget</p>
            <p className="text-lg font-bold text-slate-100">{formatCurrency(project.budget, project.currency)}</p>
          </div>
        )}
      </div>

      {/* Financial Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="glass bg-white/[0.055] rounded-2xl shadow-sm border border-white/10 p-5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-slate-400">Total Expenses</span>
            <div className="w-9 h-9 rounded-lg bg-red-500/10 flex items-center justify-center">
              <TrendingDown size={18} className="text-red-400" />
            </div>
          </div>
          <p className="text-2xl font-bold text-red-400">{formatCurrency(totalExpenses, project.currency)}</p>
          <p className="text-xs text-slate-400 mt-1">{expenses.length} expense {expenses.length === 1 ? 'record' : 'records'}</p>
        </div>
        <div className="glass bg-white/[0.055] rounded-2xl shadow-sm border border-white/10 p-5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-slate-400">Payments Received</span>
            <div className="w-9 h-9 rounded-lg bg-emerald-500/10 flex items-center justify-center">
              <TrendingUp size={18} className="text-emerald-400" />
            </div>
          </div>
          <p className="text-2xl font-bold text-emerald-300">{formatCurrency(totalPayments, project.currency)}</p>
          <p className="text-xs text-slate-400 mt-1">{payments.length} payment {payments.length === 1 ? 'record' : 'records'}</p>
        </div>
        <div className={`rounded-2xl shadow-sm border p-5 ${netBalance >= 0 ? 'bg-emerald-500/10 border-emerald-500/20' : 'bg-red-500/10 border-red-500/20'}`}>
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-slate-400">Net Balance</span>
            <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${netBalance >= 0 ? 'bg-emerald-500/20' : 'bg-red-500/20'}`}>
              <Scale size={18} className={netBalance >= 0 ? 'text-emerald-300' : 'text-red-400'} />
            </div>
          </div>
          <p className={`text-2xl font-bold ${netBalance >= 0 ? 'text-emerald-300' : 'text-red-300'}`}>
            {formatCurrency(Math.abs(netBalance), project.currency)}
          </p>
          <p className="text-xs text-slate-400 mt-1">{netBalance >= 0 ? 'Surplus (Payments > Expenses)' : 'Deficit (Expenses > Payments)'}</p>
        </div>
      </div>

      {/* Tab switcher */}
      <div className="flex gap-1 bg-white/[0.06] rounded-xl p-1 w-full sm:w-fit">
        <button onClick={() => setTab('summary')} className={`flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${tab === 'summary' ? 'bg-white/[0.055] text-slate-100 shadow-sm' : 'text-slate-400 hover:text-slate-100'}`}>
          <Scale size={15} /> Summary
        </button>
        <button onClick={() => setTab('expenses')} className={`flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${tab === 'expenses' ? 'bg-white/[0.055] text-slate-100 shadow-sm' : 'text-slate-400 hover:text-slate-100'}`}>
          <Wallet size={15} /> Expenses ({expenses.length})
        </button>
        <button onClick={() => setTab('payments')} className={`flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${tab === 'payments' ? 'bg-white/[0.055] text-slate-100 shadow-sm' : 'text-slate-400 hover:text-slate-100'}`}>
          <Receipt size={15} /> Payments ({payments.length})
        </button>
        <button onClick={() => setTab('documents')} className={`flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${tab === 'documents' ? 'bg-white/[0.055] text-slate-100 shadow-sm' : 'text-slate-400 hover:text-slate-100'}`}>
          <FolderOpen size={15} /> Documents
        </button>
        <button onClick={() => setTab('voice')} className={`flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${tab === 'voice' ? 'bg-white/[0.055] text-slate-100 shadow-sm' : 'text-slate-400 hover:text-slate-100'}`}>
          <AudioLines size={15} /> Voice Proofs
        </button>
      </div>

      {loading ? (
        <div className="flex justify-center py-20"><div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" /></div>
      ) : tab === 'summary' ? (
        <div className="space-y-4">
          {/* Expenses by category */}
          <div className="glass bg-white/[0.055] rounded-2xl shadow-sm border border-white/10 p-5">
            <h3 className="font-semibold text-slate-200 mb-3 text-sm">Expenses by Category</h3>
            {expenses.length === 0 ? (
              <p className="text-sm text-slate-400">No expenses recorded yet.</p>
            ) : (
              <div className="space-y-2.5">
                {Object.entries(expenseCategoryLabels).map(([key, label]) => {
                  const catTotal = expenses.filter((e) => e.category === key).reduce((s, e) => s + Number(e.amount), 0);
                  const pct = totalExpenses > 0 ? (catTotal / totalExpenses) * 100 : 0;
                  return (
                    <div key={key}>
                      <div className="flex items-center justify-between text-sm mb-1">
                        <span className="text-slate-400">{label}</span>
                        <span className="font-medium text-slate-200">{formatCurrency(catTotal, project.currency)}</span>
                      </div>
                      <div className="h-2 rounded-full bg-white/[0.06] overflow-hidden">
                        <div className="h-full rounded-full bg-amber-400 transition-all" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Recent transactions */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="glass bg-white/[0.055] rounded-2xl shadow-sm border border-white/10 p-5">
              <h3 className="font-semibold text-slate-200 mb-3 text-sm">Recent Expenses</h3>
              {expenses.length === 0 ? (
                <p className="text-sm text-slate-400">No expenses yet.</p>
              ) : (
                <div className="space-y-2">
                  {expenses.slice(0, 5).map((e) => (
                    <div key={e.id} className="flex items-center justify-between py-2 border-b border-white/5 last:border-0">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-200 truncate">{expenseCategoryLabels[e.category]}</p>
                        <p className="text-xs text-slate-400">{formatDate(e.expense_date)}{e.notes ? ` · ${e.notes}` : ''}</p>
                      </div>
                      <span className="text-sm font-semibold text-red-400 flex-shrink-0 ml-2">{formatCurrency(e.amount, e.currency)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="glass bg-white/[0.055] rounded-2xl shadow-sm border border-white/10 p-5">
              <h3 className="font-semibold text-slate-200 mb-3 text-sm">Recent Payments</h3>
              {payments.length === 0 ? (
                <p className="text-sm text-slate-400">No payments yet.</p>
              ) : (
                <div className="space-y-2">
                  {payments.slice(0, 5).map((p) => (
                    <div key={p.id} className="flex items-center justify-between py-2 border-b border-white/5 last:border-0">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-200 truncate">{methodLabels[p.payment_method]}</p>
                        <p className="text-xs text-slate-400">{formatDate(p.payment_date)}{p.reference_no ? ` · Ref: ${p.reference_no}` : ''}</p>
                      </div>
                      <span className="text-sm font-semibold text-emerald-300 flex-shrink-0 ml-2">{formatCurrency(p.amount, p.currency)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : tab === 'documents' ? (
        <ProjectDocuments project={project} />
      ) : tab === 'voice' ? (
        <VoiceProofLog project={project} />
      ) : tab === 'expenses' ? (
        <div className="space-y-4">
          <div className="flex justify-end">
            <Button size="sm" icon={<Plus size={14} />} onClick={openAddExpense}>Add Project Expense</Button>
          </div>
          {expenses.length === 0 ? (
            <EmptyState icon={Wallet} title="No project expenses" message="Record expenses specific to this project — materials, fuel, site costs, and more." />
          ) : (
            <div className="glass bg-white/[0.055] rounded-2xl shadow-sm border border-white/10 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px]">
                  <thead>
                    <tr className="bg-white/[0.03] border-b border-white/10">
                      <th className="text-left text-xs font-semibold text-slate-400 px-4 py-3">Date</th>
                      <th className="text-left text-xs font-semibold text-slate-400 px-4 py-3">Category</th>
                      <th className="text-left text-xs font-semibold text-slate-400 px-4 py-3">Notes</th>
                      <th className="text-right text-xs font-semibold text-slate-400 px-4 py-3">Amount</th>
                      <th className="text-right text-xs font-semibold text-slate-400 px-4 py-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {expenses.map((e) => (
                      <tr key={e.id} className="hover:bg-white/[0.06] transition-colors">
                        <td className="px-4 py-3 text-sm text-slate-400">{formatDate(e.expense_date)}</td>
                        <td className="px-4 py-3"><span className={`px-2.5 py-1 text-xs font-medium rounded-full ${expenseCategoryColors[e.category]}`}>{expenseCategoryLabels[e.category]}</span></td>
                        <td className="px-4 py-3 text-sm text-slate-400 max-w-xs">
                          {(e.notes || itemsOf(e).length === 0) && <div className="truncate">{e.notes || '—'}</div>}
                          {itemsOf(e).map((l, i) => (
                            <div key={i} className="text-xs text-slate-400 mt-0.5">{lineSummary(l)}</div>
                          ))}
                        </td>
                        <td className="px-4 py-3 text-right text-sm font-bold text-red-400">{formatCurrency(e.amount, e.currency)}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1">
                            {e.attachment_path && (
                              <>
                                <button onClick={() => showAttachment(e.attachment_path)} className="p-2 rounded-lg text-blue-300 hover:bg-blue-500/15 transition-colors" title="View attachment">
                                  <Eye size={15} />
                                </button>
                                <FileActionButtons path={e.attachment_path} title="Expense receipt" onError={setError} />
                              </>
                            )}
                            <button onClick={() => openEditExpense(e)} className="p-2 rounded-lg text-slate-400 hover:bg-white/10 transition-colors">
                              <Pencil size={15} />
                            </button>
                            <button onClick={() => removeExpense(e)} className="p-2 rounded-lg text-red-400 hover:bg-red-500/15 transition-colors">
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-white/[0.03] border-t border-white/10">
                      <td colSpan={3} className="px-4 py-3 text-sm font-semibold text-slate-400 text-right">Total Expenses</td>
                      <td className="px-4 py-3 text-right text-sm font-bold text-red-400">{formatCurrency(totalExpenses, project.currency)}</td>
                      <td></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
 <div className="flex flex-wrap justify-end gap-2">
  <Button
    size="sm"
    variant="secondary"
    icon={<ReceiptText size={14} />}
    disabled={payments.length === 0}
    onClick={() => setVoucherPayment(payments[0])}
  >
    Receipt Voucher
  </Button>
  <Button size="sm" icon={<Plus size={14} />} onClick={openAddPayment}>
    Add Payment Received
  </Button>
</div>
          {payments.length === 0 ? (
            <EmptyState icon={Receipt} title="No payments received" message="Record incoming client payments for this project to track cash flow." />
          ) : (
            <div className="glass bg-white/[0.055] rounded-2xl shadow-sm border border-white/10 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px]">
                  <thead>
                    <tr className="bg-white/[0.03] border-b border-white/10">
                      <th className="text-left text-xs font-semibold text-slate-400 px-4 py-3">Date</th>
                      <th className="text-left text-xs font-semibold text-slate-400 px-4 py-3">Method</th>
                      <th className="text-left text-xs font-semibold text-slate-400 px-4 py-3">Reference</th>
                      <th className="text-left text-xs font-semibold text-slate-400 px-4 py-3">Notes</th>
                      <th className="text-right text-xs font-semibold text-slate-400 px-4 py-3">Amount</th>
                      <th className="text-right text-xs font-semibold text-slate-400 px-4 py-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {payments.map((p) => (
                      <tr key={p.id} className="hover:bg-white/[0.06] transition-colors">
                        <td className="px-4 py-3 text-sm text-slate-400">{formatDate(p.payment_date)}</td>
                        <td className="px-4 py-3"><span className="px-2 py-1 text-xs font-medium rounded-full bg-white/[0.06] text-slate-400">{methodLabels[p.payment_method]}</span></td>
                        <td className="px-4 py-3 text-sm text-slate-400 font-mono">{p.reference_no || '—'}</td>
                        <td className="px-4 py-3 text-sm text-slate-400 max-w-xs truncate">{p.notes || '—'}</td>
                        <td className="px-4 py-3 text-right text-sm font-bold text-emerald-300">{formatCurrency(p.amount, p.currency)}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1">
                            {p.attachment_path && (
                              <>
                                <button onClick={() => showAttachment(p.attachment_path)} className="p-2 rounded-lg text-blue-300 hover:bg-blue-500/15 transition-colors" title="View attachment">
                                  <Eye size={15} />
                                </button>
                                <FileActionButtons path={p.attachment_path} title="Payment voucher" onError={setError} />
                              </>
                            )}
                            <button onClick={() => openEditPayment(p)} className="p-2 rounded-lg text-slate-400 hover:bg-white/10 transition-colors">
                              <Pencil size={15} />
                            </button>
                            <button onClick={() => removePayment(p)} className="p-2 rounded-lg text-red-400 hover:bg-red-500/15 transition-colors">
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-white/[0.03] border-t border-white/10">
                      <td colSpan={4} className="px-4 py-3 text-sm font-semibold text-slate-400 text-right">Total Received</td>
                      <td className="px-4 py-3 text-right text-sm font-bold text-emerald-300">{formatCurrency(totalPayments, project.currency)}</td>
                      <td></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Expense Modal */}
      <Modal open={expModalOpen} onClose={() => setExpModalOpen(false)} title={expEditing ? 'Edit Project Expense' : 'Add Project Expense'}
        footer={
          <>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setExpModalOpen(false)}>{expJustSaved ? 'Done' : 'Cancel'}</Button>
              <Button onClick={saveExpense} loading={expSaving || expUploading}>{expEditing ? 'Update' : 'Add Expense'}</Button>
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
          {expJustSaved && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-emerald-500/10 text-emerald-300 text-sm">
              <CheckCircle2 size={16} /> Expense saved. You can now attach a bill or receipt below.
            </div>
          )}
          <ExpenseFormFields
            form={expForm}
            onChange={setExpForm}
            recentSizes={recentSizes}
            knownItems={knownItems}
            idPrefix="project-expense"
          />
          {attachmentSection(
            expForm.attachment_path,
            (f) => { if (expEditing && f) uploadExpenseAttachment(f); else if (f) setExpPendingFile(f); },
            expEditing ? removeExpenseAttachment : () => setExpPendingFile(null),
            expUploading,
            expPendingFile,
          )}
        </div>
      </Modal>

      {/* Payment Modal */}
      <Modal open={payModalOpen} onClose={() => setPayModalOpen(false)} title={payEditing ? 'Edit Payment Received' : 'Add Payment Received'}
        footer={
          <>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setPayModalOpen(false)}>{payJustSaved ? 'Done' : 'Cancel'}</Button>
              <Button onClick={savePayment} loading={paySaving || payUploading}>{payEditing ? 'Update' : 'Add Payment'}</Button>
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
          {payJustSaved && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-emerald-500/10 text-emerald-300 text-sm">
              <CheckCircle2 size={16} /> Payment saved. You can now attach a voucher or receipt below.
            </div>
          )}
          <Field label="Date"><DateField value={payForm.payment_date} onChange={(v) => setPayForm({ ...payForm, payment_date: v })} /></Field>
          <Field label="Amount (AED)"><Input type="number" value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} placeholder="0" /></Field>
          <Field label="Payment Method">
            <Select value={payForm.payment_method} onChange={(e) => setPayForm({ ...payForm, payment_method: e.target.value })}>
              <option value="cash">Cash</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="cheque">Cheque</option>
              <option value="online">Online</option>
              <option value="other">Other</option>
            </Select>
          </Field>
          <Field label="Cheque / Transaction No."><Input value={payForm.reference_no} onChange={(e) => setPayForm({ ...payForm, reference_no: e.target.value })} placeholder="Optional reference" /></Field>
          <Field label="Notes"><Textarea rows={2} value={payForm.notes} onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })} placeholder="Payment details..." /></Field>
          {attachmentSection(
            payForm.attachment_path,
        
            (f) => { if (payEditing && f) uploadPaymentAttachment(f); else if (f) setPayPendingFile(f); },
            payEditing ? removePaymentAttachment : () => setPayPendingFile(null),
            payUploading,
            payPendingFile,
          )}
        </div>
      </Modal>
<PaymentReceiptVoucherModal
        open={Boolean(voucherPayment)}
        onClose={() => setVoucherPayment(null)}
        project={project}
        payment={voucherPayment}
        payments={payments}
        expenses={expenses}
      />
      <MediaPreview items={previewItems} index={previewIndex} setIndex={setPreviewIndex} open={previewOpen} onClose={closePreview} />
    </div>
  );
}
