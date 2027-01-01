import { useEffect, useState, useCallback } from 'react';
import { Receipt, Plus, Search, FileDown, Pencil, Trash2, Filter, Upload, Paperclip, Eye, X, AlertCircle } from 'lucide-react';
import { supabase, type Payment, type Project } from '@/lib/supabase';
import { formatCurrency, formatDate, monthOptions } from '@/lib/format';
import PrivacyToggle, { HIDDEN_AMOUNT } from '@/components/ui/PrivacyToggle';
import { useAmountPrivacy } from '@/lib/useAmountPrivacy';
import type { ReceivedVoucherData } from '@/lib/pdf';
import { uploadToR2, getR2DownloadUrl, deleteFromR2 } from '@/lib/r2';
import Modal from '@/components/ui/Modal';
import ModalPreviewOverlay from '@/components/ui/ModalPreviewOverlay';
import Button from '@/components/ui/Button';
import { Field, Input, Select, Textarea } from '@/components/ui/FormField';
import EmptyState from '@/components/ui/EmptyState';
import DateField from '@/components/ui/DateField';
import FileActionButtons from '@/components/ui/FileActionButtons';
import DocumentNumberField from '@/components/ui/DocumentNumberField';
import { reserveDocumentNumber } from '@/lib/documentNumbers';
import { useI18n } from '@/i18n';

const methodLabels: Record<string, string> = {
  cash: 'Cash', bank_transfer: 'Bank Transfer', cheque: 'Cheque', online: 'Online', other: 'Other',
};

