import { computeQuoteTotals, formatAmount, hasMeasure, itemTotal, MATERIAL_LABELS, QUOTE_TITLES, UNIT_LABELS, type QuoteDocument } from '@/lib/quoteDocument';
import { downloadBlob } from '@/lib/downloadBlob';

function stripHtml(text: string): string {
  return text
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function cell(value: string | number, type: 'String' | 'Number' = 'String'): string {
  if (type === 'Number' && typeof value === 'number' && Number.isFinite(value)) {
    return `<Cell><Data ss:Type="Number">${value}</Data></Cell>`;
  }
  return `<Cell><Data ss:Type="String">${escapeXml(String(value ?? ''))}</Data></Cell>`;
}

export function exportQuoteExcel(doc: QuoteDocument): void {
  const title = QUOTE_TITLES[doc.kind];
  const totals = computeQuoteTotals(doc);
  const rows: string[] = [];

  const pushRow = (cells: string[]) => {
    rows.push(`<Row>${cells.join('')}</Row>`);
  };

  pushRow([cell(`${stripHtml(title.en)} / ${stripHtml(title.ar)}`)]);
  pushRow([cell('Document No'), cell(doc.number || 'Draft'), cell('Date'), cell(doc.date || ''), cell('Valid Until'), cell(doc.validity || '')]);
  pushRow([
    cell('Client (EN)'),
    cell(stripHtml(doc.client.en)),
    cell('Client (AR)'),
    cell(stripHtml(doc.client.ar)),
  ]);
  pushRow([
    cell('Project (EN)'),
    cell(stripHtml(doc.project.en)),
    cell('Project (AR)'),
    cell(stripHtml(doc.project.ar)),
  ]);
  pushRow([cell('')]);

  if (doc.pricing === 'lump_sum') {
    if (doc.showScope ?? true) {
      pushRow([cell('Scope (EN)'), cell(stripHtml(doc.scope.en)), cell('Scope (AR)'), cell(stripHtml(doc.scope.ar))]);
    }
    pushRow([cell('Lump Sum Price (AED)'), cell(totals.subtotal, 'Number')]);
  } else {
    pushRow([
      cell('#'),
      cell('Item (EN)'),
      cell('Item (AR)'),
      cell('Unit'),
      cell('Measure'),
      cell('Rate (AED)'),
      cell('Amount (AED)'),
    ]);

    totals.sections.forEach((section, secIndex) => {
      pushRow([
        cell(`S${secIndex + 1}`),
        cell(stripHtml(section.name.en)),
        cell(stripHtml(section.name.ar)),
        cell(''),
        cell(''),
        cell(''),
        cell(Number(totals.sectionTotals[section.id] || 0), 'Number'),
      ]);

      section.items.forEach((item, idx) => {
        const measured = hasMeasure(item);
        const rateNum = Number(item.rate) || 0;
        const amountNum = measured ? itemTotal(item) : 0;
        pushRow([
          cell(idx + 1, 'Number'),
          cell(stripHtml(item.name.en)),
          cell(stripHtml(item.name.ar)),
          cell(`${UNIT_LABELS[item.unit].en} / ${UNIT_LABELS[item.unit].ar}`),
          cell(measured ? Number(item.qty) || item.qty : '—'),
          cell(rateNum, 'Number'),
          cell(measured ? amountNum : '—'),
        ]);
      });
    });
  }

  pushRow([cell('')]);
  if (doc.showMaterial ?? true) {
    pushRow([
      cell('Material Status'),
      cell(`${MATERIAL_LABELS[doc.materialStatus].en} / ${MATERIAL_LABELS[doc.materialStatus].ar}`),
    ]);
    if (stripHtml(doc.materialNote.en) || stripHtml(doc.materialNote.ar)) {
      pushRow([
        cell('Material Note (EN)'),
        cell(stripHtml(doc.materialNote.en)),
        cell('Material Note (AR)'),
        cell(stripHtml(doc.materialNote.ar)),
      ]);
    }
  }

  pushRow([cell('')]);
  pushRow([cell('Subtotal (AED)'), cell(totals.subtotal, 'Number')]);
  if (totals.discountAmount > 0) {
    pushRow([cell('Discount (AED)'), cell(-totals.discountAmount, 'Number')]);
  }
  if (totals.tax > 0) {
    pushRow([cell(`Tax (${doc.taxPercent || '0'}%) (AED)`), cell(totals.tax, 'Number')]);
  }
  pushRow([cell('Grand Total (AED)'), cell(totals.total, 'Number')]);

  if ((doc.showAdvances ?? true) && doc.advances.length > 0) {
    doc.advances.forEach((adv) => {
      pushRow([
        cell(`Advance: ${stripHtml(adv.label.en)} ${stripHtml(adv.label.ar)}`.trim()),
        cell(-(Number(adv.amount) || 0), 'Number'),
      ]);
    });
    pushRow([cell('Balance Due (AED)'), cell(totals.balance, 'Number')]);
  }

  if ((doc.showTerms ?? true) && (stripHtml(doc.terms.en) || stripHtml(doc.terms.ar))) {
    pushRow([cell('')]);
    pushRow([cell('Terms & Conditions (EN)'), cell(stripHtml(doc.terms.en))]);
    pushRow([cell('الشروط والأحكام (AR)'), cell(stripHtml(doc.terms.ar))]);
  }

  const xml = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Worksheet ss:Name="Document">
    <Table>
      ${rows.join('\n      ')}
    </Table>
  </Worksheet>
</Workbook>`;

  const baseName = `${stripHtml(title.en)}_${doc.number || 'draft'}`.replace(/[^\w-]+/g, '_');
  const blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  downloadBlob(blob, `${baseName}_${formatAmount(totals.total).replace(/[^\d.]/g, '') || 'export'}.xls`);
}