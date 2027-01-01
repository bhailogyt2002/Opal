import { todayStr } from '@/lib/format';
import { hasRichMarkup, plainTextToRichHtml, sanitizeRichHtml } from '@/lib/richText';

export type Bi = { en: string; ar: string };
export type QuoteKind = 'quotation' | 'invoice' | 'agreement';
export type PricingMode = 'lump_sum' | 'itemized';
export type MaterialStatus = 'with' | 'without' | 'client';
export type Unit = 'sqm' | 'mt' | 'pcs';

export type QuoteItem = {
  id: string;
  name: Bi;
  unit: Unit;
  qty: string;
  rate: string;
};

export type QuoteSection = { id: string; name: Bi; items: QuoteItem[] };

export type QuoteAdvance = { id: string; label: Bi; amount: string };

export type QuoteDocument = {
  kind: QuoteKind;
  pricing: PricingMode;
  number: string;
  date: string;
  validity: string;
  client: Bi;
  project: Bi;
  scope: Bi;
  materialStatus: MaterialStatus;
  materialNote: Bi;
  lumpSum: string;
  sections: QuoteSection[];
  advances: QuoteAdvance[];
  taxPercent: string;
  terms: Bi;
  discountType?: 'amount' | 'percent';
  discountValue?: string;
  showScope?: boolean;
  showMaterial?: boolean;
  showAdvances?: boolean;
  showTerms?: boolean;
};

export const emptyBi = (): Bi => ({ en: '', ar: '' });

export const bilingualLabel = (bi: Bi): string => `${bi.en} / ${bi.ar}`;

/* Saved scope/note/terms values keep their bold, highlights and line breaks.
   Old records stored plain text, which is restored as line-break HTML. */
export function sanitizeBi(bi: Bi): Bi {
  return { en: sanitizeRichHtml(bi.en), ar: sanitizeRichHtml(bi.ar) };
}

export function normalizeBi(bi: Bi): Bi {
  return {
    en: hasRichMarkup(bi.en) ? bi.en : plainTextToRichHtml(bi.en),
    ar: hasRichMarkup(bi.ar) ? bi.ar : plainTextToRichHtml(bi.ar),
  };
}

const RICH_BI_KEYS = ['scope', 'materialNote', 'terms'] as const;

export function normalizeQuoteDocument(doc: QuoteDocument): QuoteDocument {
  const next = { ...doc };
  for (const key of RICH_BI_KEYS) next[key] = normalizeBi(next[key]);
  /* Records saved before the discount field and section toggles existed. */
  next.discountType ??= 'amount';
  next.discountValue ??= '0';
  next.showScope ??= true;
  next.showMaterial ??= true;
  next.showAdvances ??= true;
  next.showTerms ??= true;
  return next;
}

export function sanitizeQuoteDocument(doc: QuoteDocument): QuoteDocument {
  const next = { ...doc };
  for (const key of RICH_BI_KEYS) next[key] = sanitizeBi(next[key]);
  return next;
}

export const UNITS: Unit[] = ['sqm', 'mt', 'pcs'];
export const MATERIAL_STATUSES: MaterialStatus[] = ['with', 'without', 'client'];

export const QUOTE_KIND_NAMES: Record<QuoteKind, Bi> = {
  quotation: { en: 'Quotation', ar: 'عرض سعر' },
  invoice: { en: 'Invoice', ar: 'فاتورة' },
  agreement: { en: 'Agreement', ar: 'اتفاقية' },
};

export const PRICING_LABELS: Record<PricingMode, Bi> = {
  lump_sum: { en: 'Type A: Lump Sum', ar: 'النوع أ: مبلغ مقطوع' },
  itemized: { en: 'Type B: Itemized', ar: 'النوع ب: بنود تفصيلية' },
};

export const UNIT_LABELS: Record<Unit, Bi> = {
  sqm: { en: 'Meter Square (m²)', ar: 'متر مربع' },
  mt: { en: 'Linear Meter (m.t.)', ar: 'متر طولي' },
  pcs: { en: 'Pieces (pcs)', ar: 'قطع' },
};

export const MATERIAL_LABELS: Record<MaterialStatus, Bi> = {
  with: { en: 'With Material', ar: 'شامل المواد' },
  without: { en: 'Without Material', ar: 'بدون مواد' },
  client: { en: 'Client-specified Material', ar: 'مواد يحددها العميل' },
};

export const QUOTE_TITLES: Record<QuoteKind, Bi> = {
  quotation: { en: 'QUOTATION', ar: 'عرض سعر' },
  invoice: { en: 'INVOICE', ar: 'فاتورة' },
  agreement: { en: 'AGREEMENT', ar: 'اتفاقية' },
};

export const QUOTE_NUMBER_LABELS: Record<QuoteKind, Bi> = {
  quotation: { en: 'Quotation No.', ar: 'رقم العرض' },
  invoice: { en: 'Invoice No.', ar: 'رقم الفاتورة' },
  agreement: { en: 'Agreement No.', ar: 'رقم الاتفاقية' },
};

export const QUOTE_VALIDITY_LABELS: Record<QuoteKind, Bi> = {
  quotation: { en: 'Valid Until', ar: 'صالح حتى' },
  invoice: { en: 'Due Date', ar: 'تاريخ الاستحقاق' },
  agreement: { en: 'Effective Date', ar: 'تاريخ السريان' },
};

