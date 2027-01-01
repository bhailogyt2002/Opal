import { useCallback, useEffect, useState } from 'react';
import { FileText, Receipt, Plus, Upload, Eye, Pencil, Trash2, AlertCircle, type LucideIcon } from 'lucide-react';
import { supabase, type Project, type ProjectDocument, type DocumentKind, type DocumentPaymentStatus } from '@/lib/supabase';
import { formatCurrency, formatDate, todayStr } from '@/lib/format';
import { computeQuoteTotals, type QuoteKind } from '@/lib/quoteDocument';
import { listProjectDocuments, type VoucherDocumentRecord } from '@/lib/voucherDocuments';
import { uploadToR2, getR2DownloadUrl, deleteFromR2 } from '@/lib/r2';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import { Field, Input, Select } from '@/components/ui/FormField';
import DateField from '@/components/ui/DateField';
import EmptyState from '@/components/ui/EmptyState';
import MediaPreview, { usePreviewUrls } from '@/components/ui/MediaPreview';
import ProjectVaultDocuments from '@/components/projects/ProjectVaultDocuments';

const kindConfig: Record<DocumentKind, { label: string; noun: string; icon: LucideIcon; emptyMessage: string }> = {
  contract: {
    label: 'Contracts & Agreements',
    noun: 'Contract',
    icon: FileText,
    emptyMessage: 'Upload signed contracts and agreements for this project as PDFs or images.',
  },
  invoice: {
    label: 'Project Invoices',
    noun: 'Invoice',
    icon: Receipt,
    emptyMessage: 'Upload project invoices with their amount and payment status.',
  },
};

type DocumentTab = DocumentKind | 'quotation';

const TABS: { tab: DocumentTab; label: string }[] = [
  { tab: 'contract', label: kindConfig.contract.label },
  { tab: 'invoice', label: kindConfig.invoice.label },
  { tab: 'quotation', label: 'Quotations' },
];

const VAULT_KIND_FOR_TAB: Record<DocumentTab, QuoteKind> = {
  contract: 'agreement',
  invoice: 'invoice',
  quotation: 'quotation',
};

const statusStyles: Record<DocumentPaymentStatus, { label: string; className: string }> = {
  unpaid: { label: 'Unpaid', className: 'bg-red-500/10 text-red-300' },
  partial: { label: 'Partially Paid', className: 'bg-amber-500/10 text-amber-300' },
  paid: { label: 'Paid', className: 'bg-emerald-500/10 text-emerald-300' },
};

type DocumentForm = {
  title: string;
  document_date: string;
  amount: string;
  payment_status: DocumentPaymentStatus;
};

const emptyForm = (): DocumentForm => ({ title: '', document_date: todayStr(), amount: '', payment_status: 'unpaid' });

