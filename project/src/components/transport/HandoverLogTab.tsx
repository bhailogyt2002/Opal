import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, Gauge, History, Pencil, Plus, ShieldAlert, ShieldCheck, Trash2 } from 'lucide-react';
import { supabase, type Vehicle, type VehicleAssignment } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/i18n';
import { deleteFromR2, resolveStoredUrls } from '@/lib/r2';
import { formatDateTime12, formatDuration, fromAmPmParts, hoursBetween, toAmPmParts, type AmPmParts, type Meridiem } from '@/lib/datetime';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import { Field, Input, Select, Textarea } from '@/components/ui/FormField';
import EmptyState from '@/components/ui/EmptyState';
import MediaPreview, { usePreviewUrls } from '@/components/ui/MediaPreview';
import PhotoCaptureField from '@/components/transport/PhotoCaptureField';
import { HandoverStatusBadge, HandoverReviewActions } from '@/components/transport/HandoverStatus';

const HOURS = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));

type Status = VehicleAssignment['verification_status'];
type StatusFilter = 'all' | Status;

type Segment = { row: VehicleAssignment; gapHours: number; overlapHours: number };

function buildSegments(rows: VehicleAssignment[]): Segment[] {
  const sorted = [...rows].sort((a, b) => a.taken_at.localeCompare(b.taken_at));
  return sorted.map((row, index) => {
    if (index === 0) return { row, gapHours: 0, overlapHours: 0 };
    const previous = sorted[index - 1];
    if (!previous.returned_at) return { row, gapHours: 0, overlapHours: 0 };
    const diff = (new Date(row.taken_at).getTime() - new Date(previous.returned_at).getTime()) / 3600000;
    return {
      row,
      gapHours: diff > 0.05 ? diff : 0,
      overlapHours: diff < -0.05 ? Math.abs(diff) : 0,
    };
  });
}

function TimeField({ label, value, onChange }: { label: string; value: AmPmParts; onChange: (next: AmPmParts) => void }) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-xs font-semibold text-slate-400 uppercase tracking-wide">{label}</label>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Input type="date" value={value.date} onChange={(e) => onChange({ ...value, date: e.target.value })} />
        <Select value={value.hour} onChange={(e) => onChange({ ...value, hour: e.target.value })}>
          {HOURS.map((h) => <option key={h} value={h}>{h}</option>)}
        </Select>
        <Select value={value.minute} onChange={(e) => onChange({ ...value, minute: e.target.value })}>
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
              {m === 'AM' ? t('vh.am') : t('vh.pm')}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function PhotoStrip({ paths, onOpen }: { paths: string[]; onOpen: (urls: string[], index: number) => void }) {
  const [urls, setUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    if (paths.length === 0) { setUrls({}); return; }
    resolveStoredUrls(paths, 'documents')
      .then((map) => { if (active) setUrls(map); })
      .catch(() => { if (active) setUrls({}); });
    return () => { active = false; };
  }, [paths]);

  if (paths.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-1.5">
      {paths.map((path, index) => (
        <button
          key={path}
          type="button"
          onClick={() => onOpen(paths.map((p) => urls[p]).filter(Boolean), index)}
          className="h-14 w-14 rounded-lg overflow-hidden border border-white/10 bg-white/[0.04] active:scale-95 transition-transform motion-reduce:transition-none"
        >
          {urls[path] ? <img src={urls[path]} alt="" className="h-full w-full object-cover" /> : null}
        </button>
      ))}
    </div>
  );
}

