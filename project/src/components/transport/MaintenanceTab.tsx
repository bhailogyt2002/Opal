import { useCallback, useEffect, useState } from 'react';
import { Eye, Plus, Trash2, Wrench } from 'lucide-react';
import { supabase, type MaintenanceLog } from '@/lib/supabase';
import { formatCurrency, formatDate } from '@/lib/format';
import { openStoredFile } from '@/lib/attachments';
import { deleteFromR2 } from '@/lib/r2';
import { useDraftAttachment } from '@/lib/useDraftAttachment';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import { Field, Input, Textarea } from '@/components/ui/FormField';
import AttachmentField from '@/components/ui/AttachmentField';
import DateField from '@/components/ui/DateField';
import EmptyState from '@/components/ui/EmptyState';
import FileActionButtons from '@/components/ui/FileActionButtons';

export default function MaintenanceTab({ vehicleId, canManage }: { vehicleId: string; canManage: boolean }) {
  const [logs, setLogs] = useState<MaintenanceLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    const { data, error } = await supabase
      .from('maintenance_logs')
      .select('*')
      .eq('vehicle_id', vehicleId)
      .order('service_date', { ascending: false });
    if (error) setLoadError('Could not load maintenance logs. Please try again.');
    setLogs((data ?? []) as MaintenanceLog[]);
    setLoading(false);
  }, [vehicleId]);

  useEffect(() => { load(); }, [load]);

  const remove = async (log: MaintenanceLog) => {
    if (!confirm('Delete this maintenance entry?')) return;
    setActionError('');
    const { error } = await supabase.from('maintenance_logs').delete().eq('id', log.id);
    if (error) { setActionError('Could not delete the entry. Please try again.'); return; }
    if (log.file_path) await deleteFromR2(log.file_path).catch(() => {});
    load();
  };

  const view = (path: string) => {
    setActionError('');
    openStoredFile(path).catch(() => setActionError('Could not open that file. Please try again.'));
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-slate-200">Maintenance log</h2>
        {canManage && <Button size="sm" icon={<Plus size={14} />} onClick={() => setAdding(true)}>Add Service</Button>}
      </div>

      {loadError && <p className="text-sm text-red-400">{loadError}</p>}
      {actionError && <p className="text-sm text-red-400">{actionError}</p>}

      {loading ? (
        <div className="flex justify-center py-12"><div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" /></div>
      ) : logs.length === 0 ? (
        <EmptyState icon={Wrench} title="No service history" message="Log oil changes, repairs, and inspections to keep track of upkeep." />
      ) : (
        <div className="space-y-2">
          {logs.map((log) => (
            <div key={log.id} className="glass bg-white/[0.055] rounded-xl border border-white/10 shadow-sm p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <p className="text-sm font-semibold text-slate-100">{log.service_type} · {formatDate(log.service_date)}</p>
                <p className="text-xs text-slate-400">
                  {log.vendor || 'No vendor'}
                  {log.odometer_km !== null && ` · ${Number(log.odometer_km).toLocaleString()} km`}
                  {log.next_due_date && ` · Next due ${formatDate(log.next_due_date)}`}
                </p>
                {log.notes && <p className="text-xs text-slate-400">{log.notes}</p>}
              </div>
              <div className="flex items-center gap-3 flex-shrink-0">
                <span className="text-sm font-bold text-slate-100">{formatCurrency(log.cost)}</span>
                {log.file_path && (
                  <button onClick={() => view(log.file_path)} className="p-2 rounded-lg text-blue-300 hover:bg-blue-500/15 transition-colors" title="View attachment">
                    <Eye size={15} />
                  </button>
                )}
                {log.file_path && (
                  <FileActionButtons path={log.file_path} title={`Maintenance ${log.service_date ?? ''}`.trim()} onError={setActionError} />
                )}
                {canManage && (
                  <button onClick={() => remove(log)} className="p-2 rounded-lg text-red-400 hover:bg-red-500/15 transition-colors" title="Delete">
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {adding && (
        <AddMaintenanceModal
          vehicleId={vehicleId}
          onClose={() => setAdding(false)}
          onSaved={() => { setAdding(false); load(); }}
        />
      )}
    </div>
  );
}

function AddMaintenanceModal({ vehicleId, onClose, onSaved }: { vehicleId: string; onClose: () => void; onSaved: () => void }) {
  const attachment = useDraftAttachment('transport', vehicleId);
  const [form, setForm] = useState({
    service_date: new Date().toISOString().slice(0, 10),
    service_type: '',
    odometer_km: '',
    cost: '',
    vendor: '',
    next_due_date: '',
    notes: '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const close = () => {
    void attachment.discard();
    onClose();
  };

  const save = async () => {
    setError('');
    if (!form.service_type.trim()) { setError('Describe the service, for example "Oil change".'); return; }
    const cost = form.cost === '' ? 0 : Number(form.cost);
    if (!(cost >= 0)) { setError('Enter a valid cost.'); return; }
    const odometer = form.odometer_km === '' ? null : Number(form.odometer_km);
    if (odometer !== null && !(odometer >= 0)) { setError('Enter a valid odometer reading.'); return; }
    setSaving(true);
    const { error: dbError } = await supabase.from('maintenance_logs').insert({
      vehicle_id: vehicleId,
      service_date: form.service_date,
      service_type: form.service_type.trim(),
      odometer_km: odometer,
      cost,
      vendor: form.vendor.trim(),
      next_due_date: form.next_due_date || null,
      notes: form.notes.trim(),
      file_path: attachment.path,
    });
    setSaving(false);
    if (dbError) { setError('Could not save the entry. Please try again.'); return; }
    onSaved();
  };

  return (
    <Modal open onClose={close} title="Add Maintenance Entry" size="lg"
      footer={
        <>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={close}>Cancel</Button>
            <Button onClick={save} loading={saving} disabled={attachment.uploading}>Save Entry</Button>
          </div>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Service Type">
            <Input value={form.service_type} onChange={(e) => setForm({ ...form, service_type: e.target.value })} placeholder="e.g. Oil change" />
          </Field>
          <Field label="Service Date">
            <DateField value={form.service_date} onChange={(v) => setForm({ ...form, service_date: v })} />
          </Field>
          <Field label="Odometer (km)">
            <Input type="number" min="0" value={form.odometer_km} onChange={(e) => setForm({ ...form, odometer_km: e.target.value })} placeholder="Optional" />
          </Field>
          <Field label="Cost (AED)">
            <Input type="number" min="0" step="0.01" value={form.cost} onChange={(e) => setForm({ ...form, cost: e.target.value })} placeholder="0.00" />
          </Field>
          <Field label="Vendor / Workshop">
            <Input value={form.vendor} onChange={(e) => setForm({ ...form, vendor: e.target.value })} />
          </Field>
          <Field label="Next Due Date">
            <DateField value={form.next_due_date} onChange={(v) => setForm({ ...form, next_due_date: v })} />
          </Field>
        </div>
        <Field label="Notes">
          <Textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        </Field>
        <AttachmentField
          value={attachment.path}
          uploading={attachment.uploading}
          onSelect={attachment.select}
          onRemove={attachment.discard}
          label="Attach invoice or report (optional)"
        />
        {(error || attachment.error) && <p className="text-sm text-red-400">{error || attachment.error}</p>}
      </div>
    </Modal>
  );
}
