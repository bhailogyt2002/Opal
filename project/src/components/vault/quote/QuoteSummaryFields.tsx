import { Plus, Trash2 } from 'lucide-react';
import Button from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/FormField';
import BilingualField from '@/components/vault/quote/BilingualField';
import SectionToggle from '@/components/vault/quote/SectionToggle';
import { isoToDisplayDate } from '@/lib/format';
import {
  QUOTE_LABELS,
  bilingualLabel,
  computeQuoteTotals,
  formatAmount,
  newQuoteAdvance,
  type QuoteAdvance,
  type QuoteDocument,
} from '@/lib/quoteDocument';

type VoucherDeduction = {
  id: string;
  voucher_no?: string;
  voucher_date?: string;
  amount: number;
  currency?: string;
  notes?: string | null;
};

type QuoteDocWithInvoiceExtras = QuoteDocument & {
  invoiceMode?: 'full' | 'detail';
  receivedDeductions?: VoucherDeduction[];
};

type Props = {
  doc: QuoteDocument;
  onChange: (patch: Partial<QuoteDocument>) => void;
};

export default function QuoteSummaryFields({ doc, onChange }: Props) {
  const ext = doc as QuoteDocWithInvoiceExtras;
  const totals = computeQuoteTotals(doc);
  const isInvoice = doc.kind === 'invoice';
  const isDetailInvoice = isInvoice && ext.invoiceMode === 'detail';
  const deductions = isDetailInvoice && Array.isArray(ext.receivedDeductions) ? ext.receivedDeductions : [];
  const receivedTotal = deductions.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const balanceDue = isDetailInvoice ? Math.max(0, totals.total - receivedTotal) : totals.balance;

  const setAdvances = (advances: QuoteAdvance[]) => onChange({ advances });
  const patchAdvance = (id: string, patch: Partial<QuoteAdvance>) =>
    setAdvances(doc.advances.map((advance) => (advance.id === id ? { ...advance, ...patch } : advance)));

  return (
    <div className="space-y-6">
      {!isInvoice && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
              {bilingualLabel(QUOTE_LABELS.advances)}
            </p>
            <div className="flex items-center gap-3">
              <SectionToggle
                label="Show in outputs"
                checked={doc.showAdvances ?? true}
                onChange={(showAdvances) => onChange({ showAdvances })}
              />
              <Button
                variant="ghost"
                size="sm"
                icon={<Plus size={14} />}
                onClick={() => setAdvances([...doc.advances, newQuoteAdvance()])}
              >
                {bilingualLabel(QUOTE_LABELS.addAdvance)}
              </Button>
            </div>
          </div>
          {doc.advances.map((advance) => (
            <div key={advance.id} className="rounded-xl border border-white/10 glass bg-white/[0.055] p-3 space-y-3">
              <BilingualField
                label={bilingualLabel(QUOTE_LABELS.advanceLabel)}
                value={advance.label}
                onChange={(label) => patchAdvance(advance.id, { label })}
                className=""
              />
              <div className="flex items-end gap-2">
                <Field label={bilingualLabel(QUOTE_LABELS.amount)} className="flex-1">
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    value={advance.amount}
                    onChange={(e) => patchAdvance(advance.id, { amount: e.target.value })}
                  />
                </Field>
                <button
                  type="button"
                  onClick={() => setAdvances(doc.advances.filter((a) => a.id !== advance.id))}
                  aria-label="Remove advance"
                  className="mb-0.5 p-2.5 rounded-xl text-slate-400 hover:text-red-400 hover:bg-red-500/15 transition-colors"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label={`${bilingualLabel(QUOTE_LABELS.discount)} (AED / %)`}>
          <div className="flex gap-2">
            <select
              value={doc.discountType ?? 'amount'}
              onChange={(e) => onChange({ discountType: e.target.value as 'amount' | 'percent' })}
              className="rounded-lg border border-white/10 bg-slate-950 px-2.5 py-2 text-sm text-slate-100 outline-none focus:border-amber-400"
            >
              <option value="amount">AED</option>
              <option value="percent">%</option>
            </select>
            <Input
              type="number"
              min="0"
              step="0.01"
              value={doc.discountValue ?? '0'}
              onChange={(e) => onChange({ discountValue: e.target.value })}
            />
          </div>
        </Field>
        <Field label={`${bilingualLabel(QUOTE_LABELS.tax)} (%)`}>
          <Input
            type="number"
            min="0"
            step="0.01"
            value={doc.taxPercent}
            onChange={(e) => onChange({ taxPercent: e.target.value })}
          />
        </Field>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
            {bilingualLabel(QUOTE_LABELS.terms)}
          </p>
          <SectionToggle
            label="Show in outputs"
            checked={doc.showTerms ?? true}
            onChange={(showTerms) => onChange({ showTerms })}
          />
        </div>
        <BilingualField
          label=""
          value={doc.terms}
          multiline
          onChange={(terms) => onChange({ terms })}
        />
      </div>

      <div className="rounded-2xl bg-slate-900/80 p-5 space-y-2.5">
        <TotalRow label={bilingualLabel(QUOTE_LABELS.subtotal)} value={formatAmount(totals.subtotal)} />
        {totals.discountAmount > 0 && (
          <TotalRow
            label={`${bilingualLabel(QUOTE_LABELS.discount)}${(doc.discountType ?? 'amount') === 'percent' ? ` (${doc.discountValue}%)` : ''}`}
            value={`- ${formatAmount(totals.discountAmount)}`}
          />
        )}
        <TotalRow label={bilingualLabel(QUOTE_LABELS.tax)} value={formatAmount(totals.tax)} />
        <TotalRow label={bilingualLabel(QUOTE_LABELS.total)} value={formatAmount(totals.total)} strong />

        {isDetailInvoice ? (
          <>
            {deductions.map((item) => {
              const dateText = item.voucher_date ? isoToDisplayDate(item.voucher_date) : '';
              const label = dateText
                ? `${dateText}${item.voucher_no ? ` · ${item.voucher_no}` : ''}`
                : item.voucher_no || 'Received';
              return (
                <TotalRow
                  key={item.id}
                  label={`Received (${label})`}
                  value={`- ${formatAmount(Number(item.amount) || 0)}`}
                />
              );
            })}
            {deductions.length > 0 && (
              <TotalRow label="Total Received" value={`- ${formatAmount(receivedTotal)}`} />
            )}
            <TotalRow label="Subtotal / Balance Due" value={formatAmount(balanceDue)} strong />
          </>
        ) : (
          <>
            {!isInvoice && (doc.showAdvances ?? true) && (
              <TotalRow label={bilingualLabel(QUOTE_LABELS.advances)} value={formatAmount(totals.advancesTotal)} />
            )}
            <TotalRow label={bilingualLabel(QUOTE_LABELS.balance)} value={formatAmount(balanceDue)} strong />
          </>
        )}
      </div>
    </div>
  );
}

function TotalRow({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div
      className={`flex items-center justify-between gap-4 ${
        strong ? 'border-t border-white/15 pt-2.5 text-base font-semibold text-white' : 'text-sm text-slate-400'
      }`}
    >
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}