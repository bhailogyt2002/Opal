import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, FileText, Save, Table2, X } from 'lucide-react';
import Button from '@/components/ui/Button';
import VoucherAssetPanel from '@/components/vault/VoucherAssetPanel';
import QuoteDetailsFields from '@/components/vault/quote/QuoteDetailsFields';
import QuoteLetterheadPanel, { type CustomLetterhead } from '@/components/vault/quote/QuoteLetterheadPanel';
import QuotePreview from '@/components/vault/quote/QuotePreview';
import DocumentHeaderPicker from '@/components/vault/DocumentHeaderPicker';
import ItemizedFields from '@/components/vault/quote/ItemizedFields';
import LumpSumFields from '@/components/vault/quote/LumpSumFields';
import QuoteSummaryFields from '@/components/vault/quote/QuoteSummaryFields';
import { supabase } from '@/lib/supabase';
import { formatDate } from '@/lib/format';
import { resolveHeaderBackground } from '@/lib/documentHeaders';
import { downloadBlob } from '@/lib/downloadBlob';
import { exportQuoteExcel } from '@/lib/quoteExcel';
import {
  PRICING_LABELS,
  QUOTE_KIND_NAMES,
  bilingualLabel,
  createQuoteDocument,
  type PricingMode,
  type QuoteDocument,
  type QuoteKind,
} from '@/lib/quoteDocument';
import { printQuoteHtml, renderQuoteHtml, type QuoteLetterheads } from '@/lib/quoteHtml';
import { saveVoucherDocument, listActiveProjects, type VoucherDocumentRecord, type ActiveProject } from '@/lib/voucherDocuments';
import type { DocumentAssets } from '@/lib/voucherAssets';

type Props = {
  kind: QuoteKind;
  record: VoucherDocumentRecord | null;
  assets: DocumentAssets;
  onAssetsChange: (assets: DocumentAssets) => void;
  onSaved: (record: VoucherDocumentRecord) => void;
  onClose: () => void;
};

type ReceivedVoucherOption = {
  id: string;
  voucher_no: string;
  voucher_date: string;
  amount: number;
  currency: string;
  notes?: string | null;
};

type InvoiceDetailMeta = {
  hideMaterialSection?: boolean;
  invoiceMode?: 'full' | 'detail';
  invoiceProjectId?: string;
  selectedVoucherIds?: string[];
  receivedDeductions?: ReceivedVoucherOption[];
};

const KIND_OPTIONS = (Object.keys(QUOTE_KIND_NAMES) as QuoteKind[]).map((kind) => ({
  value: kind,
  label: bilingualLabel(QUOTE_KIND_NAMES[kind]),
}));

