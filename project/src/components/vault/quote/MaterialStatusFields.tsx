import { Field, Select } from '@/components/ui/FormField';
import BilingualField from '@/components/vault/quote/BilingualField';
import SectionToggle from '@/components/vault/quote/SectionToggle';
import {
  MATERIAL_LABELS,
  MATERIAL_STATUSES,
  QUOTE_LABELS,
  bilingualLabel,
  type MaterialStatus,
  type QuoteDocument,
} from '@/lib/quoteDocument';

type Props = {
  doc: QuoteDocument;
  onChange: (patch: Partial<QuoteDocument>) => void;
};

export default function MaterialStatusFields({ doc, onChange }: Props) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-end">
        <SectionToggle
          label="Show in outputs"
          checked={doc.showMaterial ?? true}
          onChange={(showMaterial) => onChange({ showMaterial })}
        />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
      <Field label={bilingualLabel(QUOTE_LABELS.material)}>
        <Select
          value={doc.materialStatus}
          onChange={(e) => onChange({ materialStatus: e.target.value as MaterialStatus })}
        >
          {MATERIAL_STATUSES.map((status) => (
            <option key={status} value={status}>
              {bilingualLabel(MATERIAL_LABELS[status])}
            </option>
          ))}
        </Select>
      </Field>
      <BilingualField
        label={bilingualLabel(QUOTE_LABELS.materialDetails)}
        value={doc.materialNote}
        multiline
        onChange={(materialNote) => onChange({ materialNote })}
      />
      </div>
    </div>
  );
}
