import {
  AlignmentType,
  BorderStyle,
  Document,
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
import { COMPANY_NAME, type Field, type VoucherModel } from '@/lib/voucherTypes';
import { dataUrlToBytes, fitAssetMm, type AssetPlacement, type AssetSlot, type DocumentAssets } from '@/lib/voucherAssets';
import { PAGE_LAYOUT } from '@/lib/quoteHtml';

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
const SIGNATURE_COLUMNS: AssetPlacement[] = ['left', 'center', 'right'];
const mmToTwips = (mm: number) => Math.round(mm * 56.6929);
const ALIGN_BY_PLACEMENT = {
  left: AlignmentType.LEFT,
  center: AlignmentType.CENTER,
  right: AlignmentType.RIGHT,
} as const;

type ParagraphOptions = {
  bold?: boolean;
  size?: number;
  color?: string;
  align?: (typeof AlignmentType)[keyof typeof AlignmentType];
  spacingAfter?: number;
};

function paragraph(text: string, options: ParagraphOptions = {}): Paragraph {
  return new Paragraph({
    alignment: options.align,
    spacing: { after: options.spacingAfter ?? 80 },
    children: [new TextRun({ text, bold: options.bold, size: options.size, color: options.color })],
  });
}

function fieldCell(fields: Field[]): TableCell {
  return new TableCell({
    width: { size: 50, type: WidthType.PERCENTAGE },
    borders: NO_BORDERS,
    children: fields.flatMap(({ label, value }) => [
      paragraph(label.toUpperCase(), { bold: true, size: 14, color: '64748B', spacingAfter: 0 }),
      paragraph(value || '-', { size: 20, color: '1E293B', spacingAfter: 160 }),
    ]),
  });
}

function headerCell(text: string, align: (typeof AlignmentType)[keyof typeof AlignmentType]): TableCell {
  return new TableCell({
    shading: { type: ShadingType.CLEAR, fill: '1E293B', color: 'auto' },
    children: [paragraph(text, { bold: true, size: 18, color: 'FFFFFF', align, spacingAfter: 0 })],
  });
}

function imageRun(slot: AssetSlot): ImageRun {
  const { widthMm, heightMm } = fitAssetMm(slot);
  return new ImageRun({
    type: 'png',
    data: dataUrlToBytes(slot.dataUrl),
    transformation: { width: Math.round(widthMm * MM_TO_PX), height: Math.round(heightMm * MM_TO_PX) },
  });
}

function signatureTable(labels: [string, string], assets: DocumentAssets): Table {
  const assetCells = SIGNATURE_COLUMNS.map((placement) => {
    const slots = [assets.stamp, assets.signature].filter(
      (slot): slot is AssetSlot => slot !== null && slot.placement === placement,
    );
    return new TableCell({
      borders: NO_BORDERS,
      children: slots.length
        ? slots.map((slot) => new Paragraph({ alignment: ALIGN_BY_PLACEMENT[placement], children: [imageRun(slot)] }))
        : [new Paragraph({})],
    });
  });
  const lineCell = (label: string) =>
    new TableCell({
      borders: {
        ...NO_BORDERS,
        top: { style: BorderStyle.SINGLE, size: 6, color: '94A3B8' },
      },
      children: [paragraph(label, { size: 17, color: '64748B', align: AlignmentType.CENTER, spacingAfter: 0 })],
    });
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: NO_BORDERS,
    rows: [
      new TableRow({ children: assetCells }),
      new TableRow({ children: [lineCell(labels[0]), new TableCell({ borders: NO_BORDERS, children: [paragraph('')] }), lineCell(labels[1])] }),
    ],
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

export async function buildVoucherDocx(
  model: VoucherModel,
  assets: DocumentAssets,
  letterheadDataUrl: string | null = null,
): Promise<Blob> {
  const children = [
    paragraph(COMPANY_NAME, { bold: true, size: 20, color: '475569', spacingAfter: 40 }),
    paragraph(model.title, { bold: true, size: 36, color: '0F172A', spacingAfter: 40 }),
    paragraph(model.subject, { size: 20, color: '64748B', spacingAfter: 200 }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: NO_BORDERS,
      rows: [new TableRow({ children: [fieldCell(model.parties), fieldCell(model.details)] })],
    }),
    paragraph('', { spacingAfter: 120 }),
  ];

  model.totals.forEach((total) => {
    children.push(
      paragraph(`${total.label}:  ${total.value}`, {
        bold: total.strong,
        size: total.strong ? 22 : 19,
        color: '0F172A',
        align: AlignmentType.RIGHT,
        spacingAfter: 40,
      }),
    );
  });

  if (model.bodyLabel) {
    children.push(paragraph(model.bodyLabel, { bold: true, size: 20, color: '0F172A', spacingAfter: 80 }));
  }
  model.paragraphs.forEach((text) => {
    children.push(paragraph(text, { size: 19, color: '1E293B', spacingAfter: 100 }));
  });

  children.push(paragraph('', { spacingAfter: 360 }), signatureTable(model.signatureLabels, assets));

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838 },
            margin: letterheadDataUrl
              ? { top: mmToTwips(PAGE_LAYOUT.headerTopMm), bottom: mmToTwips(PAGE_LAYOUT.plainBottomMm), left: 1020, right: 1020 }
              : { top: 1020, bottom: 1020, left: 1020, right: 1020 },
          },
        },
        headers: letterheadDataUrl
          ? { first: new Header({ children: [new Paragraph({ children: [letterheadImage(letterheadDataUrl)] })] }) }
          : undefined,
        children,
      },
    ],
  });
  return Packer.toBlob(doc);
}
