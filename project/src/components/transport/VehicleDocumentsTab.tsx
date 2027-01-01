import { useCallback, useEffect, useState } from 'react';
import { FileText, Plus, Trash2, Eye, Lock, LockOpen } from 'lucide-react';
import { supabase, type VehicleDocument } from '@/lib/supabase';
import { formatDate } from '@/lib/format';
import { openStoredFile } from '@/lib/attachments';
import { deleteFromR2 } from '@/lib/r2';
import { useDraftAttachment } from '@/lib/useDraftAttachment';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import { Field, Input, Select } from '@/components/ui/FormField';
import AttachmentField from '@/components/ui/AttachmentField';
import DateField from '@/components/ui/DateField';
import EmptyState from '@/components/ui/EmptyState';
import FileActionButtons from '@/components/ui/FileActionButtons';

const docTypeLabels: Record<VehicleDocument['doc_type'], string> = {
  registration: 'Registration',
  insurance: 'Insurance',
  driver_id: 'Driver ID',
  other: 'Other',
};

function expiryBadge(expiry: string | null) {
  if (!expiry) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = Math.round((new Date(`${expiry}T00:00:00`).getTime() - today.getTime()) / 86400000);
  if (days < 0) return { label: 'Expired', className: 'bg-red-500/10 text-red-400 border-red-500/30' };
  if (days <= 30) return { label: `Expires in ${days} day${days === 1 ? '' : 's'}`, className: 'bg-amber-500/10 text-amber-300 border-amber-400/30' };
  return { label: `Valid until ${formatDate(expiry)}`, className: 'bg-emerald-500/10 text-emerald-300 border-emerald-400/30' };
}

