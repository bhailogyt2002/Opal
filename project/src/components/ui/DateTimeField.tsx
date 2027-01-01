import { Input, Select } from '@/components/ui/FormField';
import { useI18n } from '@/i18n';
import type { AmPmParts, Meridiem } from '@/lib/datetime';

const HOURS = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));

/** Date plus a 12-hour clock with an explicit AM/PM choice. */
export default function DateTimeField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: AmPmParts;
  onChange: (next: AmPmParts) => void;
}) {
  const { t } = useI18n();

  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-xs font-semibold text-slate-400 uppercase tracking-wide">{label}</label>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Input type="date" value={value.date} onChange={(e) => onChange({ ...value, date: e.target.value })} />
        <Select value={value.hour} onChange={(e) => onChange({ ...value, hour: e.target.value })} aria-label={label}>
          {HOURS.map((h) => <option key={h} value={h}>{h}</option>)}
        </Select>
        <Select value={value.minute} onChange={(e) => onChange({ ...value, minute: e.target.value })} aria-label={label}>
          {MINUTES.map((m) => <option key={m} value={m}>{m}</option>)}
        </Select>
        <div className="grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-white/[0.04] p-1">
          {(['AM', 'PM'] as Meridiem[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => onChange({ ...value, meridiem: m })}
              className={`min-h-[36px] rounded-lg text-xs font-bold transition-all ${
                value.meridiem === m ? 'bg-amber-500 text-white shadow-sm' : 'text-slate-400 hover:text-white'
              }`}
            >
              {m === 'AM' ? t('ui.am') : t('ui.pm')}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
