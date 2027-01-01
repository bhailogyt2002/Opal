import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export type TableData = {
  head: string[][];
  body: (string | number)[][];
};

type PdfBranding = {
  letterheadDataUrl?: string;
};

export function generatePDF(
  title: string,
  subtitle: string,
  tableData: TableData,
  summary?: { label: string; value: string }[],
  filename: string = 'report.pdf',
  branding?: PdfBranding
) {
  const doc = new jsPDF();
  let y = 20;
  const addLetterhead = () => {
    if (branding?.letterheadDataUrl) {
      doc.addImage(branding.letterheadDataUrl, 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
    }
  };

  addLetterhead();
  if (branding?.letterheadDataUrl) y = 58;

  doc.setFontSize(20);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(title, 14, y);
  y += 8;

  doc.setFontSize(11);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(100, 116, 139);
  doc.text(subtitle, 14, y);
  y += 6;

  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.5);
  doc.line(14, y, 196, y);
  y += 10;

  // Summary section
  if (summary && summary.length > 0) {
    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text('Summary', 14, y);
    y += 6;

    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    summary.forEach((item) => {
      doc.setTextColor(71, 85, 105);
      doc.text(`${item.label}:`, 18, y);
      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'bold');
      doc.text(item.value, 80, y);
      doc.setFont('helvetica', 'normal');
      y += 6;
    });
    y += 6;
  }

  // Table
  autoTable(doc, {
    head: tableData.head,
    body: tableData.body,
    startY: y,
    theme: 'striped',
    headStyles: { fillColor: [30, 41, 59], fontSize: 9, halign: 'left' },
    bodyStyles: { fontSize: 8 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    margin: { top: 58, bottom: 30, left: 18, right: 18 },
    willDrawPage: (data) => {
      if (data.pageNumber > 1) addLetterhead();
    },
  });

  // Footer with page number
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `Generated on ${new Date().toLocaleDateString('en-GB')} | Page ${i} of ${pageCount}`,
      14,
      doc.internal.pageSize.height - 28
    );
  }

  doc.save(filename);
}

export type SalaryDayCode = 'P' | 'H' | 'A' | 'FA' | 'F' | 'L' | 'PH' | 'LT' | '-';

export type SalaryDay = { day: number; code: SalaryDayCode; ot: number; late?: number };

export type SalaryAdvance = { date: string; reason: string; amount: number };

export type SalarySlip = {
  companyName: string;
  logoDataUrl?: string;
  employeePhotoDataUrl?: string;
  employeeName: string;
  designation: string;
  period: string;
  monthlyBase: number;
  dailyRate: number;
  hourlyRate: number;
  days: SalaryDay[];
  overtimeHours: number;
  overtimeAmount: number;
  absentDays: number;
  fridayDays: number;
  unpaidDays: number;
  unpaidDeduction: number;
  preJoiningDays: number;
  preJoiningDeduction: number;
  advances: SalaryAdvance[];
  advance: number;
  lateEntries: { date: string; minutes: number }[];
  lateTotalMinutes: number;
};

const PAGE_WIDTH = 148;
const PAGE_HEIGHT = 210;
const PAD = 7;
const CONTENT_WIDTH = PAGE_WIDTH - PAD * 2;
const INK: [number, number, number] = [15, 23, 42];
const BODY: [number, number, number] = [30, 41, 59];
const MUTED: [number, number, number] = [100, 116, 139];
const GRID: [number, number, number] = [203, 213, 225];

const STATUS_COLORS: Record<SalaryDayCode, [number, number, number]> = {
  P: [4, 120, 87],
  H: [180, 83, 9],
  A: [185, 28, 28],
  FA: [185, 28, 28],
  F: [100, 116, 139],
  L: [29, 78, 216],
  PH: [8, 145, 178],
  LT: [234, 88, 12],
  '-': [148, 163, 184],
};

