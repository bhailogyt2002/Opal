import { isoToDisplayDate } from '@/lib/format';
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HorizontalPositionRelativeFrom,
  ImageRun,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  TextWrappingType,
  VerticalPositionRelativeFrom,
  WidthType,
} from 'docx';
import { dataUrlToBytes, fitAssetMm, slotsForPages, type AssetSlot, type DocumentAssets } from '@/lib/voucherAssets';
import { PAGE_LAYOUT, type QuoteLetterheads } from '@/lib/quoteHtml';
import { richIsEmpty, richToLines, type RichRun } from '@/lib/richText';
import {
  computeQuoteTotals,
  formatAmount,
  hasMeasure,
  hasText,
  itemTotal,
  MATERIAL_LABELS,
  QUOTE_LABELS,
  QUOTE_NUMBER_LABELS,
  QUOTE_TITLES,
  QUOTE_VALIDITY_LABELS,
  UNIT_LABELS,
  type Bi,
  type QuoteDocument,
} from '@/lib/quoteDocument';

const MM_TO_PX = 3.78;
const A4_PX = { width: 794, height: 1123 };
const NO_BORDER = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
const NO_BORDERS = {
  top: NO_BORDER,
  bottom: NO_BORDER,
  left: NO_BORDER,
  right: NO_BORDER,
  insideHorizontal: NO_BORDER,
  insideVertical: NO_BORDER,
};
const PLACEMENTS = ['left', 'center', 'right'] as const;

type Align = (typeof AlignmentType)[keyof typeof AlignmentType];
type TextOptions = { bold?: boolean; size?: number; color?: string; align?: Align; after?: number };

function richRun(run: RichRun, rtl: boolean, options: TextOptions): TextRun {
  return new TextRun({
    text: run.text,
    bold: run.bold || options.bold,
    italics: run.italic,
    underline: run.underline ? {} : undefined,
    size: run.sizePt ? run.sizePt * 2 : options.size,
    color: options.color,
    shading: run.highlight ? { type: ShadingType.CLEAR, fill: run.highlight, color: 'auto' } : undefined,
    rightToLeft: rtl,
  });
}

function richParagraphs(value: string, rtl: boolean, options: TextOptions): Paragraph[] {
  return richToLines(value).map(
    (line) =>
      new Paragraph({
        bidirectional: rtl,
        alignment: rtl ? AlignmentType.RIGHT : options.align,
        spacing: { after: options.after ?? 60 },
        children:
          line.length > 0 ? line.map((run) => richRun(run, rtl, options)) : [new TextRun({ text: '', size: options.size })],
      }),
  );
}

function bilingualParagraphs(bi: Bi, options: TextOptions = {}): Paragraph[] {
  return [
    ...(richIsEmpty(bi.en) ? [] : richParagraphs(bi.en, false, options)),
    ...(richIsEmpty(bi.ar) ? [] : richParagraphs(bi.ar, true, options)),
  ];
}

function cellContent(paragraphs: Paragraph[]): Paragraph[] {
  return paragraphs.length > 0 ? paragraphs : [new Paragraph({})];
}

function plainParagraph(text: string, options: TextOptions = {}): Paragraph {
  return new Paragraph({
    alignment: options.align,
    spacing: { after: options.after ?? 60 },
    children: [new TextRun({ text, bold: options.bold, size: options.size, color: options.color })],
  });
}

function letterheadImage(letterhead: string): ImageRun {
  const type = letterhead.startsWith('data:image/png') ? 'png' : 'jpg';
  return new ImageRun({
    type,
    data: dataUrlToBytes(letterhead),
    transformation: { width: A4_PX.width, height: A4_PX.height },
    floating: {
      horizontalPosition: { relative: HorizontalPositionRelativeFrom.PAGE, offset: 0 },
      verticalPosition: { relative: VerticalPositionRelativeFrom.PAGE, offset: 0 },
      behindDocument: true,
      allowOverlap: true,
      wrap: { type: TextWrappingType.NONE },
    },
  });
}

