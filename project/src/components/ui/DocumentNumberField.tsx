import { useEffect, useState } from 'react';
import { Field, inputClass } from '@/components/ui/FormField';
import { reserveDocumentNumber, type DocumentNumberPrefix } from '@/lib/documentNumbers';

type Props = {
  label: string;
  prefix: DocumentNumberPrefix;
  date: string;
  value: string;
  autoText: string;
  className?: string;
};

/**
 * Read-only preview of the number a document will receive. Shows the stored
 * number when one exists, otherwise the next available number, and falls back
 * to a plain "auto-generated on save" note if the preview cannot be loaded.
 */
export default function DocumentNumberField({ label, prefix, date, value, autoText, className }: Props) {
  const [preview, setPreview] = useState('');
  const stored = value.trim();
  const year = (date || '').slice(0, 4);

  useEffect(() => {
    if (stored) {
      setPreview('');
      return;
    }
    let active = true;
    reserveDocumentNumber(prefix, date).then((next) => {
      if (active) setPreview(next || '');
    });
    return () => {
      active = false;
    };
  }, [prefix, year, date, stored]);

  const display = stored || preview || autoText;

  return (
    <Field label={label} className={className}>
      <div
        aria-live="polite"
        className={`${inputClass} bg-white/[0.03] font-mono text-slate-400 select-none ${stored ? '' : 'italic font-sans'}`}
      >
        {display}
      </div>
    </Field>
  );
}
