import { Plus, Trash2 } from 'lucide-react';
import Button from '@/components/ui/Button';
import { Field, Input, Select } from '@/components/ui/FormField';
import BilingualField from '@/components/vault/quote/BilingualField';
import MaterialStatusFields from '@/components/vault/quote/MaterialStatusFields';
import {
  QUOTE_LABELS,
  bilingualLabel,
  formatAmount,
  hasMeasure,
  itemTotal,
  newQuoteItem,
  newQuoteSection,
  UNIT_LABELS,
  UNITS,
  type QuoteDocument,
  type QuoteItem,
  type QuoteSection,
  type Unit,
} from '@/lib/quoteDocument';

type Props = {
  doc: QuoteDocument;
  onChange: (patch: Partial<QuoteDocument>) => void;
};

export default function ItemizedFields({ doc, onChange }: Props) {
  const setSections = (sections: QuoteSection[]) => onChange({ sections });

  const patchSection = (sectionId: string, patch: Partial<QuoteSection>) =>
    setSections(doc.sections.map((section) => (section.id === sectionId ? { ...section, ...patch } : section)));

  const patchItem = (sectionId: string, itemId: string, patch: Partial<QuoteItem>) =>
    setSections(
      doc.sections.map((section) =>
        section.id !== sectionId
          ? section
          : {
              ...section,
              items: section.items.map((item) => (item.id === itemId ? { ...item, ...patch } : item)),
            },
      ),
    );

  return (
    <div className="space-y-4">
      {doc.sections.map((section, index) => {
        const sectionTotal = section.items.reduce((sum, item) => sum + itemTotal(item), 0);
        return (
          <div key={section.id} className="rounded-2xl border border-white/10 glass bg-white/[0.055] p-4 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                {bilingualLabel(QUOTE_LABELS.section)} {index + 1}
              </p>
              <button
                type="button"
                onClick={() => setSections(doc.sections.filter((s) => s.id !== section.id))}
                aria-label={`Remove section ${index + 1}`}
                className="p-1.5 rounded-lg text-slate-400 hover:text-red-400 hover:bg-red-500/15 transition-colors"
              >
                <Trash2 size={15} />
              </button>
            </div>

            <BilingualField
              label={bilingualLabel(QUOTE_LABELS.section)}
              value={section.name}
              onChange={(name) => patchSection(section.id, { name })}
              className=""
            />

            <div className="space-y-3">
              {section.items.map((item) => (
                <div key={item.id} className="rounded-xl bg-white/[0.03] p-3 space-y-3">
                  <div className="flex items-start gap-2">
                    <div className="flex-1 min-w-0">
                      <BilingualField
                        label={bilingualLabel(QUOTE_LABELS.item)}
                        value={item.name}
                        onChange={(name) => patchItem(section.id, item.id, { name })}
                        className=""
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        patchSection(section.id, { items: section.items.filter((i) => i.id !== item.id) })
                      }
                      disabled={section.items.length === 1}
                      aria-label="Remove item"
                      className="mt-6 p-1.5 rounded-lg text-slate-400 hover:text-red-400 hover:bg-red-500/15 disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <Field label={bilingualLabel(QUOTE_LABELS.unit)}>
                      <Select
                        value={item.unit}
                        onChange={(e) => patchItem(section.id, item.id, { unit: e.target.value as Unit })}
                      >
                        {UNITS.map((unit) => (
                          <option key={unit} value={unit}>
                            {bilingualLabel(UNIT_LABELS[unit])}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label={bilingualLabel(QUOTE_LABELS.qty)}>
                      <Input
                        type="number"
                        min="0"
                        step="any"
                        placeholder="—"
                        value={item.qty}
                        onChange={(e) => patchItem(section.id, item.id, { qty: e.target.value })}
                      />
                    </Field>
                    <Field label={bilingualLabel(QUOTE_LABELS.rate)}>
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        value={item.rate}
                        onChange={(e) => patchItem(section.id, item.id, { rate: e.target.value })}
                      />
                    </Field>
                  </div>

                  <div className="flex items-center justify-between text-sm">
                    <span className="text-slate-400">{bilingualLabel(QUOTE_LABELS.amount)}</span>
                    <span className="font-semibold text-slate-100 tabular-nums">
                      {hasMeasure(item) ? formatAmount(itemTotal(item)) : '—'}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3">
              <Button
                variant="ghost"
                size="sm"
                icon={<Plus size={14} />}
                onClick={() => patchSection(section.id, { items: [...section.items, newQuoteItem()] })}
              >
                {bilingualLabel(QUOTE_LABELS.addItem)}
              </Button>
              <p className="text-sm text-slate-400">
                {bilingualLabel(QUOTE_LABELS.sectionTotal)}:{' '}
                <span className="font-semibold text-slate-100 tabular-nums">{formatAmount(sectionTotal)}</span>
              </p>
            </div>
          </div>
        );
      })}

      <Button
        variant="secondary"
        icon={<Plus size={16} />}
        onClick={() => setSections([...doc.sections, newQuoteSection()])}
        className="w-full"
      >
        {bilingualLabel(QUOTE_LABELS.addSection)}
      </Button>

      {doc.kind !== 'invoice' && (
        <div className="rounded-2xl border border-white/10 glass bg-white/[0.055] p-4 space-y-4">
          <MaterialStatusFields doc={doc} onChange={onChange} />
        </div>
      )}
    </div>
  );
}