export const QUOTE_LABELS = {
  date: { en: 'Date', ar: 'التاريخ' },
  client: { en: 'Client', ar: 'العميل' },
  project: { en: 'Project', ar: 'المشروع' },
  scope: { en: 'Scope of Work', ar: 'نطاق العمل' },
  material: { en: 'Material', ar: 'المواد' },
  price: { en: 'Total Price', ar: 'السعر الإجمالي' },
  item: { en: 'Item', ar: 'البند' },
  unit: { en: 'Unit', ar: 'الوحدة' },
  qty: { en: 'Measure', ar: 'الكمية (ألكيمياء)' },
  rate: { en: 'Rate', ar: 'سعر الوحدة' },
  amount: { en: 'Amount', ar: 'المبلغ' },
  subtotal: { en: 'Subtotal', ar: 'المجموع الفرعي' },
  total: { en: 'Grand Total', ar: 'الإجمالي' },
  advances: { en: 'Advance Payments', ar: 'الدفعات المقدمة' },
  balance: { en: 'Balance Due', ar: 'الرصيد المستحق' },
  terms: { en: 'Terms & Conditions', ar: 'الشروط والأحكام' },
  authorized: { en: 'Authorized Signatory', ar: 'المفوض بالتوقيع' },
  clientSignature: { en: 'Client Signature', ar: 'توقيع العميل' },
  clientName: { en: 'Client Name', ar: 'اسم العميل' },
  section: { en: 'Section', ar: 'القسم' },
  addSection: { en: 'Add section', ar: 'إضافة قسم' },
  addItem: { en: 'Add item', ar: 'إضافة بند' },
  addAdvance: { en: 'Add advance', ar: 'إضافة دفعة' },
  advanceLabel: { en: 'Advance Description', ar: 'وصف الدفعة' },
  sectionTotal: { en: 'Section Total', ar: 'إجمالي القسم' },
  tax: { en: 'VAT', ar: 'ضريبة القيمة المضافة' },
  discount: { en: 'Discount', ar: 'الخصم' },
  materialDetails: { en: 'Material Details', ar: 'تفاصيل المواد' },
} satisfies Record<string, Bi>;

export function newQuoteId(): string {
  return crypto.randomUUID();
}

export function newQuoteItem(): QuoteItem {
  return { id: newQuoteId(), name: emptyBi(), unit: 'sqm', qty: '', rate: '' };
}

export function newQuoteSection(): QuoteSection {
  return { id: newQuoteId(), name: emptyBi(), items: [newQuoteItem()] };
}

export function newQuoteAdvance(): QuoteAdvance {
  return { id: newQuoteId(), label: emptyBi(), amount: '' };
}

export function createQuoteDocument(kind: QuoteKind): QuoteDocument {
  return {
    kind,
    pricing: 'itemized',
    number: '',
    date: todayStr(),
    validity: '',
    client: emptyBi(),
    project: emptyBi(),
    scope: emptyBi(),
    materialStatus: 'with',
    materialNote: emptyBi(),
    lumpSum: '',
    sections: [newQuoteSection()],
    advances: [],
    taxPercent: '0',
    terms: emptyBi(),
    discountType: 'amount',
    discountValue: '0',
    showScope: true,
    showMaterial: true,
    showAdvances: true,
    showTerms: true,
  };
}

export function hasText(bi: Bi): boolean {
  return bi.en.trim() !== '' || bi.ar.trim() !== '';
}

export function num(value: string): number {
  return Number(value) || 0;
}

export function formatAmount(value: number): string {
  return value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function hasMeasure(item: QuoteItem): boolean {
  return num(item.qty) > 0;
}

export function itemTotal(item: QuoteItem): number {
  return hasMeasure(item) ? num(item.qty) * num(item.rate) : 0;
}

export function visibleSections(doc: QuoteDocument): QuoteSection[] {
  return doc.sections
    .map((section) => ({ ...section, items: section.items.filter((item) => hasText(item.name)) }))
    .filter((section) => section.items.length > 0);
}

export function computeQuoteTotals(doc: QuoteDocument) {
  const sections = visibleSections(doc);
  const sectionTotals = Object.fromEntries(
    sections.map((section) => [section.id, section.items.reduce((sum, item) => sum + itemTotal(item), 0)]),
  );
  const subtotal =
    doc.pricing === 'lump_sum'
      ? num(doc.lumpSum)
      : sections.reduce((sum, section) => sum + sectionTotals[section.id], 0);
  const discountRaw =
    (doc.discountType ?? 'amount') === 'percent'
      ? (subtotal * num(doc.discountValue ?? '0')) / 100
      : num(doc.discountValue ?? '0');
  const discountAmount = Math.min(Math.max(discountRaw, 0), subtotal);
  const taxable = subtotal - discountAmount;
  const tax = (taxable * num(doc.taxPercent)) / 100;
  const total = taxable + tax;
  const advancesTotal = doc.advances.reduce((sum, advance) => sum + num(advance.amount), 0);
  return {
    sections,
    sectionTotals,
    subtotal,
    discountAmount,
    tax,
    total,
    advancesTotal,
    balance: total - advancesTotal,
  };
}