export default function ProjectDocuments({ project }: { project: Project }) {
  const [tab, setTab] = useState<DocumentTab>('contract');
  const [docs, setDocs] = useState<ProjectDocument[]>([]);
  const [vaultRecords, setVaultRecords] = useState<VoucherDocumentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ProjectDocument | null>(null);
  const [form, setForm] = useState<DocumentForm>(emptyForm);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const { previewItems, previewIndex, setPreviewIndex, previewOpen, openPreview, closePreview } = usePreviewUrls();

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error: qerr } = await supabase
      .from('project_documents')
      .select('*')
      .eq('project_id', project.id)
      .order('document_date', { ascending: false });
    const uploadError = qerr ? `Failed to load documents: ${qerr.message}` : '';
    setDocs(qerr ? [] : ((data || []) as ProjectDocument[]));

    try {
      setVaultRecords(await listProjectDocuments(project.id));
      setError(uploadError);
    } catch (err) {
      setVaultRecords([]);
      const vaultError = err instanceof Error ? `Could not load Voucher Vault documents: ${err.message}` : 'Could not load Voucher Vault documents.';
      setError(uploadError || vaultError);
    }
    setLoading(false);
  }, [project.id]);

  useEffect(() => { load(); }, [load]);

  const uploadKind: DocumentKind = tab === 'invoice' ? 'invoice' : 'contract';
  const config = kindConfig[uploadKind];
  const visibleUploads = tab === 'quotation' ? [] : docs.filter((d) => d.kind === uploadKind);
  const visibleVault = vaultRecords.filter((r) => r.kind === VAULT_KIND_FOR_TAB[tab]);
  const invoiceTotal =
    docs.filter((d) => d.kind === 'invoice').reduce((s, d) => s + Number(d.amount), 0) +
    vaultRecords.filter((r) => r.kind === 'invoice').reduce((s, r) => s + computeQuoteTotals(r.document).total, 0);
  const hasInvoices = docs.some((d) => d.kind === 'invoice') || vaultRecords.some((r) => r.kind === 'invoice');

  const openAdd = () => {
    setEditing(null);
    setForm(emptyForm());
    setPendingFile(null);
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (d: ProjectDocument) => {
    setEditing(d);
    setForm({ title: d.title, document_date: d.document_date, amount: String(d.amount), payment_status: d.payment_status });
    setPendingFile(null);
    setFormError('');
    setModalOpen(true);
  };

  const save = async () => {
    if (!form.title.trim()) {
      setFormError('Enter a title or number.');
      return;
    }
    if (!editing && !pendingFile) {
      setFormError('Choose a PDF or image to upload.');
      return;
    }
    setSaving(true);
    setFormError('');
    const payload = {
      project_id: project.id,
      kind: uploadKind,
      title: form.title.trim(),
      document_date: form.document_date || todayStr(),
      amount: uploadKind === 'invoice' ? Number(form.amount) || 0 : 0,
      payment_status: uploadKind === 'invoice' ? form.payment_status : 'unpaid',
    };
    let uploadedKey = '';
    try {
      if (pendingFile) uploadedKey = await uploadToR2('projects', project.id, pendingFile);
      const attachment_path = uploadedKey || editing?.attachment_path || '';
      const { error: dbErr } = editing
        ? await supabase.from('project_documents').update({ ...payload, attachment_path }).eq('id', editing.id)
        : await supabase.from('project_documents').insert({ ...payload, attachment_path });
      if (dbErr) throw new Error(`Save failed: ${dbErr.message}`);
      if (uploadedKey && editing?.attachment_path) await deleteFromR2(editing.attachment_path).catch(() => {});
      setModalOpen(false);
      await load();
    } catch (err) {
      if (uploadedKey) await deleteFromR2(uploadedKey).catch(() => {});
      setFormError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (d: ProjectDocument) => {
    if (!confirm(`Delete "${d.title}"?`)) return;
    if (d.attachment_path) await deleteFromR2(d.attachment_path).catch(() => {});
    const { error: derr } = await supabase.from('project_documents').delete().eq('id', d.id);
    if (derr) {
      setError(`Delete failed: ${derr.message}`);
      return;
    }
    load();
  };

  const view = async (d: ProjectDocument) => {
    try {
      const url = await getR2DownloadUrl(d.attachment_path);
      const isPdf = d.attachment_path.toLowerCase().endsWith('.pdf');
      openPreview([{ url, type: isPdf ? 'pdf' : 'image', name: d.title }], 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to open this file.');
    }
  };

  const Icon = tab === 'quotation' ? FileText : config.icon;
  const showUploadTable = visibleUploads.length > 0;
  const showEmpty = !loading && visibleVault.length === 0 && !showUploadTable;

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex gap-1 bg-white/[0.06] rounded-xl p-1 w-full sm:w-fit overflow-x-auto">
          {TABS.map((item) => (
            <button
              key={item.tab}
              onClick={() => setTab(item.tab)}
              className={`flex-1 sm:flex-none whitespace-nowrap px-4 py-2 rounded-lg text-sm font-medium transition-colors ${tab === item.tab ? 'bg-white/[0.055] text-slate-100 shadow-sm' : 'text-slate-400 hover:text-slate-100'}`}
            >
              {item.label}
            </button>
          ))}
        </div>
        {tab !== 'quotation' && <Button size="sm" icon={<Plus size={14} />} onClick={openAdd}>Upload {config.noun}</Button>}
      </div>

      {tab === 'invoice' && hasInvoices && (
        <div className="glass bg-white/[0.055] rounded-2xl shadow-sm border border-white/10 p-4 flex items-center justify-between">
          <span className="text-sm text-slate-400">Total invoiced</span>
          <span className="text-lg font-bold text-slate-100">{formatCurrency(invoiceTotal, project.currency)}</span>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 p-3 rounded-xl bg-red-500/10 text-red-400 text-sm">
          <AlertCircle size={16} className="flex-shrink-0" /> {error}
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-16"><div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" /></div>
      ) : showEmpty ? (
        <EmptyState
          icon={Icon}
          title={tab === 'quotation' ? 'No quotations yet' : `No ${config.label.toLowerCase()} yet`}
          message={tab === 'quotation' ? 'Quotations assigned to this project from the Voucher Vault appear here.' : config.emptyMessage}
        />
      ) : (
        <div className="space-y-6">
          {visibleVault.length > 0 && (
            <section className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">From Voucher Vault</h3>
              <ProjectVaultDocuments records={visibleVault} showAmount={tab === 'invoice'} />
            </section>
          )}

          {showUploadTable && (
            <section className="space-y-2">
              {visibleVault.length > 0 && <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Uploaded files</h3>}
              <div className="glass bg-white/[0.055] rounded-2xl shadow-sm border border-white/10 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px]">
                    <thead>
                      <tr className="bg-white/[0.03] border-b border-white/10">
                        <th className="text-left text-xs font-semibold text-slate-400 px-4 py-3">{uploadKind === 'invoice' ? 'Invoice No / Title' : 'Title'}</th>
                        <th className="text-left text-xs font-semibold text-slate-400 px-4 py-3">Date</th>
                        {uploadKind === 'invoice' && <th className="text-right text-xs font-semibold text-slate-400 px-4 py-3">Amount</th>}
                        {uploadKind === 'invoice' && <th className="text-left text-xs font-semibold text-slate-400 px-4 py-3">Payment</th>}
                        <th className="text-right text-xs font-semibold text-slate-400 px-4 py-3">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10">
                      {visibleUploads.map((d) => (
                        <tr key={d.id} className="hover:bg-white/[0.06] transition-colors">
                          <td className="px-4 py-3 text-sm font-medium text-slate-100">{d.title}</td>
                          <td className="px-4 py-3 text-sm text-slate-400">{formatDate(d.document_date)}</td>
                          {uploadKind === 'invoice' && <td className="px-4 py-3 text-right text-sm font-bold text-slate-100">{formatCurrency(d.amount, project.currency)}</td>}
                          {uploadKind === 'invoice' && (
                            <td className="px-4 py-3">
                              <span className={`px-2.5 py-1 text-xs font-medium rounded-full ${statusStyles[d.payment_status].className}`}>{statusStyles[d.payment_status].label}</span>
                            </td>
                          )}
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-end gap-1">
                              <button onClick={() => view(d)} className="p-2 rounded-lg text-blue-300 hover:bg-blue-500/15 transition-colors" title="View file"><Eye size={15} /></button>
                              <button onClick={() => openEdit(d)} className="p-2 rounded-lg text-slate-400 hover:bg-white/10 transition-colors" title="Edit"><Pencil size={15} /></button>
                              <button onClick={() => remove(d)} className="p-2 rounded-lg text-red-400 hover:bg-red-500/15 transition-colors" title="Delete"><Trash2 size={15} /></button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          )}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={`${editing ? 'Edit' : 'Upload'} ${config.noun}`}
        footer={
          <>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
              <Button onClick={save} loading={saving}>{editing ? 'Save Changes' : `Upload ${config.noun}`}</Button>
            </div>
          </>
        }
      >
        <div className="space-y-4">
          {formError && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-red-500/10 text-red-400 text-sm">
              <AlertCircle size={16} /> {formError}
            </div>
          )}
          <Field label={uploadKind === 'invoice' ? 'Invoice No / Title' : 'Contract Title'}>
            <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder={uploadKind === 'invoice' ? 'e.g. INV-2026-014' : 'e.g. Main Contract Agreement'} />
          </Field>
          <Field label="Date"><DateField value={form.document_date} onChange={(v) => setForm({ ...form, document_date: v })} /></Field>
          {uploadKind === 'invoice' && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Amount (AED)"><Input type="number" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="0" /></Field>
              <Field label="Payment Status">
                <Select value={form.payment_status} onChange={(e) => setForm({ ...form, payment_status: e.target.value as DocumentPaymentStatus })}>
                  <option value="unpaid">Unpaid</option>
                  <option value="partial">Partially Paid</option>
                  <option value="paid">Paid</option>
                </Select>
              </Field>
            </div>
          )}
          <label className="flex flex-col items-center justify-center gap-2 p-5 rounded-xl border-2 border-dashed border-white/10 hover:border-amber-400 hover:bg-amber-400/15 cursor-pointer transition-all">
            <Upload size={20} className="text-slate-400" />
            <span className="text-sm text-slate-400">
              {pendingFile ? pendingFile.name : editing?.attachment_path ? 'Click to replace the file' : 'Click to choose a PDF or image'}
            </span>
            <input type="file" className="hidden" accept="image/*,.pdf" onChange={(e) => { const f = e.target.files?.[0]; if (f) setPendingFile(f); e.target.value = ''; }} />
          </label>
        </div>
      </Modal>

      <MediaPreview items={previewItems} index={previewIndex} setIndex={setPreviewIndex} open={previewOpen} onClose={closePreview} />
    </div>
  );
}
