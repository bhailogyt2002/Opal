import { useState } from 'react';
import { FileWarning, ScanLine } from 'lucide-react';
import Button from '@/components/ui/Button';
import { scanBillImage, type ScannedBill } from '@/lib/billScan';
import { useI18n } from '@/i18n';

type Props = {
  file: File | null | undefined;
  fuel?: boolean;
  onScan: (data: ScannedBill) => void;
  className?: string;
};

/**
 * "Scan Bill" — reads the just-picked attachment with Gemini Vision and pushes
 * the extracted fields into the parent form. A blurry or failed scan only
 * shows a dismissible warning; the form and its current inputs are never
 * blocked, and no key configured falls back to manual entry silently.
 */
export default function BillScanButton({ file, fuel = false, onScan, className = '' }: Props) {
  const { t } = useI18n();
  const [scanning, setScanning] = useState(false);
  const [warn, setWarn] = useState(false);

  if (!file) return null;

  const run = async () => {
    if (!file || scanning) return;
    setScanning(true);
    setWarn(false);
    const result = await scanBillImage(file, { fuel });
    setScanning(false);
    if (result.status === 'ok') {
      onScan(result.data);
      return;
    }
    // No key configured → stay silent, manual entry is the norm.
    if (result.status === 'no_key') return;
    setWarn(true);
  };

  return (
    <div className={className}>
      <Button
        type="button"
        size="sm"
        variant="secondary"
        icon={<ScanLine size={14} />}
        loading={scanning}
        onClick={() => void run()}
      >
        {scanning ? t('scan.scanning') : t('scan.bill')}
      </Button>
      {warn && (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-amber-400/30 bg-amber-500/10 p-2.5 text-xs text-amber-200">
          <FileWarning size={14} className="shrink-0" />
          <span className="min-w-0 flex-1">{t('scan.failed')}</span>
          <button
            type="button"
            onClick={() => setWarn(false)}
            className="rounded-lg border border-amber-400/40 px-2 py-1 font-semibold text-amber-200 hover:bg-amber-400/15"
          >
            {t('scan.fillManually')}
          </button>
        </div>
      )}
    </div>
  );
}
