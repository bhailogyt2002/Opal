import { useCallback, useEffect, useMemo, useState } from 'react';
import { Eye, Fuel, Plus, Trash2 } from 'lucide-react';
import { supabase, type PetrolBill } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { logActivity } from '@/lib/activityLog';
import { formatCurrency, formatDate } from '@/lib/format';
import { openStoredFile } from '@/lib/attachments';
import { deleteFromR2 } from '@/lib/r2';
import { useDraftAttachment } from '@/lib/useDraftAttachment';
import BillScanButton from '@/components/BillScanButton';
import type { ScannedBill } from '@/lib/billScan';
import { useI18n } from '@/i18n';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import { Field, Input, Select, Textarea } from '@/components/ui/FormField';
import AttachmentField from '@/components/ui/AttachmentField';
import DateField from '@/components/ui/DateField';
import EmptyState from '@/components/ui/EmptyState';
import FileActionButtons from '@/components/ui/FileActionButtons';

function monthLabel(month: string): string {
  return new Date(`${month}-01T00:00:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
}

type Assignment = { driver_id: string; driver_name: string; taken_at: string; returned_at: string | null };

/** The driver who held the vehicle on the given date, based on the handover log. */
function driverOnDate(rows: Assignment[], date: string): Assignment | null {
  if (!date) return null;
  const day = date.slice(0, 10);
  const covering = rows.find(
    (r) => r.taken_at.slice(0, 10) <= day && (!r.returned_at || r.returned_at.slice(0, 10) >= day),
  );
  if (covering) return covering;
  return rows.find((r) => r.taken_at.slice(0, 10) <= day) ?? null;
}

export default function PetrolBillsTab({ vehicleId, canManage }: { vehicleId: string; canManage: boolean }) {
  const { user } = useAuth();
  const { t } = useI18n();
  const [bills, setBills] = useState<PetrolBill[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [adding, setAdding] = useState(false);
  const [monthFilter, setMonthFilter] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    const { data, error } = await supabase
      .from('petrol_bills')
      .select('*')
      .eq('vehicle_id', vehicleId)
      .order('bill_date', { ascending: false });
    if (error) setLoadError(t('vh.errLoad'));
    setBills((data ?? []) as PetrolBill[]);
    setLoading(false);
  }, [vehicleId, t]);

  useEffect(() => { load(); }, [load]);

  const monthly = useMemo(() => {
    const map = new Map<string, { liters: number; amount: number; count: number }>();
    bills.forEach((b) => {
      const cur = map.get(b.bill_month) ?? { liters: 0, amount: 0, count: 0 };
      cur.liters += Number(b.liters);
      cur.amount += Number(b.amount);
      cur.count += 1;
      map.set(b.bill_month, cur);
    });
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [bills]);

  const monthOptions = useMemo(() => {
    const set = new Set(bills.map((b) => b.bill_month));
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [bills]);

  const shownBills = useMemo(() => {
    if (monthFilter === 'all') return bills;
    return bills.filter((b) => b.bill_month === monthFilter);
  }, [bills, monthFilter]);

  const shownMonthly = monthFilter === 'all'
    ? monthly
    : monthly.filter(([m]) => m === monthFilter);

  const remove = async (bill: PetrolBill) => {
    if (!confirm(t('pb.confirmDelete'))) return;
    setActionError('');
    const { error } = await supabase.from('petrol_bills').delete().eq('id', bill.id);
    if (error) { setActionError(t('pb.errDelete')); return; }
    if (bill.file_path) await deleteFromR2(bill.file_path).catch(() => {});
    void logActivity({
      actor: user,
      module: 'transport',
      action: 'fuel_delete',
      entityId: bill.id,
      summary: `Deleted petrol bill (${bill.currency || 'AED'} ${Number(bill.amount).toFixed(2)}, ${Number(bill.liters).toFixed(1)} L)`,
      meta: { vehicle_id: vehicleId, amount: bill.amount, liters: bill.liters, station: bill.station ?? null },
    });
    load();
  };

  const view = (path: string) => {
    setActionError('');
    openStoredFile(path).catch(() => setActionError(t('pb.errOpen')));
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-slate-200">{t('pb.title')}</h2>
        <div className="flex items-center gap-2">
          {bills.length > 0 && (
            <Select
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="w-44"
              aria-label="Petrol bill month"
            >
              {monthFilter !== 'all' && !monthOptions.includes(monthFilter) && (
                <option value={monthFilter}>{monthLabel(monthFilter)}</option>
              )}
              {monthOptions.map((m) => (
                <option key={m} value={m}>{monthLabel(m)}</option>
              ))}
              <option value="all">All Months</option>
            </Select>
          )}
          <Button size="sm" icon={<Plus size={14} />} onClick={() => setAdding(true)}>{t('pb.add')}</Button>
        </div>
      </div>

      {loadError && <p className="text-sm text-red-400">{loadError}</p>}
      {actionError && <p className="text-sm text-red-400">{actionError}</p>}

      {loading ? (
        <div className="flex justify-center py-12"><div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" /></div>
      ) : bills.length === 0 ? (
        <EmptyState icon={Fuel} title={t('pb.empty')} message={t('pb.emptyMsg')} />
      ) : (
        <>
          {shownMonthly.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {shownMonthly.map(([month, totals]) => (
              <div key={month} className="glass bg-white/[0.055] rounded-xl border border-white/10 shadow-sm p-4">
                <p className="text-xs font-medium text-slate-400">{monthLabel(month)}</p>
                <p className="text-lg font-bold text-slate-100 mt-1">{formatCurrency(totals.amount)}</p>
                <p className="text-xs text-slate-400">{totals.liters.toFixed(1)} L · {totals.count}</p>
              </div>
              ))}
            </div>
          )}

          <div className="space-y-2">
            {shownBills.map((bill) => (
              <div key={bill.id} className="glass bg-white/[0.055] rounded-xl border border-white/10 shadow-sm p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-100">{formatDate(bill.bill_date)} · {bill.station || t('pb.station')}</p>
                  <p className="text-xs text-slate-400">{Number(bill.liters).toFixed(1)} L · {bill.notes || t('pb.noNotes')}</p>
                  {bill.driver_name && <p className="text-xs text-amber-300 mt-0.5">{t('pb.driverLabel')}: {bill.driver_name}</p>}
                </div>
                <div className="flex items-center gap-3 flex-shrink-0">
                  <span className="text-sm font-bold text-slate-100">{formatCurrency(bill.amount, bill.currency)}</span>
                  {bill.file_path && (
                    <button onClick={() => view(bill.file_path)} className="p-2 rounded-lg text-blue-300 hover:bg-blue-500/15 transition-colors" title={t('pb.viewBill')}>
                      <Eye size={15} />
                    </button>
                  )}
                  {bill.file_path && (
                    <FileActionButtons path={bill.file_path} title={`Petrol bill ${formatDate(bill.bill_date)}`} onError={setActionError} />
                  )}
                  {canManage && (
                    <button onClick={() => remove(bill)} className="p-2 rounded-lg text-red-400 hover:bg-red-500/15 transition-colors" title={t('pb.delete')}>
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {adding && (
        <AddPetrolBillModal
          vehicleId={vehicleId}
          onClose={() => setAdding(false)}
          onSaved={() => { setAdding(false); load(); }}
        />
      )}
    </div>
  );
}

export function AddPetrolBillModal({
  vehicleId,
  driverId,
  driverName,
  lockDriver = false,
  onClose,
  onSaved,
}: {
  vehicleId: string;
  driverId?: string;
  driverName?: string;
  lockDriver?: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { user } = useAuth();
  const { t } = useI18n();
  const attachment = useDraftAttachment('transport', vehicleId);
  const [form, setForm] = useState({
    bill_date: new Date().toISOString().slice(0, 10), liters: '', amount: '', station: '', notes: '',
  });
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [chosenDriver, setChosenDriver] = useState(driverId ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [scanFile, setScanFile] = useState<File | null>(null);

  const applyFuelScan = (d: ScannedBill) => {
    setForm((f) => ({
      ...f,
      station: d.vendor || f.station,
      bill_date: d.date || f.bill_date,
      amount: d.total || f.amount,
      liters: d.liters || f.liters,
      notes: [f.notes.trim(), d.location, d.pricePerLiter ? `Price/L ${d.pricePerLiter}` : ''].filter(Boolean).join(' · '),
    }));
  };

  useEffect(() => {
    if (lockDriver) return;
    let active = true;
    (async () => {
      const { data, error: rowsError } = await supabase
        .from('vehicle_assignments')
        .select('driver_id, driver_name, taken_at, returned_at')
        .eq('vehicle_id', vehicleId)
        .order('taken_at', { ascending: false })
        .limit(200);
      if (!active) return;
      if (rowsError) console.error('Petrol bills: handover rows', rowsError.message);
      else setAssignments((data ?? []) as Assignment[]);
    })();
    return () => { active = false; };
  }, [vehicleId, lockDriver]);

  useEffect(() => {
    if (lockDriver) return;
    const match = driverOnDate(assignments, form.bill_date);
    setChosenDriver(match ? match.driver_id : '');
  }, [assignments, form.bill_date, lockDriver]);

  const close = () => {
    void attachment.discard();
    onClose();
  };

  const driverOptions = useMemo(() => {
    const map = new Map<string, string>();
    assignments.forEach((a) => { if (!map.has(a.driver_id)) map.set(a.driver_id, a.driver_name); });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [assignments]);

  const driverLabel = useMemo(() => {
    if (lockDriver) return driverName ?? '';
    return driverOptions.find((d) => d.id === chosenDriver)?.name ?? '';
  }, [lockDriver, driverName, driverOptions, chosenDriver]);

  const save = async () => {
    setError('');
    const liters = Number(form.liters);
    const amount = Number(form.amount);
    if (!form.bill_date) { setError(t('pb.errDate')); return; }
    if (!(liters >= 0) || form.liters === '') { setError(t('pb.errLiters')); return; }
    if (!(amount > 0)) { setError(t('pb.errAmount')); return; }
    if (!attachment.path) { setError(t('pb.errAttachment')); return; }
    setSaving(true);
    const stationTrimmed = form.station.trim();
    const { data: insertedBill, error: dbError } = await supabase
      .from('petrol_bills')
      .insert({
        vehicle_id: vehicleId,
        bill_month: form.bill_date.slice(0, 7),
        bill_date: form.bill_date,
        liters,
        amount,
        currency: 'AED',
        station: stationTrimmed,
        notes: form.notes.trim(),
        file_path: attachment.path,
        driver_id: chosenDriver || null,
        driver_name: driverLabel,
      })
      .select('id')
      .single();
    setSaving(false);
    if (dbError) { setError(t('pb.errSave')); return; }
    void logActivity({
      actor: user,
      module: 'transport',
      action: 'fuel_submit',
      entityId: insertedBill?.id ?? null,
      summary: `Added petrol bill: AED ${amount.toFixed(2)} (${liters.toFixed(1)} L)${stationTrimmed ? ` at ${stationTrimmed}` : ''}`,
      meta: {
        vehicle_id: vehicleId,
        bill_date: form.bill_date,
        liters,
        amount,
        currency: 'AED',
        station: stationTrimmed || null,
        driver_id: chosenDriver || null,
        driver_name: driverLabel || null,
      },
    });
    onSaved();
  };

  return (
    <Modal open onClose={close} title={t('pb.add')}
      footer={
        <>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={close}>{t('vh.cancel')}</Button>
            <Button onClick={save} loading={saving} disabled={attachment.uploading}>{t('pb.save')}</Button>
          </div>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('pb.billDate')}>
            <DateField value={form.bill_date} onChange={(v) => setForm({ ...form, bill_date: v })} />
          </Field>
          <Field label={t('pb.litres')}>
            <Input type="number" min="0" step="0.01" value={form.liters} onChange={(e) => setForm({ ...form, liters: e.target.value })} placeholder="0.00" />
          </Field>
          <Field label={t('pb.amount')}>
            <Input type="number" min="0" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="0.00" />
          </Field>
          <Field label={t('pb.station')}>
            <Input value={form.station} onChange={(e) => setForm({ ...form, station: e.target.value })} placeholder={t('pb.station')} />
          </Field>
        </div>

        {lockDriver ? (
          <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">{t('pb.driver')}</p>
            <p className="text-sm font-medium text-slate-100 mt-1">{driverName || t('pb.noDriver')}</p>
          </div>
        ) : (
          <Field label={t('pb.driver')}>
            <Select value={chosenDriver} onChange={(e) => setChosenDriver(e.target.value)}>
              <option value="">{t('pb.noDriver')}</option>
              {driverOptions.map((d) => (
                <option key={d.id} value={d.id}>{d.name || t('pb.noDriver')}</option>
              ))}
            </Select>
          </Field>
        )}

        <Field label={t('pb.notes')}>
          <Textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        </Field>
        <AttachmentField
          value={attachment.path}
          uploading={attachment.uploading}
          onSelect={(f) => { setScanFile(f); void attachment.select(f); }}
          onRemove={() => { setScanFile(null); void attachment.discard(); }}
          label={t('pb.attach')}
        />
        <BillScanButton file={scanFile} fuel onScan={applyFuelScan} />
        {(error || attachment.error) && <p className="text-sm text-red-400">{error || attachment.error}</p>}
      </div>
    </Modal>
  );
}