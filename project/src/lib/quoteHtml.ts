import { fitAssetMm, slotsForPages, type AssetPlacement, type AssetSlot, type DocumentAssets } from '@/lib/voucherAssets';
import { isoToDisplayDate } from '@/lib/format';
import { richIsEmpty, richToLines, type RichRun } from '@/lib/richText';
import { paginateScript } from '@/lib/quotePaginator';
import {
  computeQuoteTotals,
  formatAmount,
  hasText,
  hasMeasure,
  itemTotal,
  num,
  MATERIAL_LABELS,
  QUOTE_LABELS,
  QUOTE_NUMBER_LABELS,
  QUOTE_TITLES,
  QUOTE_VALIDITY_LABELS,
  UNIT_LABELS,
  type Bi,
  type MaterialStatus,
  type QuoteDocument,
} from '@/lib/quoteDocument';

export type QuoteLetterheads = { first: string | null; next: string | null };

export type InvoiceVoucherDeduction = {
  id: string;
  voucher_no?: string;
  voucher_date?: string;
  amount: number;
  currency?: string;
  notes?: string | null;
};

type QuoteDocWithInvoiceExtras = QuoteDocument & {
  hideMaterialSection?: boolean;
  invoiceMode?: 'full' | 'detail';
  receivedDeductions?: InvoiceVoucherDeduction[];
  signature_data?: string | null;
  signer_name?: string | null;
  signer_stamp?: string | null;
  signed_at?: string | null;
  signed_status?: string | null;
};

export type ClientSignature = {
  signerName: string;
  signatureDataUrl: string;
  stampDataUrl: string | null;
  signedAt: string;
};

export function clientSignatureOf(doc: QuoteDocument): ClientSignature | null {
  const ext = doc as QuoteDocWithInvoiceExtras;
  if (!ext.signature_data || ext.signed_status !== 'signed') return null;
  return {
    signerName: ext.signer_name || '',
    signatureDataUrl: ext.signature_data,
    stampDataUrl: ext.signer_stamp || null,
    signedAt: ext.signed_at || '',
  };
}

export const PAGE_LAYOUT = {
  headerTopMm: 62,
  nextHeaderTopMm: 28,
  plainTopMm: 14,
  plainBottomMm: 16,
  bandBottomMm: 8,
  bandGapMm: 4,
} as const;

const PLACEMENTS: AssetPlacement[] = ['left', 'center', 'right'];

const HTML_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
}

function richRunHtml(run: RichRun): string {
  const css = [
    run.bold ? 'font-weight:700' : '',
    run.italic ? 'font-style:italic' : '',
    run.underline ? 'text-decoration:underline' : '',
    run.sizePt ? `font-size:${run.sizePt}pt` : '',
    run.highlight ? `background-color:#${run.highlight}` : '',
  ]
    .filter(Boolean)
    .join(';');
  const text = escapeHtml(run.text);
  return css ? `<span style="${css}">${text}</span>` : text;
}

function richHtml(value: string): string {
  return richToLines(value)
    .map((line) => line.map(richRunHtml).join(''))
    .join('<br>');
}

function stacked(bi: Bi, className = ''): string {
  const parts: string[] = [];
  if (!richIsEmpty(bi.en)) parts.push(`<div class="en" dir="ltr">${richHtml(bi.en)}</div>`);
  if (!richIsEmpty(bi.ar)) parts.push(`<div class="ar" dir="rtl">${richHtml(bi.ar)}</div>`);
  return parts.length ? `<div class="${className}">${parts.join('')}</div>` : '';
}

function inline(bi: Bi): string {
  return `<span class="en" dir="ltr">${escapeHtml(bi.en)}</span> <span class="ar" dir="rtl">${escapeHtml(bi.ar)}</span>`;
}

function badge(status: MaterialStatus): string {
  return `<span class="badge m-${status}">${inline(MATERIAL_LABELS[status])}</span>`;
}

