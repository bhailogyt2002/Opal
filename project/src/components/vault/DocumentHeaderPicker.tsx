import { useEffect, useState } from 'react';
import { FileSignature, Star } from 'lucide-react';
import { listDocumentHeaders, type DocumentHeader } from '@/lib/documentHeaders';

type Props = {
  /** The header chosen for this document, or null to follow the global default. */
  value: string | null;
  onChange: (headerId: string | null) => void;
  className?: string;
};

/**
 * Quick "Change Header" control for a single document. Selecting a header only
 * affects the document it is used in; the global default is untouched.
 */
export default function DocumentHeaderPicker({ value, onChange, className = '' }: Props) {
  const [headers, setHeaders] = useState<DocumentHeader[]>([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    listDocumentHeaders()
      .then((rows) => {
        if (active) setHeaders(rows);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const fallback = headers.find((header) => header.is_default) ?? null;
  const current = value ?? fallback?.id ?? '';

  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <FileSignature size={15} className="shrink-0 text-slate-400" />
      <label className="sr-only" htmlFor="document-header-picker">Document header</label>
      <select
        id="document-header-picker"
        value={current}
        disabled={failed || headers.length === 0}
        onChange={(event) => onChange(event.target.value === fallback?.id ? null : event.target.value)}
        className="field-glass min-w-0 rounded-xl px-2.5 py-1.5 text-xs font-medium"
      >
        {headers.map((header) => (
          <option key={header.id} value={header.id}>
            {header.is_default ? `★ ${header.name} (default)` : header.name}
          </option>
        ))}
      </select>
      {value && fallback && value !== fallback.id && (
        <button
          type="button"
          onClick={() => onChange(null)}
          title={`Use the default header: ${fallback.name}`}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-amber-300 transition-colors hover:bg-amber-400/15"
        >
          <Star size={11} /> Use default
        </button>
      )}
    </div>
  );
}
