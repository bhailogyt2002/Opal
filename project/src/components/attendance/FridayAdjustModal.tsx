import { useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatDate } from '@/lib/format';
import { isFriday, summarizeFridayAbsents, type FridayAdjustment } from '@/lib/fridayAbsence';
import { isAvailableOn, type AvailabilityFields } from '@/lib/employeeAvailability';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import { Field } from '@/components/ui/FormField';
import DateField from '@/components/ui/DateField';

type Props = {
  employeeId: string;
  employeeName: string;
  actualAbsentDates: string[];
  adjustments: FridayAdjustment[];
  rangeStart: string;
  rangeEnd: string;
  linkEnd: string;
  availability: AvailabilityFields;
  onClose: () => void;
  onChanged: () => void;
};

export default function FridayAdjustModal({
  employeeId, employeeName, actualAbsentDates, adjustments, rangeStart, rangeEnd, linkEnd, availability, onClose, onChanged,
}: Props) {
  const [manualDate, setManualDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const summary = useMemo(
    () => summarizeFridayAbsents(actualAbsentDates, adjustments, rangeStart, rangeEnd, linkEnd, (d) => isAvailableOn(availability, d)),
    [actualAbsentDates, adjustments, rangeStart, rangeEnd, linkEnd, availability],
  );
  const manualDates = new Set(adjustments.filter((a) => a.kind === 'manual').map((a) => a.friday_date));
  const rows = Array.from(new Set([...summary.autoLinked, ...summary.relieved, ...summary.manual])).sort();

  const run = async (action: () => PromiseLike<{ error: { message: string } | null }>) => {
    setBusy(true);
    setError('');
    const { error: dbError } = await action();
    setBusy(false);
    if (dbError) { setError('Could not save the change. Please try again.'); return; }
    onChanged();
  };

  const waive = (friday: string) => run(() => supabase.from('friday_absent_adjustments').upsert(
    { employee_id: employeeId, friday_date: friday, kind: 'relief', reason: '' },
    { onConflict: 'employee_id,friday_date' },
  ));

  const restore = (friday: string) => run(() => supabase.from('friday_absent_adjustments').delete()
    .eq('employee_id', employeeId).eq('friday_date', friday));

  const addManual = () => {
    if (!manualDate || !isFriday(manualDate)) { setError('Choose a Friday date.'); return; }
    if (manualDate < rangeStart || manualDate > rangeEnd) { setError('The Friday must fall within the report range.'); return; }
    if (actualAbsentDates.includes(manualDate)) { setError('That Friday is already an actual absent.'); return; }
    if (!isAvailableOn(availability, manualDate)) { setError('This employee is not on the payroll on that Friday.'); return; }
    if (rows.includes(manualDate)) { setError('That Friday is already in the list below.'); return; }
    setManualDate('');
    run(() => supabase.from('friday_absent_adjustments').upsert(
      { employee_id: employeeId, friday_date: manualDate, kind: 'manual', reason: '' },
      { onConflict: 'employee_id,friday_date' },
    ));
  };

  return (
    <Modal open onClose={onClose} title={`Adjust Friday Absents · ${employeeName}`} size="lg"
      footer={
        <>
          <div className="flex justify-end">
            <Button variant="secondary" onClick={onClose}>Done</Button>
          </div>
        </>
      }
    >
      <div className="space-y-5">
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-xl bg-red-500/10 border border-red-500/20 p-3">
            <p className="text-xs text-red-400 font-medium">Actual Absents</p>
            <p className="text-xl font-bold text-red-300">{summary.actual}</p>
          </div>
          <div className="rounded-xl bg-amber-500/10 border border-amber-400/20 p-3">
            <p className="text-xs text-amber-300 font-medium">Friday Absents</p>
            <p className="text-xl font-bold text-amber-200">{summary.counted.length}</p>
          </div>
          <div className="rounded-xl bg-white/[0.03] border border-white/10 p-3">
            <p className="text-xs text-slate-400 font-medium">Total Combined</p>
            <p className="text-xl font-bold text-slate-100">{summary.total}</p>
          </div>
        </div>

        <p className="text-xs text-slate-400">
          Waiving a Friday removes it from the count. Actual absents are never changed here.
        </p>

        <div className="space-y-2">
          {rows.length === 0 ? (
            <p className="text-sm text-slate-400 py-4 text-center">No Friday absents in this range.</p>
          ) : rows.map((friday) => {
            const waived = summary.relieved.includes(friday);
            const manual = manualDates.has(friday);
            return (
              <div key={friday} className="flex items-center justify-between gap-3 rounded-xl border border-white/10 p-3">
                <div className="min-w-0">
                  <p className={`text-sm font-medium ${waived ? 'text-slate-400 line-through' : 'text-slate-100'}`}>{formatDate(friday)}</p>
                  <p className="text-xs text-slate-400">
                    {waived ? 'Waived by admin' : manual ? 'Added manually' : 'Auto-linked from an absent'}
                  </p>
                </div>
                {manual ? (
                  <button
                    onClick={() => run(() => supabase.from('friday_absent_adjustments').delete()
                      .eq('employee_id', employeeId).eq('friday_date', friday))}
                    disabled={busy}
                    className="p-2 rounded-lg text-red-400 hover:bg-red-500/15 transition-colors disabled:opacity-50"
                    title="Remove"
                  >
                    <Trash2 size={15} />
                  </button>
                ) : waived ? (
                  <Button size="sm" variant="secondary" onClick={() => restore(friday)} disabled={busy}>Restore</Button>
                ) : (
                  <Button size="sm" variant="secondary" onClick={() => waive(friday)} disabled={busy}>Waive</Button>
                )}
              </div>
            );
          })}
        </div>

        <div className="rounded-xl border border-dashed border-white/15 p-3 space-y-3">
          <p className="text-sm font-medium text-slate-200">Add an extra Friday absent</p>
          <div className="flex gap-2">
            <Field label="Friday date">
              <DateField value={manualDate} min={rangeStart} max={rangeEnd} onChange={setManualDate} />
            </Field>
            <div className="flex items-end">
              <Button size="sm" onClick={addManual} disabled={busy || !manualDate}>Add Friday</Button>
            </div>
          </div>
        </div>

        {error && <p className="text-sm text-red-400">{error}</p>}
      </div>
    </Modal>
  );
}