export default function VehicleDocumentsTab({ vehicleId, canManage }: { vehicleId: string; canManage: boolean }) {
  const [docs, setDocs] = useState<VehicleDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    let query = supabase
      .from('vehicle_documents')
      .select('*')
      .eq('vehicle_id', vehicleId)
      .order('created_at', { ascending: false });
    // Custom auth has no Supabase session, so RLS cannot know the caller's
    // role — non-admins fetch only rows not flagged admin-only.
    if (!canManage) query = query.eq('admin_only', false);
    const { data, error } = await query;
    if (error) setLoadError('Could not load documents. Please try again.');
    setDocs((data ?? []) as VehicleDocument[]);
    setLoading(false);
  }, [vehicleId, canManage]);

  useEffect(() => { load(); }, [load]);

  const remove = async (doc: VehicleDocument) => {
    if (!confirm(`Delete "${doc.title || 'this document'}"?`)) return;
    setActionError('');
    const { error } = await supabase.from('vehicle_documents').delete().eq('id', doc.id);
    if (error) { setActionError('Could not delete the document. Please try again.'); return; }
    if (doc.file_path) await deleteFromR2(doc.file_path).catch(() => {});
    load();
  };

  const toggleAdminOnly = async (doc: VehicleDocument) => {
    setActionError('');
    const { error } = await supabase.from('vehicle_documents').update({ admin_only: !doc.admin_only }).eq('id', doc.id);
    if (error) { setActionError('Could not update the document. Please try again.'); return; }
    load();
  };

  const view = (path: string) => {
    setActionError('');
    openStoredFile(path).catch(() => setActionError('Could not open that file. Please try again.'));
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-slate-200">Vehicle documents</h2>
        {canManage && <Button size="sm" icon={<Plus size={14} />} onClick={() => setAdding(true)}>Add Document</Button>}
      </div>

      {loadError && <p className="text-sm text-red-400">{loadError}</p>}
      {actionError && <p className="text-sm text-red-400">{actionError}</p>}

      {loading ? (
        <div className="flex justify-center py-12"><div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" /></div>
      ) : docs.length === 0 ? (
        <EmptyState icon={FileText} title="No documents yet" message="Add the registration, insurance, and driver documents for this vehicle." />
      ) : (
        <div className="space-y-2">
          {docs.map((doc) => {
            const badge = expiryBadge(doc.expiry_date);
            return (
              <div key={doc.id} className="glass bg-white/[0.055] rounded-xl border border-white/10 shadow-sm p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-semibold text-slate-100 truncate">{doc.title}</p>
                  <p className="text-xs text-slate-400">{docTypeLabels[doc.doc_type]} · Added {formatDate(doc.created_at.slice(0, 10))}</p>
                  {badge && <span className={`inline-block px-2 py-0.5 text-xs font-medium rounded-full border ${badge.className}`}>{badge.label}</span>}
                  {canManage && (
                    <button
                      onClick={() => toggleAdminOnly(doc)}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium rounded-full border transition-colors ${doc.admin_only ? 'bg-rose-500/10 text-rose-300 border-rose-400/30 hover:bg-rose-500/20' : 'bg-white/[0.04] text-slate-400 border-white/10 hover:bg-white/[0.08]'}`}
                      title={doc.admin_only ? 'Visible to admins only — click to share with supervisors' : 'Visible to everyone — click to restrict to admins'}
                    >
                      {doc.admin_only ? <Lock size={11} /> : <LockOpen size={11} />}
                      {doc.admin_only ? 'Admin only' : 'All staff'}
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-1 flex-shrink-0">
                  <button onClick={() => view(doc.file_path)} className="p-2 rounded-lg text-blue-300 hover:bg-blue-500/15 transition-colors" title="View file">
                    <Eye size={15} />
                  </button>
                  <FileActionButtons path={doc.file_path} title={doc.title} onError={setActionError} />
                  {canManage && (
                    <button onClick={() => remove(doc)} className="p-2 rounded-lg text-red-400 hover:bg-red-500/15 transition-colors" title="Delete">
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {adding && (
        <AddVehicleDocumentModal
          vehicleId={vehicleId}
          onClose={() => setAdding(false)}
          onSaved={() => { setAdding(false); load(); }}
        />
      )}
    </div>
  );
}

function AddVehicleDocumentModal({ vehicleId, onClose, onSaved }: { vehicleId: string; onClose: () => void; onSaved: () => void }) {
  const attachment = useDraftAttachment('transport', vehicleId);
  const [form, setForm] = useState({ doc_type: 'registration' as VehicleDocument['doc_type'], title: '', expiry_date: '', admin_only: false });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const close = () => {
    void attachment.discard();
    onClose();
  };

  const save = async () => {
    setError('');
    if (!form.title.trim()) { setError('Enter a title for the document.'); return; }
    if (!attachment.path) { setError('Attach the document file (PDF or image).'); return; }
    setSaving(true);
    const { error: dbError } = await supabase.from('vehicle_documents').insert({
      vehicle_id: vehicleId,
      doc_type: form.doc_type,
      title: form.title.trim(),
      expiry_date: form.expiry_date || null,
      file_path: attachment.path,
      admin_only: form.admin_only,
    });
    setSaving(false);
    if (dbError) { setError('Could not save the document. Please try again.'); return; }
    onSaved();
  };

  return (
    <Modal open onClose={close} title="Add Vehicle Document"
      footer={
        <>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={close}>Cancel</Button>
            <Button onClick={save} loading={saving} disabled={attachment.uploading}>Save Document</Button>
          </div>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Document Type">
          <Select value={form.doc_type} onChange={(e) => setForm({ ...form, doc_type: e.target.value as VehicleDocument['doc_type'] })}>
            {Object.entries(docTypeLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
        <Field label="Title">
          <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Insurance 2026" />
        </Field>
        <Field label="Expiry Date (optional)">
          <DateField value={form.expiry_date} onChange={(v) => setForm({ ...form, expiry_date: v })} />
        </Field>
        <label className="flex items-center gap-3 p-3 rounded-xl border border-white/10 bg-white/[0.03] cursor-pointer hover:bg-white/[0.06] transition-colors">
          <input
            type="checkbox"
            checked={form.admin_only}
            onChange={(e) => setForm({ ...form, admin_only: e.target.checked })}
            className="w-4 h-4 accent-amber-500 flex-shrink-0"
          />
          <span className="flex items-center gap-1.5 text-sm font-medium text-slate-200">
            <Lock size={14} className="text-rose-300" />
            Admin Only (hide from supervisors)
          </span>
        </label>
        <AttachmentField
          value={attachment.path}
          uploading={attachment.uploading}
          onSelect={attachment.select}
          onRemove={attachment.discard}
          label="Attach PDF or image"
        />
        {(error || attachment.error) && <p className="text-sm text-red-400">{error || attachment.error}</p>}
      </div>
    </Modal>
  );
}
