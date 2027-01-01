import { headerFallbackDataUrl } from '@/lib/branding';
import { downloadBlob } from '@/lib/downloadBlob';
import { resolveHeaderBackground } from '@/lib/documentHeaders';
import { printQuoteHtml, renderQuoteHtml, type QuoteLetterheads } from '@/lib/quoteHtml';
import { fetchDocumentMedia, type VoucherDocumentRecord } from '@/lib/voucherDocuments';
import type { QuoteDocument } from '@/lib/quoteDocument';
import type { DocumentAssets } from '@/lib/voucherAssets';

type RecordOutput = {
  doc: QuoteDocument;
  letterheads: QuoteLetterheads;
  assets: DocumentAssets;
  fileBase: string;
};

async function loadRecordOutput(record: VoucherDocumentRecord): Promise<RecordOutput> {
  const [media, configuredFirst] = await Promise.all([
    fetchDocumentMedia(record.id),
    // The document's own header choice wins; otherwise the global default.
    resolveHeaderBackground(record.header_id).catch(() => null),
  ]);
  const first = media?.firstHeader?.dataUrl ?? configuredFirst ?? (await headerFallbackDataUrl());
  return {
    // Signature fields live as columns next to the document JSON; merge them in
    // so the renderer can place the client signature inside the document.
    doc: {
      ...record.document,
      signature_data: record.signature_data ?? null,
      signer_name: record.signer_name ?? null,
      signer_stamp: record.signer_stamp ?? null,
      signed_at: record.signed_at ?? null,
      signed_status: record.signed_status ?? null,
    } as QuoteDocument,
    letterheads: { first, next: media?.nextHeader?.dataUrl ?? null },
    assets: media?.assets ?? { signature: null, stamp: null },
    fileBase: `${record.document.kind}_${record.document.number.trim() || 'draft'}`.replace(/[^\w-]+/g, '_'),
  };
}

export async function previewRecord(record: VoucherDocumentRecord): Promise<string> {
  const output = await loadRecordOutput(record);
  return renderQuoteHtml(output.doc, output.letterheads, output.assets);
}

export async function printRecord(record: VoucherDocumentRecord): Promise<void> {
  await printQuoteHtml(await previewRecord(record));
}

export async function downloadRecordWord(record: VoucherDocumentRecord): Promise<void> {
  const output = await loadRecordOutput(record);
  const { buildQuoteDocx } = await import('@/lib/quoteDocx');
  const blob = await buildQuoteDocx(output.doc, output.letterheads, output.assets);
  downloadBlob(blob, `${output.fileBase}.docx`);
}
