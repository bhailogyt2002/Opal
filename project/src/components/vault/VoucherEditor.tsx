import { useState } from 'react';
import { Download, FileText } from 'lucide-react';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import VoucherAssetPanel from '@/components/vault/VoucherAssetPanel';
import VoucherFields from '@/components/vault/VoucherFields';
import DocumentHeaderPicker from '@/components/vault/DocumentHeaderPicker';
import { resolveHeaderBackground } from '@/lib/documentHeaders';
import { downloadBlob } from '@/lib/downloadBlob';
import { reserveDocumentNumber, VOUCHER_NUMBER_PREFIX } from '@/lib/documentNumbers';
import type { DocumentAssets } from '@/lib/voucherAssets';
import {
  buildVoucherModel,
  createEmptyDraft,
  validateDraft,
  VOUCHER_KINDS,
  type VoucherDraft,
  type VoucherKind,
} from '@/lib/voucherTypes';

type Props = {
  kind: VoucherKind;
  assets: DocumentAssets;
  onAssetsChange: (assets: DocumentAssets) => void;
  onClose: () => void;
};

type ExportFormat = 'pdf' | 'docx';

export default function VoucherEditor({ kind, assets, onAssetsChange, onClose }: Props) {
  const cfg = VOUCHER_KINDS[kind];
  const [draft, setDraft] = useState<VoucherDraft>(createEmptyDraft);
  const [headerId, setHeaderId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState<ExportFormat | null>(null);

  const updateDraft = (patch: Partial<VoucherDraft>) => setDraft((current) => ({ ...current, ...patch }));

  const exportDocument = async (format: ExportFormat) => {
    const problem = validateDraft(kind, draft);
    if (problem) {
      setError(problem);
      return;
    }
    setError('');
    setExporting(format);
    try {
      let number = draft.number.trim();
      if (!number) {
        number = (await reserveDocumentNumber(VOUCHER_NUMBER_PREFIX[kind], draft.date, true)) ?? '';
        if (number) updateDraft({ number });
      }
      const model = buildVoucherModel(kind, { ...draft, number });
      const baseName = `${cfg.label}_${number || 'draft'}`.replace(/[^\w-]+/g, '_');
      if (format === 'pdf') {
        const [{ renderVoucherPdf }, letterhead] = await Promise.all([
          import('@/lib/voucherPdf'),
          resolveHeaderBackground(headerId).catch(() => null),
        ]);
        renderVoucherPdf(model, assets, letterhead).save(`${baseName}.pdf`);
      } else {
        const [{ buildVoucherDocx }, letterhead] = await Promise.all([
          import('@/lib/voucherDocx'),
          resolveHeaderBackground(headerId).catch(() => null),
        ]);
        downloadBlob(await buildVoucherDocx(model, assets, letterhead), `${baseName}.docx`);
      }
    } catch (err) {
      console.error('Voucher export failed', err);
      setError('Could not create the document. Please try again.');
    } finally {
      setExporting(null);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={`New ${cfg.label}`}
      size="xl"
      footer={
        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-3">
          {error && <p className="sm:mr-auto text-sm text-red-400">{error}</p>}
          <Button variant="secondary" onClick={() => exportDocument('docx')} loading={exporting === 'docx'} disabled={exporting !== null} icon={<FileText size={16} />}>
            Download Word
          </Button>
          <Button onClick={() => exportDocument('pdf')} loading={exporting === 'pdf'} disabled={exporting !== null} icon={<Download size={16} />}>
            Download PDF
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <DocumentHeaderPicker value={headerId} onChange={setHeaderId} />
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_260px] gap-8">
          <VoucherFields kind={kind} draft={draft} onChange={updateDraft} />
          <VoucherAssetPanel assets={assets} onChange={onAssetsChange} />
        </div>
      </div>
    </Modal>
  );
}