export default function Payments() {
  const { t } = useI18n();
  const [payments, setPayments] = useState<(Payment & { projects?: Pick<Project, 'name'> | null })[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const { visible: showAmounts, toggle: toggleAmounts } = useAmountPrivacy();
  const [projectFilter, setProjectFilter] = useState('');
  const [monthFilter, setMonthFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Payment | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingAtt, setUploadingAtt] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewVoucher, setPreviewVoucher] = useState<Payment | null>(null);

  const [form, setForm] = useState({
    voucher_no: '', payment_date: new Date().toISOString().slice(0, 10), client_name: '',
    project_id: '', amount: '', amount_in_words: '', reference_no: '', currency: 'AED', payment_method: 'cash', notes: '', attachment_path: '',
  });
  const [error, setError] = useState('');

  const loadProjects = useCallback(async () => {
    const { data } = await supabase.from('projects').select('*').order('name');
    setProjects(data || []);
  }, []);

  const loadPayments = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase.from('payments')
      .select('*, projects(name)')
      .order('payment_date', { ascending: false });
    setPayments(data || []);
    setLoading(false);
  }, []);

  useEffect(() => { loadProjects(); loadPayments(); }, [loadProjects, loadPayments]);

  const openAdd = () => {
    setEditing(null);
    setForm({ voucher_no: '', payment_date: new Date().toISOString().slice(0, 10), client_name: '', project_id: '', amount: '', amount_in_words: '', reference_no: '', currency: 'AED', payment_method: 'cash', notes: '', attachment_path: '' });
    setModalOpen(true);
  };

  const openEdit = (p: Payment) => {
    setEditing(p);
    setForm({
      voucher_no: p.voucher_no, payment_date: p.payment_date, client_name: p.client_name,
      project_id: p.project_id || '', amount: String(p.amount), amount_in_words: p.amount_in_words || '', reference_no: p.reference_no || '', currency: p.currency,
      payment_method: p.payment_method, notes: p.notes, attachment_path: p.attachment_path || '',
    });
    setModalOpen(true);
  };

  const uploadAttachment = async (file: File) => {
    if (!editing) return;
    setUploadingAtt(true);
    try {
      if (form.attachment_path) {
        await deleteFromR2(form.attachment_path).catch(() => {});
      }
      const filePath = await uploadToR2('payments', editing.id, file);
      await supabase.from('payments').update({ attachment_path: filePath }).eq('id', editing.id);
      setForm({ ...form, attachment_path: filePath });
      loadPayments();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploadingAtt(false);
    }
  };

  const removeAttachment = async () => {
    if (!editing || !form.attachment_path) return;
    setUploadingAtt(true);
    try {
      await deleteFromR2(form.attachment_path);
      await supabase.from('payments').update({ attachment_path: '' }).eq('id', editing.id);
      setForm({ ...form, attachment_path: '' });
      loadPayments();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Removal failed.');
    } finally {
      setUploadingAtt(false);
    }
  };

  const save = async () => {
    if (!form.amount) return;
    setSaving(true);
    let voucherNo = form.voucher_no.trim();
    if (!voucherNo) {
      voucherNo = (await reserveDocumentNumber('RV', form.payment_date, true)) ?? '';
      if (!voucherNo) {
        setSaving(false);
        setError('Could not generate a voucher number. Please try again.');
        return;
      }
      setForm((current) => ({ ...current, voucher_no: voucherNo }));
    }
    const payload = {
      voucher_no: voucherNo, payment_date: form.payment_date,
      client_name: form.client_name.trim(), project_id: form.project_id || null,
      amount: Number(form.amount) || 0, amount_in_words: form.amount_in_words.trim(), reference_no: form.reference_no.trim(), currency: form.currency,
      payment_method: form.payment_method, notes: form.notes, attachment_path: form.attachment_path,
    };
    if (editing) {
      await supabase.from('payments').update(payload).eq('id', editing.id);
    } else {
      const { data } = await supabase.from('payments').insert(payload).select();
      if (data && data[0]) setEditing(data[0]);
    }
    setSaving(false);
    setModalOpen(false);
    loadPayments();
  };

  const remove = async (id: string, attachmentPath?: string) => {
    if (!confirm('Delete this payment record?')) return;
    if (attachmentPath) await deleteFromR2(attachmentPath).catch(() => {});
    await supabase.from('payments').delete().eq('id', id);
    loadPayments();
  };

  const showAttachment = async (path: string) => {
    try {
      const url = await getR2DownloadUrl(path);
      if (path.toLowerCase().endsWith('.pdf')) {
        window.open(url, '_blank');
      } else {
        setPreviewUrl(url);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load attachment.');
    }
  };

  const voucherData = (p: Payment): ReceivedVoucherData => ({
    voucherNo: p.voucher_no,
    date: formatDate(p.payment_date),
    receivedFrom: p.client_name || '—',
    amount: formatCurrency(p.amount, p.currency),
    amountInWords: p.amount_in_words || '—',
    paymentMode: methodLabels[p.payment_method] || p.payment_method,
    referenceNo: p.reference_no || '—',
    particulars: p.notes || '—',
  });

  const printVoucher = async (p: Payment) => {
    const { generateReceivedVoucherPDF } = await import('@/lib/pdf');
    const letterheadDataUrl = await fetch('/Letterhead.jpg').then((response) => response.blob()).then((blob) => new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    }));
    generateReceivedVoucherPDF(voucherData(p), letterheadDataUrl, `received-voucher-${p.voucher_no}.pdf`);
  };

  const filtered = payments.filter((p) => {
    const matchSearch = !search || p.client_name.toLowerCase().includes(search.toLowerCase()) || p.voucher_no.toLowerCase().includes(search.toLowerCase());
    const matchProject = !projectFilter || p.project_id === projectFilter;
    const matchMonth = !monthFilter || p.payment_date.startsWith(monthFilter);
    return matchSearch && matchProject && matchMonth;
  });

  const totalReceived = filtered.reduce((s, p) => s + Number(p.amount), 0);

  return (
    <div className="space-y-6 pb-16 md:pb-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white gradient-title">Received Vouchers</h1>
          <p className="text-slate-400 text-sm mt-1">Create and track incoming payment vouchers</p>
        </div>
        <div className="hidden sm:block">
          <Button icon={<Plus size={16} />} onClick={openAdd}>New Received Voucher</Button>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search size={16} className="absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input placeholder="Search by client or voucher no..." value={search} onChange={(e) => setSearch(e.target.value)} className="h-11 md:h-auto rounded-full ps-9" />
        </div>
        <Select value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)} className="hidden sm:block sm:w-48">
          <option value="">All Projects</option>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
        <Select value={monthFilter} onChange={(e) => setMonthFilter(e.target.value)} className="hidden sm:block sm:w-44">
          <option value="">All Months</option>
          {monthOptions(12).map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
        </Select>
      </div>

      {/* Mobile month pills (Stitch design) */}
      <div className="sm:hidden flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
        <button
          onClick={() => setMonthFilter('')}
          className={`flex-shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border transition-all duration-200 ${
            monthFilter === ''
              ? 'bg-amber-500 text-white border-amber-400 shadow-md shadow-amber-500/30'
              : 'bg-white/[0.04] text-slate-400 border-white/10 active:bg-white/10'
          }`}
        >
          All Months
        </button>
        {monthOptions(12).map((m) => (
          <button
            key={m.value}
            onClick={() => setMonthFilter(m.value)}
            className={`flex-shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border transition-all duration-200 ${
              monthFilter === m.value
                ? 'bg-amber-500 text-white border-amber-400 shadow-md shadow-amber-500/30'
                : 'bg-white/[0.04] text-slate-400 border-white/10 active:bg-white/10'
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      <div className="glass bg-emerald-500/10 rounded-2xl p-4 flex items-center justify-between">
        <div className="min-w-0">
          <p className="text-sm text-emerald-300 font-medium">Total Received ({filtered.length} records)</p>
          <p className="text-xl sm:text-2xl font-bold text-emerald-200 mt-0.5 truncate">{showAmounts ? formatCurrency(totalReceived) : HIDDEN_AMOUNT}</p>
        </div>
        <div className="flex items-center gap-3 flex-shrink-0">
          <PrivacyToggle visible={showAmounts} onToggle={toggleAmounts} />
          <Filter size={20} className="text-emerald-300" />
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-20"><div className="w-8 h-8 border-2 border-amber-400 border-t-transparent rounded-full animate-spin" /></div>
      ) : filtered.length === 0 ? (
        <EmptyState icon={Receipt} title="No payments found" message="Record incoming client payments to track your cash flow." />
      ) : (
        <div className="glass bg-white/[0.055] rounded-2xl overflow-hidden">
          {/* Mobile: stacked record cards (Stitch design) */}
          <div className="md:hidden divide-y divide-white/[0.08]">
            {filtered.map((p) => (
              <div key={p.id} className="p-4 flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/15 flex items-center justify-center flex-shrink-0">
                  <Receipt size={18} className="text-emerald-300" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-slate-100 truncate">{p.client_name || '—'}</p>
                  <p className="text-xs text-slate-400 truncate">
                    <span className="font-mono text-amber-200/90">{p.voucher_no}</span> · {formatDate(p.payment_date)}
                  </p>
                  <span className="inline-block mt-1 px-2 py-0.5 text-[10px] font-medium rounded-full bg-white/[0.06] text-slate-300">{methodLabels[p.payment_method]}</span>
                </div>
                <div className="flex flex-col items-end gap-1 flex-shrink-0">
                  <p className="text-sm font-bold text-emerald-300">{showAmounts ? formatCurrency(p.amount, p.currency) : HIDDEN_AMOUNT}</p>
                  <div className="flex items-center gap-0.5">
                    <button onClick={() => setPreviewVoucher(p)} className="p-1.5 rounded-lg text-blue-300 active:bg-blue-500/20 transition-colors" title="Preview voucher">
                      <Eye size={15} />
                    </button>
                    <button onClick={() => printVoucher(p)} className="p-1.5 rounded-lg text-amber-300 active:bg-amber-500/20 transition-colors" title="Download received voucher">
                      <FileDown size={15} />
                    </button>
                    <button onClick={() => openEdit(p)} className="p-1.5 rounded-lg text-slate-400 active:bg-white/10 transition-colors">
                      <Pencil size={15} />
                    </button>
                    <button onClick={() => remove(p.id, p.attachment_path || undefined)} className="p-1.5 rounded-lg text-red-400 active:bg-red-500/20 transition-colors">
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="bg-white/[0.03] border-b border-white/10">
                  <th className="text-start text-xs font-semibold text-slate-400 px-4 py-3">Voucher No.</th>
                  <th className="text-start text-xs font-semibold text-slate-400 px-4 py-3">Date</th>
                  <th className="text-start text-xs font-semibold text-slate-400 px-4 py-3">Client</th>
                  <th className="text-start text-xs font-semibold text-slate-400 px-4 py-3">Project</th>
                  <th className="text-center text-xs font-semibold text-slate-400 px-4 py-3">Method</th>
                  <th className="text-end text-xs font-semibold text-slate-400 px-4 py-3">Amount</th>
                  <th className="text-end text-xs font-semibold text-slate-400 px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-white/[0.06] transition-colors">
                    <td className="px-4 py-3"><span className="text-sm font-mono font-medium text-amber-200">{p.voucher_no}</span></td>
                    <td className="px-4 py-3 text-sm text-slate-400">{formatDate(p.payment_date)}</td>
                    <td className="px-4 py-3 text-sm font-medium text-slate-100">{p.client_name || '—'}</td>
                    <td className="px-4 py-3 text-sm text-slate-400">{p.projects?.name || '—'}</td>
                    <td className="px-4 py-3 text-center"><span className="px-2 py-1 text-xs font-medium rounded-full bg-white/[0.06] text-slate-300">{methodLabels[p.payment_method]}</span></td>
                    <td className="px-4 py-3 text-end text-sm font-bold text-emerald-300">{showAmounts ? formatCurrency(p.amount, p.currency) : HIDDEN_AMOUNT}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        {p.attachment_path && (
                          <button onClick={() => showAttachment(p.attachment_path)} className="p-2 rounded-lg text-blue-300 hover:bg-blue-500/15 transition-colors" title="View attachment">
                            <Paperclip size={15} />
                          </button>
                        )}
                        {p.attachment_path && <FileActionButtons path={p.attachment_path} title="Payment voucher" onError={setError} />}
                        <button onClick={() => setPreviewVoucher(p)} className="p-2 rounded-lg text-blue-300 hover:bg-blue-500/15 transition-colors" title="Preview voucher">
                          <Eye size={15} />
                        </button>
                        <button onClick={() => printVoucher(p)} className="p-2 rounded-lg text-amber-300 hover:bg-amber-500/15 transition-colors" title="Download received voucher">
                          <FileDown size={15} />
                        </button>
                        <button onClick={() => openEdit(p)} className="p-2 rounded-lg text-slate-400 hover:bg-white/10 transition-colors">
                          <Pencil size={15} />
                        </button>
                        <button onClick={() => remove(p.id, p.attachment_path || undefined)} className="p-2 rounded-lg text-red-400 hover:bg-red-500/15 transition-colors">
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Payment' : 'Record Payment'}
        footer={
          <>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
              <Button onClick={save} loading={saving}>{editing ? 'Update' : 'Record Payment'}</Button>
            </div>
          </>
        }
      >
        <div className="space-y-4">
          {error && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-red-500/10 border border-red-500/25 text-red-300 text-sm">
              <AlertCircle size={16} />
              {error}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <DocumentNumberField
              label={t('num.receiptVoucher')}
              prefix="RV"
              date={form.payment_date}
              value={form.voucher_no}
              autoText={t('num.auto')}
            />
            <Field label="Date"><DateField value={form.payment_date} onChange={(v) => setForm({ ...form, payment_date: v })} /></Field>
          </div>
          <Field label="Received From"><Input value={form.client_name} onChange={(e) => setForm({ ...form, client_name: e.target.value })} placeholder="Person or organization" /></Field>
          <Field label="Particulars / Description / Account Head"><Textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Reason or account head" /></Field>
          <Field label="Project">
            <Select value={form.project_id} onChange={(e) => setForm({ ...form, project_id: e.target.value })}>
              <option value="">No project</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Amount in Numbers"><Input type="number" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="0.00" /></Field>
            <Field label="Currency">
              <Select value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
                <option value="AED">AED</option>
              </Select>
            </Field>
          </div>
          <Field label="Amount in Words"><Input value={form.amount_in_words} onChange={(e) => setForm({ ...form, amount_in_words: e.target.value })} placeholder="Amount written in words" /></Field>
          <Field label="Payment Mode">
            <Select value={form.payment_method} onChange={(e) => setForm({ ...form, payment_method: e.target.value })}>
              <option value="cash">Cash</option>
              <option value="cheque">Cheque</option>
              <option value="bank_transfer">Bank Transfer</option>
            </Select>
          </Field>
          <Field label="Cheque / Transaction No."><Input value={form.reference_no} onChange={(e) => setForm({ ...form, reference_no: e.target.value })} placeholder="Optional reference number" /></Field>

          {/* Attachment Section */}
          {editing && (
            <div className="pt-3 border-t border-white/10">
              <p className="text-xs font-semibold text-slate-300 uppercase tracking-wide mb-2">Receipt / Voucher Attachment</p>
              {form.attachment_path ? (
                <div className="flex items-center justify-between p-3 rounded-xl bg-white/[0.03] border border-white/10">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-blue-500/20 flex items-center justify-center flex-shrink-0">
                      <Paperclip size={16} className="text-blue-300" />
                    </div>
                    <span className="text-sm font-medium text-slate-200 truncate">Receipt attached</span>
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
              ) : (
                <label className="flex flex-col items-center justify-center gap-2 p-4 rounded-xl border-2 border-dashed border-white/15 hover:border-amber-400/70 hover:bg-amber-400/10 cursor-pointer transition-all">
                  <Upload size={20} className="text-slate-400" />
                  <span className="text-sm text-slate-400">{uploadingAtt ? 'Uploading...' : 'Upload receipt or voucher (PDF/Image)'}</span>
                  <input type="file" className="hidden" accept="image/*,.pdf" onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadAttachment(f); e.target.value = ''; }} />
                </label>
              )}
            </div>
          )}
        </div>
      </Modal>

      <Modal
        open={Boolean(previewVoucher)}
        onClose={() => setPreviewVoucher(null)}
        title="Received Voucher Preview"
        size="lg"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setPreviewVoucher(null)}>Close</Button>
            {previewVoucher && <Button icon={<FileDown size={16} />} onClick={() => printVoucher(previewVoucher)}>Print / Download PDF</Button>}
          </div>
        }
      >
        {previewVoucher && (
          <div className="space-y-4">
            <div className="relative aspect-[210/297] overflow-hidden rounded-xl border border-white/10 print-surface bg-cover bg-top shadow-2xl" style={{ backgroundImage: "url('/Letterhead.jpg')" }}>
              <div className="absolute inset-x-[9%] top-[27%] text-[clamp(6px,1.25vw,12px)] font-semibold text-slate-900">
                <div className="text-center text-[clamp(11px,2vw,20px)] font-bold text-blue-800">RECEIVED VOUCHER</div>
                <div className="mt-[7%] grid grid-cols-[1fr_25%] gap-[8%]"><div>Received From <span className="font-normal">{previewVoucher.client_name || '—'}</span></div><div>Receipt no: <span className="font-normal">{previewVoucher.voucher_no}</span><br />Date: <span className="font-normal">{formatDate(previewVoucher.payment_date)}</span></div></div>
                <div className="mt-[8%] grid grid-cols-[1fr_1fr_25%] gap-[6%] border-b border-slate-900 pb-3"><div>Description<br /><span className="font-normal">{previewVoucher.notes || '—'}</span></div><div>Received<br /><span className="font-normal">{methodLabels[previewVoucher.payment_method]}</span></div><div>Amount<br /><span className="font-normal">{formatCurrency(previewVoucher.amount, previewVoucher.currency)}</span></div></div>
                <div className="mt-[9%]">Amount In Words<br /><span className="font-normal">{previewVoucher.amount_in_words || '—'}</span></div>
                <div className="mt-[9%]">Cheque / Transaction No.: <span className="font-normal">{previewVoucher.reference_no || '—'}</span></div>
                <div className="mt-[18%] grid grid-cols-3 gap-4 text-center"><span>Prepared By<br /><span className="font-normal">________________</span></span><span>Checked By<br /><span className="font-normal">________________</span></span><span>Received By / Authorized Signature<br /><span className="font-normal">________________</span></span></div>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Image preview */}
      <ModalPreviewOverlay url={previewUrl} onClose={() => setPreviewUrl(null)} />

      {/* Mobile FAB (Stitch design) */}
      <button
        onClick={openAdd}
        aria-label="New Received Voucher"
        className="sm:hidden fixed bottom-24 end-4 z-40 w-14 h-14 rounded-full bg-gradient-to-b from-amber-400 to-amber-600 text-white shadow-xl shadow-amber-500/40 flex items-center justify-center active:scale-95 transition-transform"
      >
        <Plus size={24} />
      </button>
    </div>
  );
}