function sectionHeading(bi: Bi): Paragraph[] {
  return bilingualParagraphs(bi, { bold: true, size: 21, color: '0F172A', after: 60 });
}

function partiesTable(doc: QuoteDocument): Table {
  const meta = [
    { label: QUOTE_NUMBER_LABELS[doc.kind].en, value: doc.number },
    { label: QUOTE_LABELS.date.en, value: isoToDisplayDate(doc.date) },
    { label: QUOTE_VALIDITY_LABELS[doc.kind].en, value: isoToDisplayDate(doc.validity) },
  ].filter((row) => row.value);
  const left = [
    ...sectionHeading(QUOTE_LABELS.client),
    ...bilingualParagraphs(doc.client, { size: 20, after: 120 }),
    ...sectionHeading(QUOTE_LABELS.project),
    ...bilingualParagraphs(doc.project, { size: 20, after: 60 }),
  ];
  const right = meta.map((row) => plainParagraph(`${row.label}: ${row.value}`, { size: 19, align: AlignmentType.RIGHT, after: 80 }));
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: NO_BORDERS,
    rows: [
      new TableRow({
        children: [
          new TableCell({ width: { size: 55, type: WidthType.PERCENTAGE }, borders: NO_BORDERS, children: cellContent(left) }),
          new TableCell({ width: { size: 45, type: WidthType.PERCENTAGE }, borders: NO_BORDERS, children: cellContent(right) }),
        ],
      }),
    ],
  });
}

function headerCell(children: Paragraph[]): TableCell {
  return new TableCell({
    shading: { type: ShadingType.CLEAR, fill: '1E293B', color: 'auto' },
    children: cellContent(children),
  });
}

function itemsTable(doc: QuoteDocument): Table {
  const totals = computeQuoteTotals(doc);
  const center = AlignmentType.CENTER;
  const right = AlignmentType.RIGHT;
  const header = new TableRow({
    tableHeader: true,
    children: [
      headerCell([plainParagraph('#', { bold: true, size: 17, color: 'FFFFFF', align: center })]),
      headerCell(bilingualParagraphs(QUOTE_LABELS.item, { bold: true, size: 17, color: 'FFFFFF' })),
      headerCell(bilingualParagraphs(QUOTE_LABELS.unit, { bold: true, size: 17, color: 'FFFFFF', align: center })),
      headerCell(bilingualParagraphs(QUOTE_LABELS.qty, { bold: true, size: 17, color: 'FFFFFF', align: right })),
      headerCell(bilingualParagraphs(QUOTE_LABELS.rate, { bold: true, size: 17, color: 'FFFFFF', align: right })),
      headerCell(bilingualParagraphs(QUOTE_LABELS.amount, { bold: true, size: 17, color: 'FFFFFF', align: right })),
    ],
  });

  const rows = totals.sections.flatMap((section) => {
    const sectionRow = new TableRow({
      children: [
        new TableCell({
          columnSpan: 5,
          shading: { type: ShadingType.CLEAR, fill: 'F1F5F9', color: 'auto' },
          children: cellContent(bilingualParagraphs(section.name, { bold: true, size: 19 })),
        }),
        new TableCell({
          shading: { type: ShadingType.CLEAR, fill: 'F1F5F9', color: 'auto' },
          children: [plainParagraph(formatAmount(totals.sectionTotals[section.id]), { bold: true, size: 19, align: right })],
        }),
      ],
    });
    const itemRows = section.items.map(
      (item, index) =>
        new TableRow({
          children: [
            new TableCell({ children: [plainParagraph(String(index + 1), { size: 18, align: center })] }),
            new TableCell({ children: cellContent(bilingualParagraphs(item.name, { size: 18 })) }),
            new TableCell({ children: cellContent(bilingualParagraphs(UNIT_LABELS[item.unit], { size: 18, align: center })) }),
            new TableCell({ children: [plainParagraph(hasMeasure(item) ? item.qty : '—', { size: 18, align: right })] }),
            new TableCell({ children: [plainParagraph(formatAmount(Number(item.rate) || 0), { size: 18, align: right })] }),
            new TableCell({ children: [plainParagraph(hasMeasure(item) ? formatAmount(itemTotal(item)) : '—', { size: 18, align: right })] }),
          ],
        }),
    );
    return [sectionRow, ...itemRows];
  });

  return new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [header, ...rows] });
}

