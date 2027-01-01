import { Field, Input } from '@/components/ui/FormField';
import BilingualField from '@/components/vault/quote/BilingualField';
import MaterialStatusFields from '@/components/vault/quote/MaterialStatusFields';
import SectionToggle from '@/components/vault/quote/SectionToggle';
import { QUOTE_LABELS, bilingualLabel, type QuoteDocument } from '@/lib/quoteDocument';

type Props = {
  doc: QuoteDocument;
  onChange: (patch: Partial<QuoteDocument>) => void;
};

export default function LumpSumFields({ doc, onChange }: Props) {
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
            {bilingualLabel(QUOTE_LABELS.scope)}
          </p>
          <SectionToggle
            label="Show in outputs"
            checked={doc.showScope ?? true}
            onChange={(showScope) => onChange({ showScope })}
          />
        </div>
        <BilingualField
          label=""
          value={doc.scope}
          multiline
          onChange={(scope) => onChange({ scope })}
        />
      </div>
        <Field label={bilingualLabel(QUOTE_LABELS.price)}>
          <Input
            type="number"
            min="0"
            step="0.01"
            value={doc.lumpSum}
            onChange={(e) => onChange({ lumpSum: e.target.value })}
          />
        </Field>
      {doc.kind !== 'invoice' && <MaterialStatusFields doc={doc} onChange={onChange} />}
    </div>
  );
}