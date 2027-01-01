import { formatCurrency, formatDate, todayStr } from '@/lib/format';

export const COMPANY_NAME = 'Aura Stone Technical Services LLC';

export type VoucherKind = 'received' | 'payment';

export type VoucherDraft = {
  number: string;
  date: string;
  party: string;
  secondParty: string;
  subject: string;
  amount: string;
  paymentMode: string;
  reference: string;
  body: string;
};

export type Field = { label: string; value: string };

export type VoucherModel = {
  title: string;
  subject: string;
  parties: Field[];
  details: Field[];
  totals: { label: string; value: string; strong: boolean }[];
  bodyLabel: string | null;
  paragraphs: string[];
  signatureLabels: [string, string];
};

type KindConfig = {
  label: string;
  description: string;
  title: string;
  numberLabel: string;
  partyLabel: string;
  subjectLabel: string;
  secondPartyLabel: string | null;
  bodyLabel: string | null;
  usesAmount: boolean;
  signatureLabels: [string, string];
};

export const VOUCHER_KINDS: Record<VoucherKind, KindConfig> = {
  received: {
    label: 'Received Voucher',
    description: 'Record money received',
    title: 'RECEIVED VOUCHER',
    numberLabel: 'Receipt No.',
    partyLabel: 'Received From',
    subjectLabel: 'Particulars',
    secondPartyLabel: null,
    bodyLabel: null,
    usesAmount: true,
    signatureLabels: ['Prepared By', 'Received By'],
  },
  payment: {
    label: 'Payment Voucher',
    description: 'Record money paid out',
    title: 'PAYMENT VOUCHER',
    numberLabel: 'Voucher No.',
    partyLabel: 'Paid To',
    subjectLabel: 'Particulars',
    secondPartyLabel: null,
    bodyLabel: null,
    usesAmount: true,
    signatureLabels: ['Prepared By', 'Received By'],
  },
};

export const voucherKindOrder: VoucherKind[] = ['received', 'payment'];

export function createEmptyDraft(): VoucherDraft {
  return {
    number: '',
    date: todayStr(),
    party: '',
    secondParty: '',
    subject: '',
    amount: '',
    paymentMode: '',
    reference: '',
    body: '',
  };
}

export function validateDraft(kind: VoucherKind, draft: VoucherDraft): string | null {
  const cfg = VOUCHER_KINDS[kind];
  if (!draft.party.trim()) return `Enter the ${cfg.partyLabel.toLowerCase()}.`;
  if (cfg.secondPartyLabel && !draft.secondParty.trim()) return `Enter the ${cfg.secondPartyLabel.toLowerCase()}.`;
  if (cfg.usesAmount && (Number(draft.amount) || 0) <= 0) return 'Enter an amount greater than zero.';
  return null;
}

export function buildVoucherModel(kind: VoucherKind, draft: VoucherDraft): VoucherModel {
  const cfg = VOUCHER_KINDS[kind];
  const amount = Number(draft.amount) || 0;

  const parties: Field[] = [{ label: cfg.partyLabel, value: draft.party.trim() }];
  if (cfg.secondPartyLabel) parties.push({ label: cfg.secondPartyLabel, value: draft.secondParty.trim() });

  const details: Field[] = [
    { label: cfg.numberLabel, value: draft.number.trim() },
    { label: 'Date', value: formatDate(draft.date || null) },
  ];
  if (cfg.usesAmount) {
    details.push({ label: 'Payment Mode', value: draft.paymentMode.trim() });
    details.push({ label: 'Cheque / Transaction No.', value: draft.reference.trim() });
  }

  const paragraphs = draft.body.split('\n').map((line) => line.trim()).filter(Boolean);

  return {
    title: cfg.title,
    subject: draft.subject.trim(),
    parties,
    details,
    totals: cfg.usesAmount ? [{ label: 'Amount', value: formatCurrency(amount), strong: true }] : [],
    bodyLabel: cfg.bodyLabel && paragraphs.length > 0 ? cfg.bodyLabel : null,
    paragraphs,
    signatureLabels: cfg.signatureLabels,
  };
}