export default function HandoverLogTab({ vehicleId, canManage }: { vehicleId: string; canManage: boolean }) {
  const { user } = useAuth();
  const { t } = useI18n();
  const [rows, setRows] = useState<VehicleAssignment[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [closing, setClosing] = useState<VehicleAssignment | null>(null);
  const [editing, setEditing] = useState<VehicleAssignment | null>(null);
  const [creating, setCreating] = useState(false);
  const [removing, setRemoving] = useState<VehicleAssignment | null>(null);
  const [resolving, setResolving] = useState<VehicleAssignment | null>(null);
  const [deleting, setDeleting] = useState(false);
  const preview = usePreviewUrls();

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    const [rowsRes, vehiclesRes] = await Promise.all([
      supabase.from('vehicle_assignments').select('*').eq('vehicle_id', vehicleId).order('taken_at', { ascending: false }),
      supabase.from('vehicles').select('*').order('name'),
    ]);
    if (rowsRes.error) setLoadError(t('vh.errLoad'));
    if (vehiclesRes.error) console.error('Handover log: vehicles', vehiclesRes.error.message);
    setRows((rowsRes.data ?? []) as VehicleAssignment[]);
    setVehicles((vehiclesRes.data ?? []) as Vehicle[]);
    setLoading(false);
  }, [vehicleId, t]);

  useEffect(() => { void load(); }, [load]);

  const visible = useMemo(
    () => (filter === 'all' ? rows : rows.filter((row) => row.verification_status === filter)),
    [rows, filter],
  );
  const segments = useMemo(() => buildSegments(visible).reverse(), [visible]);
  const openCount = rows.filter((r) => !r.returned_at).length;
  const disputedCount = rows.filter((r) => r.verification_status === 'disputed' && !r.dispute_resolved).length;

  const filters: { id: StatusFilter; label: string; count: number }[] = [
    { id: 'all', label: t('vh.filterAll'), count: rows.length },
    { id: 'pending', label: t('vh.statusPending'), count: rows.filter((r) => r.verification_status === 'pending').length },
    { id: 'confirmed', label: t('vh.statusConfirmed'), count: rows.filter((r) => r.verification_status === 'confirmed').length },
    { id: 'disputed', label: t('vh.statusDisputed'), count: disputedCount },
  ];

  const openPhotos = (urls: string[], index: number) => {
    preview.openPreview(urls.map((url) => ({ url, type: 'image' as const, name: 'Vehicle photo' })), index);
  };

  const confirmDelete = async () => {
    if (!removing || !user) return;
    setDeleting(true);
    setActionError('');
    const { data, error } = await supabase.rpc('fn_admin_delete_assignment', {
      p_admin_id: user.id,
      p_assignment_id: removing.id,
    });
    setDeleting(false);
    if (error || !(data as { success?: boolean } | null)?.success) {
      setActionError(t('vh.errDeleteEntry'));
      setRemoving(null);
      return;
    }
    const paths = [...removing.taken_photos, ...removing.returned_photos];
    await Promise.all(paths.map((p) => deleteFromR2(p).catch(() => {})));
    setRemoving(null);
    void load();
  };

  if (loading) {
    return <div className="flex justify-center py-12"><div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" /></div>;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-semibold text-slate-200">{t('vh.handoverLog')}</h2>
          {openCount > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/30 bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-300">
              <ShieldAlert size={13} /> {t('vh.openBadge')}
            </span>
          )}
          {disputedCount > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-400/30 bg-rose-500/15 px-2.5 py-1 text-xs font-semibold text-rose-300">
              <ShieldAlert size={13} /> {t('vh.disputedBadge')}
            </span>
          )}
        </div>
        {canManage && (
          <Button size="sm" icon={<Plus size={14} />} onClick={() => { setActionError(''); setCreating(true); }}>
            {t('vh.addEntry')}
          </Button>
        )}
      </div>

      {rows.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {filters.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={`min-h-[40px] rounded-full border px-3.5 text-xs font-semibold transition-colors active:scale-95 motion-reduce:transition-none ${
                filter === item.id
                  ? 'border-amber-400/40 bg-amber-500/15 text-amber-200'
                  : 'border-white/10 bg-white/[0.04] text-slate-400 hover:text-slate-200'
              }`}
            >
              {item.label} · {item.count}
            </button>
          ))}
        </div>
      )}

      {loadError && <p className="text-sm text-red-400">{loadError}</p>}
      {actionError && <p className="text-sm text-red-400">{actionError}</p>}

      {segments.length === 0 ? (
        <EmptyState icon={History} title={t('vh.noAssignments')} message={t('vh.noAssignmentsMsg')} />
      ) : (
        <div className="space-y-3">
          {segments.map(({ row, gapHours, overlapHours }) => {
            const km = row.returned_odometer !== null && row.taken_odometer !== null
              ? row.returned_odometer - row.taken_odometer
              : null;
            const showResolution = row.verification_status === 'disputed';
            return (
              <div key={row.id} className="glass bg-white/[0.055] rounded-2xl border border-white/10 shadow-sm p-4 space-y-3">
                {gapHours > 0 && (
                  <p className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-300">
                    <AlertTriangle size={13} /> {t('vh.gap', { duration: formatDuration(gapHours) })}
                  </p>
                )}
                {overlapHours > 0 && (
                  <p className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-300">
                    <AlertTriangle size={13} /> {t('vh.overlap', { duration: formatDuration(overlapHours) })}
                  </p>
                )}

                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-100">{row.driver_name || '—'}</p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {formatDuration(hoursBetween(row.taken_at, row.returned_at ?? new Date().toISOString()))}
                      {km !== null ? ` · ${km} ${t('vh.km')}` : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <HandoverStatusBadge status={row.verification_status} resolved={row.dispute_resolved} />
                    {!row.returned_at && (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/30 bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-300">
                        <ShieldAlert size={13} /> {t('vh.stillOut')}
                      </span>
                    )}
                    {canManage && (
                      <>
                        <button
                          type="button"
                          onClick={() => { setActionError(''); setEditing(row); }}
                          title={t('vh.editEntry')}
                          className="grid h-11 w-11 place-items-center rounded-xl border border-white/10 bg-white/[0.04] text-slate-300 transition-colors hover:text-white hover:bg-white/10 active:scale-95 motion-reduce:transition-none"
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={() => { setActionError(''); setRemoving(row); }}
                          title={t('vh.deleteEntry')}
                          className="grid h-11 w-11 place-items-center rounded-xl border border-white/10 bg-white/[0.04] text-red-400 transition-colors hover:bg-red-500/15 active:scale-95 motion-reduce:transition-none"
                        >
                          <Trash2 size={15} />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
                  <span>{t('vh.takenAt')}: <span className="text-slate-200">{formatDateTime12(row.taken_at)}</span></span>
                  <ArrowRight size={12} className="text-slate-500 rtl:rotate-180" />
                  <span>{t('vh.returnedAt')}: <span className="text-slate-200">{formatDateTime12(row.returned_at)}</span></span>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
                  <span className="inline-flex items-center gap-1"><Gauge size={13} /> {row.taken_odometer ?? '—'} {t('vh.km')}</span>
                  {row.returned_odometer !== null && (
                    <span className="inline-flex items-center gap-1"><Gauge size={13} /> {row.returned_odometer} {t('vh.km')}</span>
                  )}
                  <span className={row.ack_previous ? 'text-emerald-300' : 'text-slate-500'}>
                    {row.ack_previous ? t('vh.ackYes') : t('vh.ackNo')}
                  </span>
                </div>

                {row.verification_status === 'confirmed' && row.confirmed_by_name && (
                  <p className="inline-flex items-center gap-1.5 text-xs text-emerald-300">
                    <ShieldCheck size={13} />
                    {t('vh.confirmedBy', { name: row.confirmed_by_name, time: formatDateTime12(row.confirmed_at) })}
                  </p>
                )}

                {row.taken_photos.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">{t('vh.takenPhotos')}</p>
                    <PhotoStrip paths={row.taken_photos} onOpen={openPhotos} />
                  </div>
                )}

                {row.returned_photos.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">{t('vh.returnedPhotos')}</p>
                    <PhotoStrip paths={row.returned_photos} onOpen={openPhotos} />
                  </div>
                )}

                {row.taken_notes && <p className="text-xs text-slate-300">{row.taken_notes}</p>}
                {row.returned_notes && <p className="text-xs text-slate-300">{row.returned_notes}</p>}

                {showResolution && (
                  <div className="space-y-2 rounded-xl border border-rose-400/25 bg-rose-500/10 p-3">
                    <p className="text-xs font-semibold text-rose-300">{t('vh.disputed')}</p>
                    <p className="text-xs text-slate-200">{row.dispute_reason || '—'}</p>
                    {row.dispute_resolved ? (
                      <div className="space-y-0.5 border-t border-white/10 pt-2">
                        <p className="text-xs font-semibold text-emerald-300">{t('vh.resolution')}</p>
                        <p className="text-xs text-slate-200">{row.resolution_note}</p>
                        <p className="text-[11px] text-slate-400">
                          {t('vh.resolvedBy', { name: row.resolved_by_name || '—', time: formatDateTime12(row.resolved_at) })}
                        </p>
                      </div>
                    ) : canManage ? (
                      <Button size="sm" variant="secondary" className="min-h-[44px]" onClick={() => { setActionError(''); setResolving(row); }}>
                        {t('vh.resolveObjection')}
                      </Button>
                    ) : null}
                  </div>
                )}

                {row.closed_by_admin && (
                  <div className="rounded-xl border border-amber-400/25 bg-amber-500/10 p-2.5">
                    <p className="text-xs font-semibold text-amber-300">{t('vh.closedByAdmin')}</p>
                    <p className="text-xs text-slate-300 mt-0.5">{row.admin_note}</p>
                  </div>
                )}

                {row.verification_status === 'pending' && user && (
                  <div className="border-t border-white/10 pt-3">
                    <HandoverReviewActions
                      userId={user.id}
                      assignment={row}
                      onDone={() => { setActionError(''); void load(); }}
                      onError={setActionError}
                    />
                  </div>
                )}

                {!row.returned_at && canManage && (
                  <Button size="sm" variant="secondary" className="min-h-[44px]" onClick={() => { setActionError(''); setClosing(row); }}>
                    {t('vh.closeAssignment')}
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {closing && user && (
        <CloseAssignmentModal
          adminId={user.id}
          assignment={closing}
          onClose={() => setClosing(null)}
          onSaved={() => { setClosing(null); void load(); }}
          onError={setActionError}
        />
      )}

      {resolving && user && (
        <ResolveDisputeModal
          adminId={user.id}
          assignment={resolving}
          onClose={() => setResolving(null)}
          onSaved={() => { setResolving(null); void load(); }}
          onError={setActionError}
        />
      )}

      {(creating || editing) && user && (
        <AssignmentFormModal
          adminId={user.id}
          assignment={editing}
          vehicles={vehicles}
          defaultVehicleId={vehicleId}
          onClose={() => { setEditing(null); setCreating(false); }}
          onSaved={() => { setEditing(null); setCreating(false); void load(); }}
          onError={setActionError}
        />
      )}

      {removing && (
        <Modal open onClose={() => setRemoving(null)} title={t('vh.deleteEntry')}
          footer={
            <>
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={() => setRemoving(null)}>{t('vh.cancel')}</Button>
                <Button variant="danger" onClick={confirmDelete} loading={deleting}>{t('vh.deleteEntry')}</Button>
              </div>
            </>
          }
        >
          <div className="space-y-4">
            <p className="text-sm text-slate-300">{t('vh.confirmDeleteEntry', { name: removing.driver_name || '—' })}</p>
            <p className="text-xs text-slate-400">{t('vh.confirmDeleteHint')}</p>
          </div>
        </Modal>
      )}

      <MediaPreview
        items={preview.previewItems}
        index={preview.previewIndex}
        setIndex={preview.setPreviewIndex}
        open={preview.previewOpen}
        onClose={preview.closePreview}
      />
    </div>
  );
}

function AssignmentFormModal({
  adminId,
  assignment,
  vehicles,
  defaultVehicleId,
  onClose,
  onSaved,
  onError,
}: {
  adminId: string;
  assignment: VehicleAssignment | null;
  vehicles: Vehicle[];
  defaultVehicleId: string;
  onClose: () => void;
  onSaved: () => void;
  onError: (message: string) => void;
}) {
  const { t } = useI18n();
  const [vehicleId, setVehicleId] = useState(assignment?.vehicle_id ?? defaultVehicleId);
  const [driverName, setDriverName] = useState(assignment?.driver_name ?? '');
  const [taken, setTaken] = useState<AmPmParts>(() => toAmPmParts(assignment?.taken_at ?? null));
  const [returned, setReturned] = useState<AmPmParts>(() => toAmPmParts(assignment?.returned_at ?? null));
  const [isReturned, setIsReturned] = useState(Boolean(assignment?.returned_at));
  const [status, setStatus] = useState<Status>(assignment?.verification_status ?? 'confirmed');
  const [disputeReason, setDisputeReason] = useState(assignment?.dispute_reason ?? '');
  const [resolutionNote, setResolutionNote] = useState(assignment?.resolution_note ?? '');
  const [takenOdometer, setTakenOdometer] = useState(assignment?.taken_odometer !== null && assignment?.taken_odometer !== undefined ? String(assignment.taken_odometer) : '');
  const [returnedOdometer, setReturnedOdometer] = useState(assignment?.returned_odometer !== null && assignment?.returned_odometer !== undefined ? String(assignment.returned_odometer) : '');
  const [takenPhotos, setTakenPhotos] = useState<string[]>(assignment?.taken_photos ?? []);
  const [returnedPhotos, setReturnedPhotos] = useState<string[]>(assignment?.returned_photos ?? []);
  const [takenNotes, setTakenNotes] = useState(assignment?.taken_notes ?? '');
  const [returnedNotes, setReturnedNotes] = useState(assignment?.returned_notes ?? '');
  const [ackPrevious, setAckPrevious] = useState(assignment?.ack_previous ?? false);
  const [adminNote, setAdminNote] = useState(assignment?.admin_note ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const statusOptions: { id: Status; label: string }[] = [
    { id: 'pending', label: t('vh.statusPending') },
    { id: 'confirmed', label: t('vh.statusConfirmed') },
    { id: 'disputed', label: t('vh.statusDisputed') },
  ];

  const save = async () => {
    setError('');
    if (!driverName.trim()) { setError(t('vh.errDriverName')); return; }
    const takenAt = fromAmPmParts(taken);
    if (!takenAt) { setError(t('vh.errTakenAt')); return; }
    const returnedAt = isReturned ? fromAmPmParts(returned) : null;
    if (isReturned && !returnedAt) { setError(t('vh.errReturnedAt')); return; }
    if (status === 'disputed' && !disputeReason.trim()) { setError(t('vh.errDisputeReason')); return; }

    const startKm = takenOdometer === '' ? null : Math.round(Number(takenOdometer));
    const endKm = returnedOdometer === '' ? null : Math.round(Number(returnedOdometer));
    if (startKm !== null && !(startKm >= 0)) { setError(t('vh.errOdometer')); return; }
    if (endKm !== null && !(endKm >= 0)) { setError(t('vh.errOdometer')); return; }
    if (startKm !== null && endKm !== null && endKm < startKm) { setError(t('vh.errOdometerDecrease')); return; }
    if (returnedAt && takenAt && new Date(returnedAt).getTime() < new Date(takenAt).getTime()) {
      setError(t('vh.errReturnBeforeTake'));
      return;
    }

    setSaving(true);
    const { data, error: rpcError } = await supabase.rpc('fn_admin_save_assignment', {
      p_admin_id: adminId,
      p_assignment_id: assignment?.id ?? null,
      p_vehicle_id: vehicleId,
      p_driver_name: driverName.trim(),
      p_taken_at: takenAt,
      p_taken_odometer: startKm,
      p_taken_photos: takenPhotos,
      p_taken_notes: takenNotes.trim(),
      p_ack_previous: ackPrevious,
      p_returned_at: returnedAt,
      p_returned_odometer: isReturned ? endKm : null,
      p_returned_photos: isReturned ? returnedPhotos : [],
      p_returned_notes: isReturned ? returnedNotes.trim() : '',
      p_admin_note: adminNote.trim(),
      p_verification_status: status,
      p_dispute_reason: status === 'disputed' ? disputeReason.trim() : '',
      p_resolution_note: status === 'disputed' ? resolutionNote.trim() : '',
    });
    setSaving(false);

    const payload = data as { success?: boolean; reason?: string } | null;
    if (rpcError || !payload?.success) {
      const reason = payload?.reason;
      const message =
        reason === 'driver_required' ? t('vh.errDriverName')
          : reason === 'taken_required' ? t('vh.errTakenAt')
            : reason === 'return_before_take' ? t('vh.errReturnBeforeTake')
              : reason === 'odometer_decreased' ? t('vh.errOdometerDecrease')
                : reason === 'invalid_status' ? t('vh.errInvalidStatus')
                  : reason === 'already_open' ? t('vh.errAlreadyOpen')
                    : t('vh.errSaveEntry');
      setError(message);
      onError(message);
      return;
    }
    onSaved();
  };

  return (
    <Modal open onClose={onClose} title={assignment ? t('vh.editEntry') : t('vh.addEntry')}
      footer={
        <>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>{t('vh.cancel')}</Button>
            <Button onClick={save} loading={saving}>{assignment ? t('vh.saveEntry') : t('vh.addEntry')}</Button>
          </div>
        </>
      }
    >
      <div className="space-y-4">
        {!assignment && (
          <Field label={t('vh.vehicle')}>
            <Select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)}>
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>{v.name}{v.registration_no ? ` · ${v.registration_no}` : ''}</option>
              ))}
            </Select>
          </Field>
        )}

        <Field label={t('vh.driverName')}>
          <Input value={driverName} onChange={(e) => setDriverName(e.target.value)} placeholder={t('vh.driverName')} />
        </Field>

        <Field label={t('vh.adminStatus')}>
          <Select value={status} onChange={(e) => setStatus(e.target.value as Status)}>
            {statusOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
          </Select>
        </Field>

        {status === 'disputed' && (
          <>
            <Field label={t('vh.disputeReason')}>
              <Textarea rows={2} value={disputeReason} onChange={(e) => setDisputeReason(e.target.value)} />
            </Field>
            <Field label={t('vh.resolveNote')}>
              <Textarea rows={2} value={resolutionNote} onChange={(e) => setResolutionNote(e.target.value)} />
            </Field>
          </>
        )}

        <TimeField label={t('vh.takenAt')} value={taken} onChange={setTaken} />

        <div className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3">
          <label className="flex min-h-[44px] items-center gap-2.5 cursor-pointer">
            <input type="checkbox" checked={isReturned} onChange={(e) => setIsReturned(e.target.checked)} className="h-5 w-5 accent-amber-500" />
            <span className="text-xs font-semibold text-slate-300">{t('vh.returnedYet')}</span>
          </label>
          {isReturned && <TimeField label={t('vh.returnedAt')} value={returned} onChange={setReturned} />}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label={t('vh.startOdometer')}>
            <Input type="number" min="0" step="1" value={takenOdometer} onChange={(e) => setTakenOdometer(e.target.value)} placeholder="0" />
          </Field>
          <Field label={t('vh.endOdometer')}>
            <Input type="number" min="0" step="1" value={returnedOdometer} onChange={(e) => setReturnedOdometer(e.target.value)} placeholder="0" disabled={!isReturned} />
          </Field>
        </div>

        <PhotoCaptureField ownerId={vehicleId} paths={takenPhotos} onChange={setTakenPhotos} label={t('vh.takenPhotos')} />
        {isReturned && (
          <PhotoCaptureField ownerId={vehicleId} paths={returnedPhotos} onChange={setReturnedPhotos} label={t('vh.returnedPhotos')} />
        )}

        <Field label={t('vh.takenNotes')}>
          <Textarea rows={2} value={takenNotes} onChange={(e) => setTakenNotes(e.target.value)} />
        </Field>

        {isReturned && (
          <Field label={t('vh.returnedNotes')}>
            <Textarea rows={2} value={returnedNotes} onChange={(e) => setReturnedNotes(e.target.value)} />
          </Field>
        )}

        <label className="flex min-h-[44px] items-start gap-2.5 rounded-2xl border border-white/10 bg-white/[0.04] p-3 cursor-pointer">
          <input type="checkbox" checked={ackPrevious} onChange={(e) => setAckPrevious(e.target.checked)} className="mt-0.5 h-5 w-5 accent-amber-500" />
          <span className="text-xs text-slate-300">{t('vh.ackLabel')}</span>
        </label>

        <Field label={t('vh.adminNote')}>
          <Textarea rows={2} value={adminNote} onChange={(e) => setAdminNote(e.target.value)} />
        </Field>

        {error && <p className="text-sm text-red-400">{error}</p>}
      </div>
    </Modal>
  );
}

function ResolveDisputeModal({
  adminId,
  assignment,
  onClose,
  onSaved,
  onError,
}: {
  adminId: string;
  assignment: VehicleAssignment;
  onClose: () => void;
  onSaved: () => void;
  onError: (message: string) => void;
}) {
  const { t } = useI18n();
  const [note, setNote] = useState(assignment.resolution_note);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async () => {
    setError('');
    if (!note.trim()) { setError(t('vh.errResolveNote')); return; }
    setSaving(true);
    const { data, error: rpcError } = await supabase.rpc('fn_admin_resolve_dispute', {
      p_admin_id: adminId,
      p_assignment_id: assignment.id,
      p_note: note.trim(),
    });
    setSaving(false);
    const payload = data as { success?: boolean; reason?: string } | null;
    if (rpcError || !payload?.success) {
      const message = payload?.reason === 'note_required' ? t('vh.errResolveNote')
        : payload?.reason === 'not_disputed' ? t('vh.errNotDisputed')
          : t('vh.errResolve');
      setError(message);
      onError(message);
      return;
    }
    onSaved();
  };

  return (
    <Modal open onClose={onClose} title={t('vh.resolveObjection')}
      footer={
        <>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>{t('vh.cancel')}</Button>
            <Button onClick={save} loading={saving}>{t('vh.resolveObjection')}</Button>
          </div>
        </>
      }
    >
      <div className="space-y-4">
        <div className="rounded-2xl border border-rose-400/25 bg-rose-500/10 p-3">
          <p className="text-xs font-semibold text-rose-300">{assignment.driver_name} · {formatDateTime12(assignment.taken_at)}</p>
          <p className="text-xs text-slate-200 mt-1">{assignment.dispute_reason}</p>
        </div>
        <p className="text-xs text-slate-400">{t('vh.resolveHint')}</p>
        <Field label={t('vh.resolveNote')}>
          <Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        {error && <p className="text-sm text-red-400">{error}</p>}
      </div>
    </Modal>
  );
}

function CloseAssignmentModal({
  adminId,
  assignment,
  onClose,
  onSaved,
  onError,
}: {
  adminId: string;
  assignment: VehicleAssignment;
  onClose: () => void;
  onSaved: () => void;
  onError: (message: string) => void;
}) {
  const { t } = useI18n();
  const [note, setNote] = useState('');
  const [returnedAt, setReturnedAt] = useState<AmPmParts>(() => toAmPmParts(null));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async () => {
    setError('');
    if (!note.trim()) { setError(t('vh.errNote')); return; }
    const iso = fromAmPmParts(returnedAt) ?? new Date().toISOString();
    setSaving(true);
    const { data, error: rpcError } = await supabase.rpc('fn_admin_close_assignment', {
      p_admin_id: adminId,
      p_assignment_id: assignment.id,
      p_note: note.trim(),
      p_returned_at: iso,
    });
    setSaving(false);
    if (rpcError || !(data as { success?: boolean } | null)?.success) {
      setError(t('vh.errClose'));
      onError(t('vh.errClose'));
      return;
    }
    onSaved();
  };

  return (
    <Modal open onClose={onClose} title={t('vh.closeAssignment')}
      footer={
        <>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>{t('vh.cancel')}</Button>
            <Button onClick={save} loading={saving}>{t('vh.closeAssignment')}</Button>
          </div>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-slate-300">
          {assignment.driver_name} · {t('vh.takenAt')} {formatDateTime12(assignment.taken_at)}
        </p>
        <p className="text-xs text-slate-400">{t('vh.closeHint')}</p>
        <Field label={t('vh.closeNote')}>
          <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <TimeField label={t('vh.returnedAt')} value={returnedAt} onChange={setReturnedAt} />
        {error && <p className="text-sm text-red-400">{error}</p>}
      </div>
    </Modal>
  );
}