function assetImage(slot: AssetSlot, compact = false): string {
  const fitted = fitAssetMm(slot);
  const maxW = compact ? 28 : 42;
  const maxH = compact ? 14 : 22;
  const scale = Math.min(1, maxW / Math.max(1, fitted.widthMm), maxH / Math.max(1, fitted.heightMm));
  const w = Math.max(8, Number((fitted.widthMm * scale).toFixed(2)));
  const h = Math.max(6, Number((fitted.heightMm * scale).toFixed(2)));
  return `<img src="${slot.dataUrl}" alt="" style="width:${w}mm;height:${h}mm;object-fit:contain">`;
}

function assetCells(slots: AssetSlot[]): string {
  return PLACEMENTS.map((placement) => {
    const images = slots
      .filter((slot) => slot.placement === placement)
      .map((slot) => assetImage(slot, false))
      .join('');
    return `<div class="sig-cell ${placement}">${images}</div>`;
  }).join('');
}

function signatureBlock(doc: QuoteDocument, assets: DocumentAssets): string {
  const companyImages = [assets.signature, assets.stamp]
    .filter((slot): slot is AssetSlot => slot !== null && slot.pages === 'last')
    .map((slot) => assetImage(slot, true))
    .join('');
  const signature = clientSignatureOf(doc);
  const signedDate = signature?.signedAt ? isoToDisplayDate(signature.signedAt.slice(0, 10)) : '';
  return `
    <div class="sig-footer">
      <div class="sig-row">
        <div></div>
        <div class="sig-images">${companyImages}</div>
      </div>
      <div class="sig-row">
        <div class="sig-line">
          ${signature ? `<div class="client-ink"><img src="${signature.signatureDataUrl}" alt="Client signature"></div>` : ''}
          ${stacked(QUOTE_LABELS.clientSignature)}
        </div>
        <div class="sig-line">${stacked(QUOTE_LABELS.authorized)}</div>
      </div>
      <div class="sig-row">
        <div class="sig-line">
          ${signature && signature.signerName ? `<div class="client-ink-name">${escapeHtml(signature.signerName)}</div>` : ''}
          ${stacked(QUOTE_LABELS.clientName)}
          ${signedDate ? `<div class="client-ink-date">${escapeHtml(signedDate)}</div>` : ''}
        </div>
        <div></div>
      </div>
      ${signature?.stampDataUrl ? `<div class="client-stamp"><img src="${signature.stampDataUrl}" alt="Client stamp"></div>` : ''}
    </div>`;
}

function everyPageBand(assets: DocumentAssets): string {
  const slots = slotsForPages(assets, 'every');
  return slots.length ? `<div class="sig sig-band">${assetCells(slots)}</div>` : '';
}function itemsTable(sections: ReturnType<typeof computeQuoteTotals>['sections'], sectionTotals: Record<string, number>): string {
  const body = sections
    .map((section) => {
      const header = `<tr class="sec"><td colspan="5">${stacked(section.name)}</td><td class="num">${formatAmount(sectionTotals[section.id])}</td></tr>`;
      const rows = section.items
        .map(
          (item, index) => `<tr>
            <td class="c">${index + 1}</td>
            <td>${stacked(item.name)}</td>
            <td class="c">${stacked(UNIT_LABELS[item.unit])}</td>
            <td class="num">${hasMeasure(item) ? escapeHtml(item.qty) : '—'}</td>
            <td class="num">${formatAmount(Number(item.rate) || 0)}</td>
            <td class="num">${hasMeasure(item) ? formatAmount(itemTotal(item)) : '—'}</td>
          </tr>`,
        )
        .join('');
      return header + rows;
    })
    .join('');
  return `<table class="items">
    <thead><tr>
      <th class="c">#</th>
      <th>${stacked(QUOTE_LABELS.item)}</th>
      <th class="c">${stacked(QUOTE_LABELS.unit)}</th>
      <th class="num">${stacked(QUOTE_LABELS.qty)}</th>
      <th class="num">${stacked(QUOTE_LABELS.rate)}</th>
      <th class="num">${stacked(QUOTE_LABELS.amount)}</th>
    </tr></thead>
    <tbody>${body}</tbody>
  </table>`;
}