function materialParagraphs(doc: QuoteDocument): Paragraph[] {
  if (!(doc.showMaterial ?? true)) return [];
  const paragraphs = [
    ...sectionHeading(QUOTE_LABELS.material),
    ...bilingualParagraphs(MATERIAL_LABELS[doc.materialStatus], { size: 19, bold: true }),
  ];
  if (hasText(doc.materialNote)) paragraphs.push(...bilingualParagraphs(doc.materialNote, { size: 19 }));
  return paragraphs;
}

function summaryParagraphs(doc: QuoteDocument): Paragraph[] {
  const totals = computeQuoteTotals(doc);
  const row = (text: string, options: TextOptions = {}) => plainParagraph(text, { align: AlignmentType.RIGHT, after: 40, ...options });
  const paragraphs = [
    row(`${doc.pricing === 'lump_sum' ? QUOTE_LABELS.price.en : QUOTE_LABELS.subtotal.en}: AED ${formatAmount(totals.subtotal)}`, { size: 19 }),
  ];
  if (totals.discountAmount > 0) {
    paragraphs.push(row(`Discount: - AED ${formatAmount(totals.discountAmount)}`, { size: 19 }));
  }
  if (totals.tax > 0) {
    paragraphs.push(row(`Tax (${doc.taxPercent || '0'}%): AED ${formatAmount(totals.tax)}`, { size: 19 }));
  }
  paragraphs.push(row(`${QUOTE_LABELS.total.en}: AED ${formatAmount(totals.total)}`, { size: 23, bold: true, after: 120 }));
  if ((doc.showAdvances ?? true) && doc.advances.length > 0) {
    paragraphs.push(row(QUOTE_LABELS.advances.en, { size: 19, bold: true }));
    doc.advances.forEach((advance) => {
      const label = advance.label.en.trim() || advance.label.ar.trim();
      paragraphs.push(row(`${label ? `${label}: ` : ''}- AED ${formatAmount(Number(advance.amount) || 0)}`, { size: 19 }));
    });
    paragraphs.push(row(`${QUOTE_LABELS.balance.en}: AED ${formatAmount(totals.balance)}`, { size: 23, bold: true }));
  }
  return paragraphs;
}

function slotParagraph(slot: AssetSlot, align: Align): Paragraph {
  const { widthMm, heightMm } = fitAssetMm(slot);
  return new Paragraph({
    alignment: align,
    children: [
      new ImageRun({
        type: 'png',
        data: dataUrlToBytes(slot.dataUrl),
        transformation: { width: Math.round(widthMm * MM_TO_PX), height: Math.round(heightMm * MM_TO_PX) },
      }),
    ],
  });
}

function imageCells(slots: AssetSlot[]): TableCell[] {
  return PLACEMENTS.map((placement) => {
    const matching = slots.filter((slot) => slot.placement === placement);
    const align = placement === 'left' ? AlignmentType.LEFT : placement === 'center' ? AlignmentType.CENTER : AlignmentType.RIGHT;
    return new TableCell({
      borders: NO_BORDERS,
      children: matching.length ? matching.map((slot) => slotParagraph(slot, align)) : [new Paragraph({})],
    });
  });
}