const PRICING_OPTIONS = (Object.keys(PRICING_LABELS) as PricingMode[]).map((mode) => ({
  value: mode,
  label: bilingualLabel(PRICING_LABELS[mode]),
}));export default function QuoteBuilder({ kind, record, assets, onAssetsChange, onSaved, onClose }: Props) {
  const [doc, setDoc] = useState<QuoteDocument>(() => record?.document ?? createQuoteDocument(kind));
  const [savedId, setSavedId] = useState<string | null>(record?.id ?? null);
  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState('');
  const [customLetterhead, setCustomLetterhead] = useState<CustomLetterhead | null>(record?.media?.firstHeader ?? null);
  const [customNextHeader, setCustomNextHeader] = useState<CustomLetterhead | null>(record?.media?.nextHeader ?? null);
  const [headerId, setHeaderId] = useState<string | null>(record?.header_id ?? null);
  const [defaultLetterhead, setDefaultLetterhead] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState<'docx' | 'pdf' | 'excel' | null>(null);

  const existingMeta = doc as QuoteDocument & InvoiceDetailMeta;
  const [invoiceMode, setInvoiceMode] = useState<'full' | 'detail'>(existingMeta.invoiceMode ?? 'full');
  const [projects, setProjects] = useState<ActiveProject[]>([]);
  const [invoiceProjectId, setInvoiceProjectId] = useState<string>(existingMeta.invoiceProjectId ?? '');
  const [receivedVouchers, setReceivedVouchers] = useState<ReceivedVoucherOption[]>([]);
  const [selectedVoucherIds, setSelectedVoucherIds] = useState<string[]>(existingMeta.selectedVoucherIds ?? []);
  const [loadingVouchers, setLoadingVouchers] = useState(false);

  useEffect(() => {
    let active = true;
    resolveHeaderBackground(headerId)
      .then((url) => { if (active) setDefaultLetterhead(url); })
      .catch(() => { if (active) setDefaultLetterhead(null); });
    return () => { active = false; };
  }, [headerId]);

  useEffect(() => {
    if (doc.kind !== 'invoice' || invoiceMode !== 'detail') return;
    let active = true;
    listActiveProjects()
      .then((rows) => { if (active) setProjects(rows); })
      .catch(() => { if (active) setProjects([]); });
    return () => { active = false; };
  }, [doc.kind, invoiceMode]);

  useEffect(() => {
    if (doc.kind !== 'invoice' || invoiceMode !== 'detail' || !invoiceProjectId) {
      setReceivedVouchers([]);
      return;
    }
    let active = true;
    setLoadingVouchers(true);
    supabase
      .from('project_payments')
      .select('id, reference_no, payment_date, amount, currency, notes')
      .eq('project_id', invoiceProjectId)
      .order('payment_date', { ascending: true })
      .then(({ data, error: fetchErr }) => {
        if (!active) return;
        if (!fetchErr && Array.isArray(data)) {
          setReceivedVouchers(
            data.map((row) => ({
              id: String(row.id),
              voucher_no: String(row.reference_no || ''),
              voucher_date: String(row.payment_date || ''),
              amount: Number(row.amount || 0),
              currency: String(row.currency || 'AED'),
              notes: row.notes ?? null,
            })),
          );
        } else {
          setReceivedVouchers([]);
        }
      })
      .then(() => { if (active) setLoadingVouchers(false); });
    return () => { active = false; };
  }, [doc.kind, invoiceMode, invoiceProjectId]);

  const firstHeader = customLetterhead?.dataUrl ?? defaultLetterhead;
  const nextHeader = customNextHeader?.dataUrl ?? null;
  const letterheads = useMemo<QuoteLetterheads>(() => ({ first: firstHeader, next: nextHeader }), [firstHeader, nextHeader]);

  const selectedDeductions = useMemo(
    () => (doc.kind === 'invoice' && invoiceMode === 'detail'
      ? receivedVouchers.filter((v) => selectedVoucherIds.includes(v.id))
      : []),
    [doc.kind, invoiceMode, receivedVouchers, selectedVoucherIds],
  );

  const effectiveDoc = useMemo<QuoteDocument & InvoiceDetailMeta>(() => {
    if (doc.kind !== 'invoice') {
      return { ...doc, hideMaterialSection: false, invoiceMode: 'full', invoiceProjectId: '', selectedVoucherIds: [], receivedDeductions: [] };
    }
    return {
      ...doc,
      hideMaterialSection: true,
      invoiceMode,
      invoiceProjectId,
      selectedVoucherIds,
      receivedDeductions: invoiceMode === 'detail' ? selectedDeductions : [],
    };
  }, [doc, invoiceMode, invoiceProjectId, selectedVoucherIds, selectedDeductions]);

  const updateDoc = (patch: Partial<QuoteDocument>) => {
    setDoc((current) => ({ ...current, ...patch }));
    setError('');
  };

  const toggleVoucher = (id: string) => {
    setSelectedVoucherIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const changeInvoiceProject = (projectId: string) => {
    setInvoiceProjectId(projectId);
    setSelectedVoucherIds([]);
  };

  const deferredDoc = useDeferredValue(effectiveDoc);
  const html = useMemo(
    () => renderQuoteHtml(deferredDoc as QuoteDocument, letterheads, assets),
    [deferredDoc, letterheads, assets],
  );

  const fileBase = `${doc.kind}_${doc.number.trim() || 'draft'}`.replace(/[^\w-]+/g, '_');

  const saveToVault = async () => {
    setSaving(true); setError(''); setSaveNotice('');
    try {
      const saved = await saveVoucherDocument(
        effectiveDoc as QuoteDocument, savedId,
        { assets, firstHeader: customLetterhead, nextHeader: customNextHeader }, headerId,
      );
      const assigned = saved.document?.number?.trim();
      if (assigned && assigned !== doc.number) setDoc((current) => ({ ...current, number: assigned }));
      setSavedId(saved.id);
      setSaveNotice('Saved to the Voucher Vault.');
      onSaved(saved);
    } catch (err) {
      setError(err instanceof Error ? `Could not save: ${err.message}` : 'Could not save this document.');
    } finally { setSaving(false); }
  };

  const exportPdf = async () => {
    setError(''); setExporting('pdf');
    try { await printQuoteHtml(renderQuoteHtml(effectiveDoc as QuoteDocument, letterheads, assets)); }
    catch (err) { console.error('PDF export failed', err); setError('Could not prepare the PDF. Please try again.'); }
    finally { setExporting(null); }
  };

  const exportDocx = async () => {
    setError(''); setExporting('docx');
    try {
      const { buildQuoteDocx } = await import('@/lib/quoteDocx');
      downloadBlob(await buildQuoteDocx(effectiveDoc as QuoteDocument, letterheads, assets), `${fileBase}.docx`);
    } catch (err) { console.error('Word export failed', err); setError('Could not create the Word file. Please try again.'); }
    finally { setExporting(null); }
  };

  const exportExcel = () => {
    setError(''); setExporting('excel');
    try { exportQuoteExcel(effectiveDoc as QuoteDocument); }
    catch (err) { console.error('Excel export failed', err); setError('Could not create the Excel file. Please try again.'); }
    finally { setExporting(null); }
  };return createPortal(
    <div className="vault-editor fixed inset-0 z-[9999] flex flex-col overflow-y-auto bg-slate-950/95 backdrop-blur-md">
      <header className="vault-editor__bar sticky top-0 z-20 flex flex-col gap-3 border-b border-white/15 bg-slate-900 px-4 py-3 shadow-md sm:px-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-100">Quotation, Invoice & Agreement</h2>
            <p className="text-xs text-slate-400">English and Arabic, printed together</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close builder" className="p-1.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-white/10 transition-colors lg:hidden">
            <X size={20} />
          </button>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Segmented options={KIND_OPTIONS} value={doc.kind} onChange={(kind) => updateDoc({ kind })} />
          <Segmented options={PRICING_OPTIONS} value={doc.pricing} onChange={(pricing) => updateDoc({ pricing })} />
          {doc.kind === 'invoice' && (
            <Segmented
              options={[{ value: 'full', label: 'Full Invoice' }, { value: 'detail', label: 'Detail Invoice' }]}
              value={invoiceMode}
              onChange={setInvoiceMode}
            />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <DocumentHeaderPicker value={headerId} onChange={setHeaderId} className="me-auto" />
          <Button variant="secondary" onClick={saveToVault} loading={saving} disabled={exporting !== null} icon={<Save size={16} />}>
            {savedId ? 'Update' : 'Save'}
          </Button>
          <Button variant="secondary" onClick={exportDocx} loading={exporting === 'docx'} disabled={exporting !== null} icon={<FileText size={16} />}>Word</Button>
          <Button variant="secondary" onClick={exportExcel} loading={exporting === 'excel'} disabled={exporting !== null} icon={<Table2 size={16} />}>Excel</Button>
          <Button onClick={exportPdf} loading={exporting === 'pdf'} disabled={exporting !== null} icon={<Download size={16} />}>PDF</Button>
          <button type="button" onClick={onClose} aria-label="Close builder" className="hidden p-1.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-white/10 transition-colors lg:block">
            <X size={20} />
          </button>
        </div>
      </header>

      {error && <div className="border-b border-red-500/20 bg-red-950/90 px-6 py-2.5 text-sm text-red-300">{error}</div>}
      {saveNotice && !error && <div className="border-b border-emerald-500/20 bg-emerald-950/90 px-6 py-2.5 text-sm text-emerald-300">{saveNotice}</div>}

      <div className="grid flex-1 grid-cols-1 lg:min-h-0 lg:grid-cols-2 lg:overflow-hidden">
        <div className="vault-editor__form space-y-8 bg-slate-950/90 p-4 sm:p-6 lg:overflow-y-auto">
          <EditorSection title="Document details">
            <QuoteDetailsFields doc={doc} onChange={updateDoc} />
          </EditorSection>

          <EditorSection title={doc.pricing === 'lump_sum' ? 'Scope & price' : 'Itemized schedule'}>
            {doc.pricing === 'lump_sum' ? <LumpSumFields doc={doc} onChange={updateDoc} /> : <ItemizedFields doc={doc} onChange={updateDoc} />}
          </EditorSection>

          {doc.kind === 'invoice' && invoiceMode === 'detail' && (
            <EditorSection title="Received payments to deduct (by date)">
              <div className="space-y-2 rounded-xl border border-white/10 bg-slate-900/70 p-3 text-xs">
                <label className="block">
                  <span className="mb-1 block text-slate-400">Project</span>
                  <select
                    value={invoiceProjectId}
                    onChange={(e) => changeInvoiceProject(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-amber-400"
                  >
                    <option value="">Select project</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}{p.client_name ? ` — ${p.client_name}` : ''}</option>
                    ))}
                  </select>
                </label>
                {loadingVouchers ? (
                  <p className="text-slate-400">Loading received payments...</p>
                ) : !invoiceProjectId ? (
                  <p className="text-slate-400">Choose a project to list its received payments.</p>
                ) : receivedVouchers.length === 0 ? (
                  <p className="text-slate-400">No received payments for this project.</p>
                ) : (
                  receivedVouchers.map((v) => (
                    <label key={v.id} className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-white/5 bg-slate-950/60 px-3 py-2 hover:border-amber-400/40">
                      <span className="flex items-center gap-2">
                        <input type="checkbox" checked={selectedVoucherIds.includes(v.id)} onChange={() => toggleVoucher(v.id)} className="accent-amber-400" />
                        <span className="font-medium text-slate-100">{formatDate(v.voucher_date)}</span>
                        <span className="text-slate-400">{v.voucher_no}</span>
                      </span>
                      <span className="font-semibold text-emerald-300">{v.currency} {Number(v.amount || 0).toLocaleString('en-US')}</span>
                    </label>
                  ))
                )}
              </div>
            </EditorSection>
          )}<EditorSection title="Advances, tax & terms">
            <QuoteSummaryFields doc={effectiveDoc as QuoteDocument} onChange={updateDoc} />
          </EditorSection>

          <EditorSection title="Letterhead, stamp & signature">
            <QuoteLetterheadPanel
              title="Page 1 header / ترويسة الصفحة الأولى"
              hint="Printed behind page 1. A4 portrait image works best."
              custom={customLetterhead}
              fallbackNote={defaultLetterhead ? 'Using the selected document header.' : 'No header set.'}
              onChange={setCustomLetterhead}
            />
            <QuoteLetterheadPanel
              title="Page 2+ header / ترويسة الصفحات التالية"
              hint="Printed behind every page after the first. Leave empty for plain pages."
              custom={customNextHeader}
              fallbackNote="No header on pages after the first."
              onChange={setCustomNextHeader}
            />
            <VoucherAssetPanel assets={assets} onChange={onAssetsChange} showPageTarget />
          </EditorSection>
        </div>

        <div className="vault-editor__preview-pane min-w-0 overflow-hidden bg-slate-900/70 p-4 sm:p-6 lg:overflow-y-auto">
          <QuotePreview html={html} />
        </div>
      </div>
    </div>,
    document.body,
  );
}

function EditorSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">{title}</h3>
      {children}
    </section>
  );
}

type SegmentedProps<T extends string> = {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
};

function Segmented<T extends string>({ options, value, onChange }: SegmentedProps<T>) {
  return (
    <div className="vault-editor__segmented grid auto-cols-fr grid-flow-col gap-1 rounded-xl bg-slate-800 p-1">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-all ${
            value === option.value ? 'bg-slate-950 text-slate-100 shadow-sm' : 'text-slate-400 hover:text-slate-100'
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}