function summaryTable(doc: QuoteDocument): string {
  const ext = doc as QuoteDocWithInvoiceExtras;
  const totals = computeQuoteTotals(doc);
  const taxPercent = doc.taxPercent || '0';
  const rows: string[] = [
    `<tr><td>${inline(doc.pricing === 'lump_sum' ? QUOTE_LABELS.price : QUOTE_LABELS.subtotal)}</td><td class="num">AED ${formatAmount(totals.subtotal)}</td></tr>`,
  ];
  if (totals.discountAmount > 0) {
    const pct = (doc.discountType ?? 'amount') === 'percent' ? ` (${num(doc.discountValue ?? '0')}%)` : '';
    rows.push(
      `<tr><td>${inline({ en: `Discount${pct}`, ar: `الخصم${pct}` })}</td><td class="num">- AED ${formatAmount(totals.discountAmount)}</td></tr>`,
    );
  }
  if (totals.tax > 0) {
    rows.push(
      `<tr><td>${inline({ en: `Tax (${taxPercent}%)`, ar: `الضريبة (${taxPercent}%)` })}</td><td class="num">AED ${formatAmount(totals.tax)}</td></tr>`,
    );
  }
  rows.push(`<tr class="grand"><td>${inline(QUOTE_LABELS.total)}</td><td class="num">AED ${formatAmount(totals.total)}</td></tr>`);

  const isDetailInvoice =
    doc.kind === 'invoice' &&
    ext.invoiceMode === 'detail' &&
    Array.isArray(ext.receivedDeductions) &&
    ext.receivedDeductions.length > 0;

  if (isDetailInvoice) {
    const deductions = ext.receivedDeductions!;
    const receivedTotal = deductions.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
    rows.push(`<tr class="sub"><td colspan="2">${inline({ en: 'Received Vouchers', ar: 'سندات القبض المستلمة' })}</td></tr>`);
    deductions.forEach((item) => {
      const dateLabel = item.voucher_date ? isoToDisplayDate(item.voucher_date) : '';
      const refLabel = item.voucher_no ? ` · ${escapeHtml(item.voucher_no)}` : '';
      const label = `${dateLabel ? `${escapeHtml(dateLabel)}${refLabel}` : escapeHtml(item.voucher_no || 'Receipt')}`;
      rows.push(
        `<tr><td class="indent">${label}</td><td class="num">- AED ${formatAmount(Number(item.amount) || 0)}</td></tr>`,
      );
    });
    rows.push(
      `<tr class="sub"><td>${inline({ en: 'Total Received', ar: 'إجمالي المستلم' })}</td><td class="num">- AED ${formatAmount(receivedTotal)}</td></tr>`,
    );
    const finalBalance = Math.max(0, totals.total - receivedTotal);
    rows.push(
      `<tr class="balance"><td>${inline({ en: 'Subtotal / Balance Due', ar: 'المجموع الفرعي / المتبقي' })}</td><td class="num">AED ${formatAmount(finalBalance)}</td></tr>`,
    );
    return `<table class="summary">${rows.join('')}</table>`;
  }

  if ((doc.showAdvances ?? true) && doc.advances.length > 0) {
    rows.push(`<tr class="sub"><td colspan="2">${inline(QUOTE_LABELS.advances)}</td></tr>`);
    doc.advances
      .filter((advance) => hasText(advance.label) || advance.amount)
      .forEach((advance) => {
        rows.push(
          `<tr><td class="indent">${hasText(advance.label) ? inline(advance.label) : ''}</td><td class="num">- AED ${formatAmount(Number(advance.amount) || 0)}</td></tr>`,
        );
      });
    rows.push(`<tr class="balance"><td>${inline(QUOTE_LABELS.balance)}</td><td class="num">AED ${formatAmount(totals.balance)}</td></tr>`);
  }
  return `<table class="summary">${rows.join('')}</table>`;
}