const money = (n: number) =>
  `AED ${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function drawSlipHeader(doc: jsPDF, slip: SalarySlip, left: number) {
  const w = CONTENT_WIDTH;
  if (slip.logoDataUrl) {
    const format = slip.logoDataUrl.startsWith('data:image/png') ? 'PNG' : 'JPEG';
    doc.addImage(slip.logoDataUrl, format, left, 8, 11, 11);
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...INK);
  doc.text(slip.companyName, left + 14, 12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...MUTED);
  doc.text('SALARY SLIP', left + 14, 16.5);

  if (slip.employeePhotoDataUrl) {
    doc.setDrawColor(...GRID);
    doc.setLineWidth(0.3);
    doc.roundedRect(left + w - 11, 8, 11, 11, 1.5, 1.5, 'S');
    doc.addImage(slip.employeePhotoDataUrl, 'JPEG', left + w - 11, 8, 11, 11);
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...INK);
  doc.text(slip.period, left + w - (slip.employeePhotoDataUrl ? 14 : 0), 12, { align: 'right' });

  doc.setDrawColor(...GRID);
  doc.setLineWidth(0.3);
  doc.line(left, 21, left + w, 21);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...INK);
  doc.text(slip.employeeName, left, 26);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...MUTED);
  doc.text(`Designation: ${slip.designation}`, left, 30);

  const boxes = [
    { label: 'Monthly Base', value: money(slip.monthlyBase) },
    { label: 'Daily Rate', value: money(slip.dailyRate) },
    { label: 'Per Hour Rate', value: money(slip.hourlyRate) },
  ];
  const boxW = w / boxes.length;
  boxes.forEach((box, i) => {
    const bx = left + i * boxW;
    doc.setFillColor(241, 245, 249);
    doc.roundedRect(bx, 33, boxW - 1.5, 10, 1.5, 1.5, 'F');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(...MUTED);
    doc.text(box.label, bx + 2, 37);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...INK);
    doc.text(box.value, bx + 2, 41);
  });
}

function drawDayGrid(doc: jsPDF, days: SalaryDay[], left: number, startY: number) {
  const w = CONTENT_WIDTH;
  const labelW = 14;
  const totalW = 18;
  const dateW = (w - labelW - totalW) / days.length;
  const present = days.filter((d) => d.code === 'P' || d.code === 'H').length;
  const unpaid = days.filter((d) => d.code === 'A' || d.code === 'FA').length;
  const otTotal = days.reduce((s, d) => s + d.ot, 0);
  const hasLate = days.some((d) => (d.late ?? 0) > 0);
  const lateTotal = days.reduce((s, d) => s + (d.late ?? 0), 0);
  const totalCol = days.length + 1;

  const columnStyles: Record<number, { cellWidth: number; halign?: 'left' | 'center' | 'right'; fontStyle?: 'bold' }> = {
    0: { cellWidth: labelW, halign: 'left', fontStyle: 'bold' },
    [totalCol]: { cellWidth: totalW, fontStyle: 'bold' },
  };
  days.forEach((_, i) => { columnStyles[i + 1] = { cellWidth: dateW }; });

  autoTable(doc, {
    head: [['Date', ...days.map((d) => String(d.day)), 'Total']],
    body: [
      ['Status', ...days.map((d) => d.code), `P ${present} · U ${unpaid}`],
      ['O.T (hrs)', ...days.map((d) => (d.ot ? String(d.ot) : '-')), String(otTotal)],
      ...(hasLate
        ? [['Late (min)', ...days.map((d) => ((d.late ?? 0) > 0 ? String(d.late) : '-')), String(lateTotal)] as (string | number)[]]
        : []),
    ],
    startY,
    margin: { left, right: PAGE_WIDTH - left - w },
    tableWidth: w,
    theme: 'grid',
    styles: {
      fontSize: 6.5,
      cellPadding: { top: 0.9, bottom: 0.9, left: 0.5, right: 0.5 },
      halign: 'center',
      valign: 'middle',
      textColor: BODY,
      lineColor: GRID,
      lineWidth: 0.1,
    },
    headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles,
    didParseCell: (data) => {
      if (data.column.index < 1 || data.column.index > days.length) return;
      const day = days[data.column.index - 1];
      if (data.section === 'head' && day.code === 'FA') {
        data.cell.styles.fillColor = STATUS_COLORS.A;
        data.cell.styles.textColor = [255, 255, 255];
        return;
      }
      if (data.section !== 'body' || data.row.index !== 0) return;
      data.cell.styles.textColor = STATUS_COLORS[day.code];
      data.cell.styles.fontStyle = 'bold';
    },
  });
}

function drawSalarySlip(doc: jsPDF, slip: SalarySlip) {
  const left = PAD;
  const w = CONTENT_WIDTH;
  const earnings = slip.monthlyBase + slip.overtimeAmount;
  const grandTotal = earnings - slip.unpaidDeduction - slip.preJoiningDeduction;
  const payable = grandTotal - slip.advance;

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.rect(3, 3, PAGE_WIDTH - 6, PAGE_HEIGHT - 6);

  drawSlipHeader(doc, slip, left);

  drawDayGrid(doc, slip.days.slice(0, 15), left, 46);
  drawDayGrid(doc, slip.days.slice(15), left, 67);

  const section = { fillColor: [226, 232, 240] as [number, number, number], fontStyle: 'bold' as const, textColor: INK };
  const bold = { fontStyle: 'bold' as const };
  const payableStyle = { fillColor: INK, textColor: [255, 255, 255] as [number, number, number], fontStyle: 'bold' as const };

  autoTable(doc, {
    startY: 91,
    margin: { left, right: PAGE_WIDTH - left - w },
    tableWidth: w,
    theme: 'grid',
    styles: {
      fontSize: 7.5,
      cellPadding: { top: 1.2, bottom: 1.2, left: 2, right: 2 },
      textColor: BODY,
      lineColor: GRID,
      lineWidth: 0.1,
    },
    columnStyles: { 0: { cellWidth: w * 0.68 }, 1: { halign: 'right' } },
    body: [
      [{ content: 'CALCULATION SUMMARY', colSpan: 2, styles: section }],
      ['Total Monthly Rate', money(slip.monthlyBase)],
      [`Total Overtime Earnings (${slip.overtimeHours} hrs × ${money(slip.hourlyRate)})`, money(slip.overtimeAmount)],
      [{ content: 'Total Earnings', styles: bold }, { content: money(earnings), styles: bold }],
      [`Unpaid Deductions: ${slip.absentDays} Absent + ${slip.fridayDays} Friday = ${slip.unpaidDays} days × ${money(slip.dailyRate)}`, `- ${money(slip.unpaidDeduction)}`],
      ...(slip.preJoiningDays > 0
        ? [[`Pre-joining Deduction: ${slip.preJoiningDays} days (before joining date) × ${money(slip.dailyRate)}`, `- ${money(slip.preJoiningDeduction)}`]]
        : []),
      [{ content: 'Grand Total (Earnings - Deductions)', styles: bold }, { content: money(grandTotal), styles: bold }],
      ...(slip.advances.length > 0
        ? [
            [{ content: 'Advance payments taken this month', colSpan: 2, styles: bold }],
            ...slip.advances.map((a) => [
              { content: `    ${a.date} · ${a.reason || 'Advance'}`, styles: { textColor: MUTED } },
              { content: money(a.amount), styles: { textColor: MUTED } },
            ]),
          ]
        : []),
      ...(slip.lateTotalMinutes > 0
        ? [
            [
              'Total Late Time',
              {
                content: `${slip.lateTotalMinutes} min`,
                styles: { fontStyle: 'bold' as const, textColor: [180, 83, 9] as [number, number, number] },
              },
            ],
          ]
        : []),
      ['Less: Total Advance Payment', `- ${money(slip.advance)}`],
      [{ content: 'Net Payable Amount', styles: payableStyle }, { content: money(payable), styles: payableStyle }],
    ],
  });

  const gap = 4;
  const sigW = (w - gap * 2) / 3;
  const sigY = 170;
  const signatures = ['Employee Signature', 'Supervisor Signature', 'MD Signature'];
  signatures.forEach((label, i) => {
    const sx = left + i * (sigW + gap);
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.2);
    doc.rect(sx, sigY, sigW, 22);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...MUTED);
    doc.text(label, sx + sigW / 2, sigY + 19, { align: 'center' });
  });
}

export function generateSalarySlipPDF(slip: SalarySlip, filename: string) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a5' });
  drawSalarySlip(doc, slip);
  doc.save(filename);
}

export type ReceivedVoucherData = {
  voucherNo: string;
  date: string;
  receivedFrom: string;
  amount: string;
  amountInWords: string;
  paymentMode: string;
  referenceNo: string;
  particulars: string;
};

export function generateReceivedVoucherPDF(data: ReceivedVoucherData, letterheadDataUrl: string, filename = 'received-voucher.pdf') {
  const doc = new jsPDF({ format: 'a4', unit: 'mm' });
  doc.addImage(letterheadDataUrl, 'JPEG', 0, 0, 210, 297, undefined, 'FAST');

  const left = 18;
  const right = 192;
  const blue = [20, 91, 190] as [number, number, number];
  const ink = [20, 20, 20] as [number, number, number];

  doc.setTextColor(...blue);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(19);
  doc.text('RECEIVED VOUCHER', 105, 82, { align: 'center' });
  doc.setTextColor(...ink);
  doc.setFontSize(11);
  doc.text('Receipt Details', 164, 82);

  doc.setFontSize(10.5);
  doc.text('Received From', left, 98);
  doc.line(52, 99, 112, 99);
  doc.setFont('helvetica', 'normal');
  doc.text(data.receivedFrom || '—', 53, 97.5, { maxWidth: 58 });

  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text('Receipt no:', 164, 98);
  doc.line(184, 99, right, 99);
  doc.setFont('helvetica', 'normal');
  doc.text(data.voucherNo || '—', 185, 97.5, { maxWidth: 7 });

  doc.setFont('helvetica', 'bold');
  doc.text('Date:', 164, 110);
  doc.line(176, 111, right, 111);
  doc.setFont('helvetica', 'normal');
  doc.text(data.date || '—', 177, 109.5, { maxWidth: 15 });

  doc.setFont('helvetica', 'bold');
  doc.text('Description', left, 125);
  doc.text('Received', 92, 125);
  doc.text('Amount', 164, 125);
  doc.line(18, 133, 192, 133);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(doc.splitTextToSize(data.particulars || '—', 68).slice(0, 2), left, 130, { lineHeightFactor: 1.1 });
  doc.text(data.paymentMode || '—', 92, 130, { maxWidth: 62 });
  doc.text(`${data.amount || '0'} AED`, 164, 130, { maxWidth: 28 });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('Amount In Words', left, 152);
  doc.line(18, 160, 192, 160);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(doc.splitTextToSize(data.amountInWords || '—', 174).slice(0, 2), 18, 156.5, { lineHeightFactor: 1.1 });

  doc.setFont('helvetica', 'bold');
  doc.text('Cheque / Transaction No.', left, 174);
  doc.line(62, 175, 116, 175);
  doc.setFont('helvetica', 'normal');
  doc.text(data.referenceNo || '—', 63, 173.5, { maxWidth: 52 });

  doc.setFont('helvetica', 'bold');
  doc.text('For:', 112, 174);
  doc.line(121, 175, 174, 175);
  doc.setFont('helvetica', 'normal');
  doc.text(data.particulars || '—', 122, 173.5, { maxWidth: 50 });

  doc.setFont('helvetica', 'bold');
  doc.text('Prepared By', left, 232);
  doc.text('Checked By', 78, 232);
  doc.text('Received By / Authorized Signature', 132, 232);
  doc.setDrawColor(45, 45, 45);
  doc.line(left, 247, 58, 247);
  doc.line(78, 247, 116, 247);
  doc.line(132, 247, right, 247);

  doc.setFontSize(8);
  doc.setTextColor(100, 100, 100);
  doc.text(`Voucher ${data.voucherNo} · Generated ${new Date().toLocaleDateString('en-GB')}`, left, 258);
  doc.save(filename);
}

export function generateReceiptPDF(title: string, fields: { label: string; value: string }[], filename: string = 'receipt.pdf') {
  const doc = new jsPDF();
  let y = 30;

  // Header bar
  doc.setFillColor(30, 41, 59);
  doc.rect(0, 0, 210, 20, 'F');
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(255, 255, 255);
  doc.text(title, 14, 13);

  y = 35;
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(100, 116, 139);
  doc.text('Payment Receipt', 14, y);
  y += 10;

  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.5);
  doc.line(14, y, 196, y);
  y += 12;

  fields.forEach((field) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(71, 85, 105);
    doc.text(`${field.label}`, 14, y);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(field.value, 80, y);
    y += 10;
  });

  y += 10;
  doc.setDrawColor(226, 232, 240);
  doc.line(14, y, 196, y);
  y += 10;

  doc.setFontSize(9);
  doc.setTextColor(148, 163, 184);
  doc.text('Signature: ____________________', 14, y + 20);
  doc.text('Date: ____________________', 130, y + 20);

  doc.setFontSize(8);
  doc.text(
    `Generated on ${new Date().toLocaleDateString('en-GB')}`,
    14,
    doc.internal.pageSize.height - 10
  );

  doc.save(filename);
}