import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, ChevronLeft, X } from 'lucide-react';
import { displayToIsoDate, isoToDisplayDate } from '@/lib/format';
import { inputClass } from '@/components/ui/FormField';

type ExpiryDatePickerProps = {
  value: string;
  onChange?: (value: string) => void;
  clearLabel?: string;
  className?: string;
};

type Step = 'day' | 'month' | 'year';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);
const POPOVER_WIDTH = 288;
const POPOVER_HEIGHT = 330;

function maskDisplayDate(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

function buildIso(day: number, month: number, year: number): string {
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const safeDay = Math.min(day, lastDay);
  return `${year}-${String(month).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`;
}

export default function ExpiryDatePicker({ value, onChange, clearLabel = 'Clear', className = '' }: ExpiryDatePickerProps) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>('day');
  const [day, setDay] = useState<number | null>(null);
  const [month, setMonth] = useState<number | null>(null);
  const [draft, setDraft] = useState(() => isoToDisplayDate(value));
  const [pos, setPos] = useState({ top: 0, left: 0 });

  const triggerRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const startYear = new Date().getFullYear();
  const years = Array.from({ length: 11 }, (_, i) => startYear + i);

  useEffect(() => {
    setDraft(isoToDisplayDate(value));
  }, [value]);

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const left = Math.min(Math.max(8, rect.left), window.innerWidth - POPOVER_WIDTH - 8);
    const below = rect.bottom + 6;
    const top = below + POPOVER_HEIGHT > window.innerHeight - 8
      ? Math.max(8, rect.top - POPOVER_HEIGHT - 6)
      : below;
    setPos({ top, left });
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (popoverRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      setOpen(false);
    };
    const popover = popoverRef.current;
    const onKeyDownCapture = (e: KeyboardEvent) => {
      if (e.key === 'Escape') e.stopPropagation();
    };
    popover?.addEventListener('keydown', onKeyDownCapture, true);
    window.addEventListener('scroll', updatePosition, true);
    window.addEventListener('resize', updatePosition);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      popover?.removeEventListener('keydown', onKeyDownCapture, true);
      window.removeEventListener('scroll', updatePosition, true);
      window.removeEventListener('resize', updatePosition);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [open, updatePosition]);

  const openPicker = () => {
    const iso = value || '';
    setDay(iso ? Number(iso.slice(8, 10)) : null);
    setMonth(iso ? Number(iso.slice(5, 7)) : null);
    setStep('day');
    setOpen(true);
  };

  const commit = (d: number, m: number, y: number) => {
    onChange?.(buildIso(d, m, y));
    setOpen(false);
    setStep('day');
  };

  const pickDay = (d: number) => {
    setDay(d);
    setStep('month');
  };

  const pickMonth = (m: number) => {
    setMonth(m);
    setStep('year');
  };

  const pickYear = (y: number) => {
    commit(day ?? 1, month ?? 1, y);
  };

  const handleTyping = (raw: string) => {
    const masked = maskDisplayDate(raw);
    setDraft(masked);
    if (masked === '') {
      if (value !== '') onChange?.('');
      return;
    }
    if (masked.length !== 10) return;
    const iso = displayToIsoDate(masked);
    if (iso && iso !== value) onChange?.(iso);
  };

  const clear = () => {
    setDraft('');
    setDay(null);
    setMonth(null);
    setStep('day');
    onChange?.('');
  };

  const stepTitle = step === 'day' ? 'Select Day' : step === 'month' ? 'Select Month' : 'Select Year';
  const stepNumber = step === 'day' ? 1 : step === 'month' ? 2 : 3;

  return (
    <div ref={triggerRef} className={`relative w-full ${className}`}>
      <input
        type="text"
        inputMode="numeric"
        placeholder="DD/MM/YYYY"
        maxLength={10}
        value={draft}
        onChange={(e) => handleTyping(e.target.value)}
        onClick={openPicker}
        onFocus={openPicker}
        className={`${inputClass} ${value ? 'pr-16' : 'pr-10'}`}
      />
      {value && (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); clear(); }}
          aria-label={clearLabel}
          className="absolute right-9 top-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center rounded-md text-slate-400 hover:text-red-400 hover:bg-red-500/15 transition-colors"
        >
          <X size={14} />
        </button>
      )}
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); open ? setOpen(false) : openPicker(); }}
        aria-label="Open date picker"
        className={`absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center rounded-md transition-colors ${open ? 'text-amber-300' : 'text-slate-400 hover:text-slate-200'}`}
      >
        <CalendarDays size={16} />
      </button>

      {open && createPortal(
        <div
          ref={popoverRef}
          style={{ top: pos.top, left: pos.left, width: POPOVER_WIDTH }}
          onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } }}
          className="fixed z-[80] rounded-2xl border border-white/10 glass bg-white/[0.055] p-3 shadow-xl animate-[fadeIn_0.15s_ease-out]"
        >
          <div className="flex items-center justify-between px-1 pb-2">
            <div className="flex items-center gap-1.5">
              {step !== 'day' && (
                <button
                  type="button"
                  onClick={() => setStep(step === 'year' ? 'month' : 'day')}
                  className="p-1 rounded-md text-slate-400 hover:text-slate-200 hover:bg-white/10 transition-colors"
                  aria-label="Back"
                >
                  <ChevronLeft size={15} />
                </button>
              )}
              <span className="text-sm font-semibold text-slate-200">{stepTitle}</span>
            </div>
            <div className="flex items-center gap-1">
              {[1, 2, 3].map((n) => (
                <span key={n} className={`h-1.5 rounded-full transition-all ${n === stepNumber ? 'w-4 bg-amber-500' : 'w-1.5 bg-white/[0.08]'}`} />
              ))}
            </div>
          </div>

          <div className="px-1 pb-2 text-xs text-slate-400">
            {day ? `${String(day).padStart(2, '0')}` : 'DD'}
            {' / '}
            {month ? MONTHS[month - 1] : 'MM'}
            {' / '}
            {'YYYY'}
          </div>

          <div className="max-h-56 overflow-y-auto">
            {step === 'day' && (
              <div className="grid grid-cols-7 gap-1">
                {DAYS.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => pickDay(d)}
                    className={`h-8 rounded-lg text-xs font-medium transition-colors ${day === d ? 'bg-amber-500 text-white' : 'text-slate-400 hover:bg-amber-500/15 hover:text-amber-300'}`}
                  >
                    {String(d).padStart(2, '0')}
                  </button>
                ))}
              </div>
            )}

            {step === 'month' && (
              <div className="grid grid-cols-3 gap-1.5">
                {MONTHS.map((label, i) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => pickMonth(i + 1)}
                    className={`h-9 rounded-lg text-xs font-medium transition-colors ${month === i + 1 ? 'bg-amber-500 text-white' : 'text-slate-400 hover:bg-amber-500/15 hover:text-amber-300'}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {step === 'year' && (
              <div className="grid grid-cols-3 gap-1.5">
                {years.map((y) => (
                  <button
                    key={y}
                    type="button"
                    onClick={() => pickYear(y)}
                    className={`h-9 rounded-lg text-xs font-medium transition-colors ${value.startsWith(String(y)) ? 'bg-amber-500 text-white' : 'text-slate-400 hover:bg-amber-500/15 hover:text-amber-300'}`}
                  >
                    {y}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="mt-2 flex items-center justify-between border-t border-white/10 px-1 pt-2">
            <span className="text-xs text-slate-400">DD/MM/YYYY</span>
            <button
              type="button"
              onClick={clear}
              className="text-xs font-medium text-slate-400 hover:text-red-400 transition-colors"
            >
              {clearLabel}
            </button>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