function materialBlock(doc: QuoteDocument): string {
  const ext = doc as QuoteDocWithInvoiceExtras;
  if (doc.kind === 'invoice' || ext.hideMaterialSection || !(doc.showMaterial ?? true)) return '';
  return `<div class="mat-block">
    <div class="h">${stacked(QUOTE_LABELS.material)}</div>
    <div class="matrow">${badge(doc.materialStatus)}</div>
    ${hasText(doc.materialNote) ? stacked(doc.materialNote, 'para') : ''}
  </div>`;
}

function lumpSumBody(doc: QuoteDocument): string {
  const scope = (doc.showScope ?? true) && hasText(doc.scope) ? `<div class="h">${stacked(QUOTE_LABELS.scope)}</div>${stacked(doc.scope, 'para')}` : '';
  return `${scope}${materialBlock(doc)}`;
}function buildStyles(): string {
  return `
    @page { size: A4; margin: 0; }
    *, *::before, *::after { box-sizing: border-box; }
    body {
      margin: 0;
      color: #0f172a;
      font-family: "Noto Sans", "Segoe UI", Tahoma, Arial, sans-serif;
      font-size: 9.5pt;
      line-height: 1.42;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    #flow { display: none; }
    @media screen {
      body { background: #cbd5e1; padding: 8mm 0; }
      .page { box-shadow: 0 1px 4px rgba(15, 23, 42, 0.25); }
    }
    @media print {
      body { background: none; padding: 0; }
      /* section.page out-specifies the base .page rule below, so these print
         overrides actually win: zero vertical margins (any gap drifts every
         later page into the header/footer), no internal page splits, and a
         hair under A4 height so rounding never emits blank sheets. */
      section.page { break-after: page; break-inside: avoid; page-break-inside: avoid; margin: 0 auto; height: 296.9mm; }
      section.page:last-child { break-after: auto; }
    }
    .page { position: relative; width: 210mm; height: 297mm; overflow: hidden; background: #ffffff; margin: 0 auto 8mm; }
    .page-bg { position: absolute; inset: 0; z-index: 0; background-size: 210mm 297mm; background-repeat: no-repeat; background-position: 0 0; }
    .page-body { position: absolute; left: 16mm; right: 16mm; z-index: 1; }
    .band { position: absolute; left: 16mm; right: 16mm; bottom: ${PAGE_LAYOUT.bandBottomMm}mm; z-index: 2; }
    .en { font-weight: 400; unicode-bidi: isolate; }
    .ar { font-family: "Noto Sans Arabic", Tahoma, Arial, sans-serif; text-align: right; line-height: 1.6; unicode-bidi: isolate; }
    .head { display: flex; justify-content: space-between; align-items: flex-start; gap: 6mm; }
    .title .en { font-size: 19pt; font-weight: 700; letter-spacing: 0.08em; }
    .title .ar { font-size: 14pt; font-weight: 700; color: #b45309; }
    .meta { font-size: 8.8pt; min-width: 70mm; }
    .meta .mrow { display: flex; justify-content: space-between; align-items: baseline; gap: 4mm; padding: 1mm 0; border-bottom: 1px solid #e2e8f0; }
    .meta .mv { font-weight: 600; white-space: nowrap; }
    .parties { display: grid; grid-template-columns: 1fr 1fr; gap: 6mm; margin: 4mm 0; padding: 2.8mm 0; border-top: 1px solid #e2e8f0; border-bottom: 1px solid #e2e8f0; }
    .cap { font-size: 7.8pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #64748b; margin-bottom: 0.8mm; }
    .cap .ar { font-size: 8.5pt; text-transform: none; letter-spacing: 0; }
    .val { font-size: 10pt; font-weight: 600; }
    .h { margin-top: 3.5mm; margin-bottom: 1.2mm; font-weight: 700; font-size: 10pt; }
    .h .ar { font-size: 9.5pt; }
    .para { font-size: 9pt; margin-bottom: 1mm; }
    .matrow { margin-bottom: 1.2mm; }
    .badge { display: inline-block; padding: 0.5mm 2.2mm; border-radius: 999px; font-size: 7.5pt; font-weight: 600; line-height: 1.35; }
    .badge .ar { display: inline; font-size: 7.5pt; line-height: 1.35; text-align: left; }
    .m-with { background: #d1fae5; color: #065f46; }
    .m-without { background: #fef3c7; color: #78350f; }
    .m-client { background: #e0f2fe; color: #075985; }
    table { width: 100%; border-collapse: collapse; }
    .items { margin-top: 3mm; table-layout: fixed; }
    .items th { background: #1e293b; color: #ffffff; font-size: 7.8pt; font-weight: 700; padding: 1.6mm 1.5mm; text-align: left; vertical-align: top; line-height: 1.3; }
    .items th .ar { text-align: left; font-size: 7.8pt; line-height: 1.35; }
    .items th.num .ar { text-align: right; }
    .items th.c .ar { text-align: center; }
    .items td { padding: 1.5mm 1.5mm; border-bottom: 1px solid #e2e8f0; vertical-align: top; font-size: 8.8pt; overflow-wrap: break-word; }
    .items thead { display: table-header-group; }
    .items tr { break-inside: avoid; page-break-inside: avoid; }
    .items .sec td { background: #f1f5f9; font-weight: 700; border-bottom: 1px solid #cbd5e1; }
    .items .sec .ar { font-size: 8.8pt; }
    .num { text-align: right; white-space: nowrap; }
    .c { text-align: center; }
    .summary { width: 90mm; margin-left: auto; margin-top: 4mm; }
    .summary td { padding: 1.3mm 2mm; font-size: 9pt; border-bottom: 1px solid #e2e8f0; }
    .summary .sub td { font-weight: 700; border-bottom: none; padding-top: 2.2mm; }
    .summary .indent { padding-left: 6mm; }
    .summary .grand td { font-size: 10.5pt; font-weight: 700; border-top: 1.5px solid #0f172a; border-bottom: none; padding-top: 1.8mm; }
    .summary .balance td { background: #fef3c7; font-weight: 700; border-bottom: none; }
    .sig { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6mm; margin-top: 6mm; min-height: 20mm; }
    .sig-band { margin-top: 0; min-height: 0; }
    .sig-cell { display: flex; flex-direction: column; justify-content: flex-end; gap: 2mm; }
    .sig-cell.left { align-items: flex-start; }
    .sig-cell.center { align-items: center; }
    .sig-cell.right { align-items: flex-end; }
    .sig-cell img { display: block; }
    .sig-footer { display: flex; flex-direction: column; gap: 1.5mm; margin-top: 6mm; }
    .sig-row { display: grid; grid-template-columns: 1fr 1fr; gap: 8mm; align-items: end; }
    .sig-images { display: flex; flex-direction: row; align-items: flex-end; justify-content: center; gap: 3mm; min-height: 15mm; padding-bottom: 0.5mm; }
    .sig-images img { display: block; max-width: 28mm !important; max-height: 14mm !important; }
    .sig-footer .sig-line { width: 100%; }
    .sig-line { border-top: 1px solid #94a3b8; padding-top: 1.5mm; text-align: center; font-size: 8.2pt; color: #334155; }
    .sig-line .ar { text-align: center; font-size: 8.2pt; }
    .client-ink img { display: block; margin: 0 auto 1mm; height: 10mm; max-width: 40mm; object-fit: contain; }
    .client-ink-name { font-weight: 700; font-size: 9pt; color: #0f172a; margin-bottom: 0.5mm; }
    .client-ink-date { font-size: 7.6pt; color: #64748b; }
    .client-stamp { display: flex; justify-content: flex-end; padding-top: 1mm; }
    .client-stamp img { display: block; height: 14mm; max-width: 30mm; object-fit: contain; opacity: 0.92; }
  `;
}export function renderQuoteHtml(doc: QuoteDocument, letterheads: QuoteLetterheads, assets: DocumentAssets): string {
  const totals = computeQuoteTotals(doc);
  const title = QUOTE_TITLES[doc.kind];
  const meta = [
    { label: QUOTE_NUMBER_LABELS[doc.kind], value: doc.number },
    { label: QUOTE_LABELS.date, value: isoToDisplayDate(doc.date) },
    { label: QUOTE_VALIDITY_LABELS[doc.kind], value: isoToDisplayDate(doc.validity) },
  ]
    .filter((row) => row.value)
    .map((row) => `<div class="mrow"><span>${inline(row.label)}</span><span class="mv">${escapeHtml(row.value)}</span></div>`)
    .join('');

  const pricingBody =
    doc.pricing === 'lump_sum' ? lumpSumBody(doc) : `${itemsTable(totals.sections, totals.sectionTotals)}${materialBlock(doc)}`;
  const terms = (doc.showTerms ?? true) && hasText(doc.terms)
    ? `<div class="terms"><div class="h">${stacked(QUOTE_LABELS.terms)}</div>${stacked(doc.terms, 'para')}</div>`
    : '';

  const everyPageSlots = slotsForPages(assets, 'every');
  const bandMm = everyPageSlots.length ? Math.max(...everyPageSlots.map((slot) => fitAssetMm(slot).heightMm)) : 0;
  const paginate = paginateScript({
    first: letterheads.first,
    next: letterheads.next,
    firstTopMm: letterheads.first ? PAGE_LAYOUT.headerTopMm : PAGE_LAYOUT.plainTopMm,
    nextTopMm: letterheads.next ? PAGE_LAYOUT.nextHeaderTopMm : PAGE_LAYOUT.plainTopMm,
    bottomMm: bandMm > 0 ? PAGE_LAYOUT.bandBottomMm + bandMm + PAGE_LAYOUT.bandGapMm : PAGE_LAYOUT.plainBottomMm,
    pageHeightMm: 297,
    bandHtml: everyPageBand(assets),
  });

  return `<!doctype html>
<html lang="en" dir="ltr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(`${title.en} ${doc.number}`.trim())}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link href="https://fonts.googleapis.com/css2?family=Noto+Sans:wght@400;600;700&family=Noto+Sans+Arabic:wght@400;600;700&display=swap" rel="stylesheet">
  <style>${buildStyles()}</style>
</head>
<body>
  <div id="flow">
    <header class="head">
      <div class="title">${stacked(title)}</div>
      <div class="meta">${meta}</div>
    </header>
    <section class="parties">
      <div><div class="cap">${stacked(QUOTE_LABELS.client)}</div><div class="val">${stacked(doc.client)}</div></div>
      <div><div class="cap">${stacked(QUOTE_LABELS.project)}</div><div class="val">${stacked(doc.project)}</div></div>
    </section>
    ${pricingBody}
    ${summaryTable(doc)}
    ${terms}
    ${signatureBlock(doc, assets)}
  </div>
  <div id="pages"></div>
  ${paginate}
</body>
</html>`;
}

const LAYOUT_TIMEOUT_MS = 8000;

export function printQuoteHtml(html: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:210mm;height:297mm;border:0;';

    const finish = (error?: Error) => {
      setTimeout(() => frame.remove(), 1000);
      if (error) reject(error);
      else resolve();
    };

    frame.onload = () => {
      const win = frame.contentWindow as (Window & { __quoteLayout?: 'done' | 'failed' }) | null;
      if (!win || win.location.href === 'about:blank') return;
      const started = Date.now();
      const check = () => {
        if (win.__quoteLayout === 'failed') return finish(new Error('Quote layout failed'));
        if (win.__quoteLayout === 'done') {
          try {
            win.focus();
            win.print();
            finish();
          } catch (err) {
            finish(err instanceof Error ? err : new Error('Print failed'));
          }
          return;
        }
        if (Date.now() - started > LAYOUT_TIMEOUT_MS) return finish(new Error('Quote layout timed out'));
        setTimeout(check, 50);
      };
      check();
    };

    frame.srcdoc = html;
    document.body.appendChild(frame);
  });
}