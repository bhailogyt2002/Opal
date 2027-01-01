import jsPDF from 'jspdf';
import { fitAssetMm, type AssetSlot, type DocumentAssets } from '@/lib/voucherAssets';
import type { Field, VoucherModel } from '@/lib/voucherTypes';

const PAGE_W = 210;

/** A4 overlay images are stretched to the full page, matching the HTML preview. */
function imageFormat(dataUrl: string): 'PNG' | 'JPEG' {
  return /^data:image\/png/i.test(dataUrl) ? 'PNG' : 'JPEG';
}

const PAGE_BREAK_Y = 266;
const LEFT = 18;
const RIGHT = 192;
const COL2 = 118;
const COL_W = 74;
const INK: [number, number, number] = [15, 23, 42];
const BODY: [number, number, number] = [30, 41, 59];
const MUTED: [number, number, number] = [100, 116, 139];
const RULE: [number, number, number] = [226, 232, 240];
const SIG_LINE: [number, number, number] = [148, 163, 184];

function assetX(slot: AssetSlot, widthMm: number): number {
  if (slot.placement === 'left') return LEFT;
  if (slot.placement === 'right') return RIGHT - widthMm;
  return PAGE_W / 2 - widthMm / 2;
}

export function renderVoucherPdf(model: VoucherModel, assets: DocumentAssets, letterheadDataUrl: string | null): jsPDF {
  const doc = new jsPDF({ format: 'a4', unit: 'mm' });
  const top = letterheadDataUrl ? 62 : 20;
  let y = top;

  const drawBackground = () => {
    if (letterheadDataUrl) {
      doc.addImage(letterheadDataUrl, imageFormat(letterheadDataUrl), 0, 0, PAGE_W, 297, undefined, 'FAST');
    }
  };
  const newPage = () => {
    doc.addPage();
    drawBackground();
    y = top;
  };
  const ensureSpace = (height: number) => {
    if (y + height > PAGE_BREAK_Y) newPage();
  };
  const setText = (size: number, bold: boolean, color: [number, number, number]) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    doc.setTextColor(...color);
  };

  drawBackground();

  setText(18, true, INK);
  doc.text(model.title, LEFT, y);
  y += 8;
  if (model.subject) {
    setText(10, false, MUTED);
    doc.text(model.subject, LEFT, y);
    y += 6;
  }
  doc.setDrawColor(...RULE);
  doc.setLineWidth(0.5);
  doc.line(LEFT, y, RIGHT, y);
  y += 7;

  const fieldBlock = (fields: Field[], x: number, startY: number) => {
    let cursor = startY;
    fields.forEach(({ label, value }) => {
      setText(7.5, true, MUTED);
      doc.text(label.toUpperCase(), x, cursor);
      cursor += 4.5;
      setText(10, false, INK);
      const lines = doc.splitTextToSize(value || '-', COL_W - 4) as string[];
      doc.text(lines, x, cursor);
      cursor += lines.length * 5 + 2.5;
    });
    return cursor;
  };
  y = Math.max(fieldBlock(model.parties, LEFT, y), fieldBlock(model.details, COL2, y)) + 2;

  if (model.totals.length > 0) {
    ensureSpace(model.totals.length * 6 + 4);
    model.totals.forEach((total) => {
      setText(total.strong ? 11 : 9.5, total.strong, total.strong ? INK : BODY);
      doc.text(total.label, 140, y, { align: 'right' });
      doc.text(total.value, RIGHT, y, { align: 'right' });
      y += 6;
    });
    y += 4;
  }

  if (model.paragraphs.length > 0) {
    ensureSpace(12);
    if (model.bodyLabel) {
      setText(9, true, INK);
      doc.text(model.bodyLabel, LEFT, y);
      y += 6;
    }
    setText(9.5, false, BODY);
    model.paragraphs.forEach((paragraph) => {
      const lines = doc.splitTextToSize(paragraph, RIGHT - LEFT) as string[];
      lines.forEach((line) => {
        ensureSpace(5);
        doc.text(line, LEFT, y);
        y += 5;
      });
      y += 2;
    });
    y += 4;
  }

  ensureSpace(52);
  const sigTop = y + 2;
  [assets.stamp, assets.signature].forEach((slot) => {
    if (!slot) return;
    const { widthMm, heightMm } = fitAssetMm(slot);
    doc.addImage(slot.dataUrl, 'PNG', assetX(slot, widthMm), sigTop, widthMm, heightMm);
  });

  const lineY = sigTop + 30;
  const columns = [LEFT, COL2];
  doc.setDrawColor(...SIG_LINE);
  doc.setLineWidth(0.3);
  model.signatureLabels.forEach((label, index) => {
    const x = columns[index];
    doc.line(x, lineY, x + COL_W, lineY);
    setText(8.5, false, MUTED);
    doc.text(label, x + COL_W / 2, lineY + 5, { align: 'center' });
  });

  return doc;
}
