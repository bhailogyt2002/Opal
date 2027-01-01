import { Field, Input, Textarea } from '@/components/ui/FormField';
import DateField from '@/components/ui/DateField';
import DocumentNumberField from '@/components/ui/DocumentNumberField';
import { useI18n } from '@/i18n';
import { VOUCHER_NUMBER_PREFIX } from '@/lib/documentNumbers';
import { VOUCHER_KINDS, type VoucherDraft, type VoucherKind } from '@/lib/voucherTypes';

type Props = {
  kind: VoucherKind;
  draft: VoucherDraft;
  onChange: (patch: Partial<VoucherDraft>) => void;
};

export default function VoucherFields({ kind, draft, onChange }: Props) {
  const cfg = VOUCHER_KINDS[kind];
  const { t } = useI18n();

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <DocumentNumberField
        label={cfg.numberLabel}
        prefix={VOUCHER_NUMBER_PREFIX[kind]}
        date={draft.date}
        value={draft.number}
        autoText={t('num.auto')}
      />
      <Field label="Date">
        <DateField value={draft.date} onChange={(v) => onChange({ date: v })} />
      </Field>
      <Field label={cfg.partyLabel} className="sm:col-span-2">
        <Input value={draft.party} onChange={(e) => onChange({ party: e.target.value })} />
      </Field>
      {cfg.secondPartyLabel && (
        <Field label={cfg.secondPartyLabel} className="sm:col-span-2">
          <Input value={draft.secondParty} onChange={(e) => onChange({ secondParty: e.target.value })} />
        </Field>
      )}
      <Field label={cfg.subjectLabel} className="sm:col-span-2">
        <Input value={draft.subject} onChange={(e) => onChange({ subject: e.target.value })} />
      </Field>
      {cfg.usesAmount && (
        <>
          <Field label="Amount">
            <Input
              type="number"
              min="0"
              step="0.01"
              value={draft.amount}
              onChange={(e) => onChange({ amount: e.target.value })}
            />
          </Field>
          <Field label="Payment Mode">
            <Input value={draft.paymentMode} onChange={(e) => onChange({ paymentMode: e.target.value })} />
          </Field>
          <Field label="Cheque / Transaction No." className="sm:col-span-2">
            <Input value={draft.reference} onChange={(e) => onChange({ reference: e.target.value })} />
          </Field>
        </>
      )}
      {cfg.bodyLabel && (
        <Field label={cfg.bodyLabel} className="sm:col-span-2">
          <Textarea
            rows={6}
            placeholder="One clause per line"
            value={draft.body}
            onChange={(e) => onChange({ body: e.target.value })}
          />
        </Field>
      )}
    </div>
  );
}
