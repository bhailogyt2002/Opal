import { useEffect, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { displayToIsoDate, isoToDisplayDate } from '@/lib/format';
import { inputClass } from '@/components/ui/FormField';

type DateFieldProps = {
  value: string;
  onChange?: (value: string) => void;
  min?: string;
  max?: string;
  disabled?: boolean;
  className?: string;
};

function maskDisplayDate(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

function isInRange(iso: string, min?: string, max?: string): boolean {
  return (!min || iso >= min) && (!max || iso <= max);
}

export default function DateField({ value, onChange, min, max, disabled, className = '' }: DateFieldProps) {
  const [draft, setDraft] = useState(() => isoToDisplayDate(value));
  const [error, setError] = useState('');

  useEffect(() => {
    setDraft(isoToDisplayDate(value));
    setError('');
  }, [value]);

  const handleTyping = (raw: string) => {
    const masked = maskDisplayDate(raw);
    setDraft(masked);
    setError('');
    if (masked === '') {
      if (value !== '') onChange?.('');
      return;
    }
    if (masked.length !== 10) return;
    const iso = displayToIsoDate(masked);
    if (iso && isInRange(iso, min, max) && iso !== value) onChange?.(iso);
  };

  const handleBlur = () => {
    if (draft === '') {
      if (value !== '') onChange?.('');
      return;
    }
    const iso = displayToIsoDate(draft);
    if (!iso) {
      setError('Enter a valid date as DD/MM/YYYY');
      setDraft(isoToDisplayDate(value));
      return;
    }
    if (!isInRange(iso, min, max)) {
      setError('This date is outside the allowed range');
      setDraft(isoToDisplayDate(value));
    }
  };

  return (
    <div className={`relative w-full ${className}`}>
      <input
        type="text"
        inputMode="numeric"
        placeholder="DD/MM/YYYY"
        maxLength={10}
        value={draft}
        disabled={disabled}
        onChange={(e) => handleTyping(e.target.value)}
        onBlur={handleBlur}
        className={`${inputClass} pr-10 ${error ? 'border-red-300 focus:border-red-400 focus:ring-red-400/20' : ''}`}
      />
      <div
        className={`absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center rounded-md pointer-events-none ${disabled ? 'text-slate-400' : 'text-slate-400'}`}
      >
        <CalendarDays size={16} />
        <input
          type="date"
          aria-label="Open calendar"
          value={value}
          min={min}
          max={max}
          disabled={disabled}
          onChange={(e) => {
            if (e.target.value && isInRange(e.target.value, min, max)) onChange?.(e.target.value);
          }}
          className="pointer-events-auto absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed"
        />
      </div>
      {error && <p className="text-xs text-red-400 mt-1">{error}</p>}
    </div>
  );
}
