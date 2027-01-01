import { useState } from 'react';
import { Printer, Share2 } from 'lucide-react';
import { printStoredFile, shareStoredFile } from '@/lib/fileActions';

export default function FileActionButtons({
  path,
  title,
  onError,
}: {
  path: string;
  title?: string;
  onError: (message: string) => void;
}) {
  const [busy, setBusy] = useState<'print' | 'share' | null>(null);

  const run = async (kind: 'print' | 'share') => {
    setBusy(kind);
    try {
      if (kind === 'print') await printStoredFile(path);
      else await shareStoredFile(path, title);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      onError(kind === 'print' ? 'Could not print that file. Please try again.' : 'Could not share that file. Please try again.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <button
        onClick={() => run('print')}
        disabled={busy !== null}
        className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors disabled:opacity-50"
        title="Print"
        aria-label="Print"
      >
        <Printer size={15} />
      </button>
      <button
        onClick={() => run('share')}
        disabled={busy !== null}
        className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors disabled:opacity-50"
        title="Share"
        aria-label="Share"
      >
        <Share2 size={15} />
      </button>
    </>
  );
}