function everyPageFooter(assets: DocumentAssets): Footer | undefined {
  const slots = slotsForPages(assets, 'every');
  if (slots.length === 0) return undefined;
  return new Footer({
    children: [
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: NO_BORDERS,
        rows: [new TableRow({ children: imageCells(slots) })],
      }),
    ],
  });
}

function signatureFooter(assets: DocumentAssets): Table {
  const labelCell = (bi: Bi) =>
    new TableCell({
      borders: { ...NO_BORDERS, top: { style: BorderStyle.SINGLE, size: 6, color: '94A3B8' } },
      children: cellContent(bilingualParagraphs(bi, { size: 17, color: '334155', align: AlignmentType.CENTER, after: 0 })),
    });
  const blankCell = () => new TableCell({ borders: NO_BORDERS, children: [new Paragraph({})] });
  const companyImages = [assets.signature, assets.stamp]
    .filter((slot): slot is AssetSlot => slot !== null && slot.pages === 'last')
    .map((slot) => slotParagraph(slot, AlignmentType.RIGHT));
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: NO_BORDERS,
    rows: [
      new TableRow({ children: [blankCell(), new TableCell({ borders: NO_BORDERS, children: cellContent(companyImages) })] }),
      new TableRow({ children: [labelCell(QUOTE_LABELS.clientSignature), labelCell(QUOTE_LABELS.authorized)] }),
      new TableRow({ children: [labelCell(QUOTE_LABELS.clientName), blankCell()] }),
    ],
  });
}

const mmToTwips = (mm: number) => Math.round(mm * 56.6929);

export async function buildQuoteDocx(doc: QuoteDocument, letterheads: QuoteLetterheads, assets: DocumentAssets): Promise<Blob> {
  const title = QUOTE_TITLES[doc.kind];
  const body: (Paragraph | Table)[] = [
    ...bilingualParagraphs(title, { bold: true, size: 36, color: '0F172A', after: 200 }),
    partiesTable(doc),
    plainParagraph('', { after: 120 }),
  ];

  if (doc.pricing === 'lump_sum') {
    if ((doc.showScope ?? true) && hasText(doc.scope)) {
      body.push(...sectionHeading(QUOTE_LABELS.scope), ...bilingualParagraphs(doc.scope, { size: 19 }));
    }
    body.push(...materialParagraphs(doc));
  } else {
    body.push(itemsTable(doc), ...materialParagraphs(doc));
  }

  body.push(plainParagraph('', { after: 160 }), ...summaryParagraphs(doc));

  if ((doc.showTerms ?? true) && hasText(doc.terms)) {
    body.push(...sectionHeading(QUOTE_LABELS.terms), ...bilingualParagraphs(doc.terms, { size: 19 }));
  }

  body.push(plainParagraph('', { after: 360 }), signatureFooter(assets));

  const headerFor = (image: string) => new Header({ children: [new Paragraph({ children: [letterheadImage(image)] })] });
  const hasHeader = letterheads.first !== null || letterheads.next !== null;
  const footer = everyPageFooter(assets);

  const document = new Document({
    sections: [
      {
        properties: {
          titlePage: true,
          page: {
            size: { width: 11906, height: 16838 },
            margin: hasHeader
              ? { top: mmToTwips(PAGE_LAYOUT.headerTopMm), bottom: mmToTwips(PAGE_LAYOUT.plainBottomMm), left: 1020, right: 1020 }
              : { top: mmToTwips(PAGE_LAYOUT.plainTopMm), bottom: mmToTwips(PAGE_LAYOUT.plainBottomMm), left: 1020, right: 1020 },
          },
        },
        headers: {
          ...(letterheads.first ? { first: headerFor(letterheads.first) } : {}),
          ...(letterheads.next ? { default: headerFor(letterheads.next) } : {}),
        },
        footers: footer ? { first: footer, default: footer } : undefined,
        children: body,
      },
    ],
  });
  return Packer.toBlob(document);
}
