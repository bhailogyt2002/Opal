import { Field } from '@/components/ui/FormField';
import DateField from '@/components/ui/DateField';
import BilingualField from '@/components/vault/quote/BilingualField';
import DocumentNumberField from '@/components/ui/DocumentNumberField';
import { useI18n } from '@/i18n';
import { QUOTE_NUMBER_PREFIX } from '@/lib/documentNumbers';
import {
  QUOTE_LABELS,
  QUOTE_NUMBER_LABELS,
  QUOTE_VALIDITY_LABELS,
  bilingualLabel,
  type QuoteDocument,
} from '@/lib/quoteDocument';

type Props = {
  doc: QuoteDocument;
  onChange: (patch: Partial<QuoteDocument>) => void;
};

export default function QuoteDetailsFields({ doc, onChange }: Props) {
  const { t } = useI18n();

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <DocumentNumberField
        label={bilingualLabel(QUOTE_NUMBER_LABELS[doc.kind])}
        prefix={QUOTE_NUMBER_PREFIX[doc.kind]}
        date={doc.date}
        value={doc.number}
        autoText={t('num.auto')}
      />
      <Field label={bilingualLabel(QUOTE_LABELS.date)}>
        <DateField value={doc.date} onChange={(v) => onChange({ date: v })} />
      </Field>
      <Field label={bilingualLabel(QUOTE_VALIDITY_LABELS[doc.kind])}>
        <DateField value={doc.validity} onChange={(v) => onChange({ validity: v })} />
      </Field>
      <BilingualField label={bilingualLabel(QUOTE_LABELS.client)} value={doc.client} onChange={(client) => onChange({ client })} />
      <BilingualField label={bilingualLabel(QUOTE_LABELS.project)} value={doc.project} onChange={(project) => onChange({ project })} />
    </div>
  );
}
