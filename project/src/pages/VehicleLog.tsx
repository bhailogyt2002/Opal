import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Car, CheckCircle2, Fuel, Gauge, History, Plus, ShieldAlert } from 'lucide-react';
import { supabase, type Vehicle, type VehicleAssignment } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { logActivity } from '@/lib/activityLog';
import { useI18n } from '@/i18n';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import { Field, Input, Textarea } from '@/components/ui/FormField';
import EmptyState from '@/components/ui/EmptyState';
import MediaPreview, { usePreviewUrls } from '@/components/ui/MediaPreview';
import PhotoCaptureField from '@/components/transport/PhotoCaptureField';
import { HandoverStatusBadge, HandoverReviewActions } from '@/components/transport/HandoverStatus';
import { AddPetrolBillModal } from '@/components/transport/PetrolBillsTab';
import { resolveStoredUrls } from '@/lib/r2';
import { formatDateTime12, formatDuration, hoursBetween } from '@/lib/datetime';

function plateOf(vehicle: Vehicle): string {
  return vehicle.registration_no || [vehicle.make, vehicle.model].filter(Boolean).join(' ') || vehicle.name;
}

function Thumbs({ paths }: { paths: string[] }) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const preview = usePreviewUrls();

  useEffect(() => {
    let active = true;
    if (paths.length === 0) { setUrls({}); return; }
    resolveStoredUrls(paths, 'documents')
      .then((map) => { if (active) setUrls(map); })
      .catch(() => { if (active) setUrls({}); });
    return () => { active = false; };
  }, [paths]);

  if (paths.length === 0) return null;

  const open = (index: number) => {
    const items = paths.map((p) => urls[p]).filter(Boolean).map((url) => ({ url, type: 'image' as const, name: 'Vehicle photo' }));
    preview.openPreview(items, index);
  };

  return (
    <div className="flex flex-wrap gap-1.5">
      {paths.map((path, index) => (
        <button
          key={path}
          type="button"
          onClick={() => open(index)}
          className="h-16 w-16 rounded-xl overflow-hidden border border-white/10 bg-white/[0.04] active:scale-95 transition-transform motion-reduce:transition-none"
        >
          {urls[path] ? <img src={urls[path]} alt="" className="h-full w-full object-cover" /> : null}
        </button>
      ))}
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

export default function VehicleLog() {
  const { user } = useAuth();
  const { t } = useI18n();
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [mine, setMine] = useState<VehicleAssignment[]>([]);
  const [openRows, setOpenRows] = useState<VehicleAssignment[]>([]);
  const [lastReturns, setLastReturns] = useState<VehicleAssignment[]>([]);
  const [toReview, setToReview] = useState<VehicleAssignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [takeTarget, setTakeTarget] = useState<Vehicle | null>(null);
  const [returning, setReturning] = useState(false);
  const [petrolFor, setPetrolFor] = useState<Vehicle | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setLoadError('');
    const [vehiclesRes, mineRes, openRes, returnsRes, reviewRes] = await Promise.all([
      supabase.from('vehicles').select('*').order('name'),
      supabase.from('vehicle_assignments').select('*').eq('driver_id', user.id).order('taken_at', { ascending: false }),
      supabase.from('vehicle_assignments').select('*').is('returned_at', null),
      supabase.from('vehicle_assignments').select('*').not('returned_at', 'is', null).order('returned_at', { ascending: false }).limit(300),
      supabase.from('vehicle_assignments').select('*').eq('verification_status', 'pending').order('taken_at', { ascending: false }).limit(100),
    ]);

    if (vehiclesRes.error) console.error('Vehicle log: vehicles', vehiclesRes.error.message);
    if (mineRes.error) console.error('Vehicle log: my assignments', mineRes.error.message);
    if (openRes.error) console.error('Vehicle log: open assignments', openRes.error.message);
    if (returnsRes.error) console.error('Vehicle log: previous returns', returnsRes.error.message);
    if (reviewRes.error) console.error('Vehicle log: pending handovers', reviewRes.error.message);

    setVehicles((vehiclesRes.data ?? []) as Vehicle[]);
    setMine((mineRes.data ?? []) as VehicleAssignment[]);
    setOpenRows((openRes.data ?? []) as VehicleAssignment[]);
    setLastReturns((returnsRes.data ?? []) as VehicleAssignment[]);
    setToReview(((reviewRes.data ?? []) as VehicleAssignment[]).filter((row) => row.driver_id !== user.id));
    if (vehiclesRes.error && mineRes.error && openRes.error) setLoadError(t('vl.errLoad'));
    setLoading(false);
  }, [user, t]);

  useEffect(() => { void load(); }, [load]);

  const openAssignment = useMemo(() => mine.find((r) => !r.returned_at) ?? null, [mine]);
  const heldVehicle = openAssignment ? vehicles.find((v) => v.id === openAssignment.vehicle_id) ?? null : null;

  const lastReturnByVehicle = useMemo(() => {
    const map = new Map<string, VehicleAssignment>();
    lastReturns.forEach((row) => { if (!map.has(row.vehicle_id)) map.set(row.vehicle_id, row); });
    return map;
  }, [lastReturns]);

  const openByVehicle = useMemo(() => {
    const map = new Map<string, VehicleAssignment>();
    openRows.forEach((row) => { if (!map.has(row.vehicle_id)) map.set(row.vehicle_id, row); });
    return map;
  }, [openRows]);

  const history = useMemo(() => mine.filter((r) => r.returned_at), [mine]);

  if (loading) {
    return <div className="flex justify-center py-20"><div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" /></div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-100">{t('vl.title')}</h1>
        <p className="text-slate-400 text-sm mt-1">{t('vl.subtitle')}</p>
      </div>

      {loadError && <p className="text-sm text-red-400">{loadError}</p>}
      {actionError && <p className="text-sm text-red-400">{actionError}</p>}

      {openAssignment && heldVehicle && (
        <div className="glass bg-white/[0.055] rounded-3xl border border-amber-400/25 shadow-sm p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wide text-amber-300">{t('vl.currentVehicle')}</p>
              <h2 className="text-xl font-bold text-slate-100 truncate mt-1">{heldVehicle.name}</h2>
              <p className="text-sm text-slate-400">{plateOf(heldVehicle)}</p>
            </div>
            <span className="grid h-12 w-12 flex-shrink-0 place-items-center rounded-2xl bg-amber-500/15 text-amber-300">
              <Car size={22} />
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3">
              <p className="text-xs text-slate-400">{t('vl.since')}</p>
              <p className="text-sm font-semibold text-slate-100 mt-0.5">{formatDateTime12(openAssignment.taken_at)}</p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3">
              <p className="text-xs text-slate-400">{t('vl.startOdometer')}</p>
              <p className="text-sm font-semibold text-slate-100 mt-0.5 inline-flex items-center gap-1.5">
                <Gauge size={14} /> {openAssignment.taken_odometer ?? '—'} {t('vl.km')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <HandoverStatusBadge status={openAssignment.verification_status} resolved={openAssignment.dispute_resolved} />
            <p className="text-xs text-slate-400">{t('vl.pendingHint')}</p>
          </div>

          {openAssignment.taken_photos.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">{t('vh.takenPhotos')}</p>
              <Thumbs paths={openAssignment.taken_photos} />
            </div>
          )}

          <div className="flex flex-col gap-2 sm:flex-row">
            <Button className="min-h-[48px] flex-1" onClick={() => { setActionError(''); setReturning(true); }}>
              {t('vl.returnVehicle')}
            </Button>
            <Button variant="secondary" className="min-h-[48px] flex-1" icon={<Fuel size={16} />} onClick={() => { setActionError(''); setPetrolFor(heldVehicle); }}>
              {t('vl.addPetrolBill')}
            </Button>
          </div>
        </div>
      )}{!openAssignment && (
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-slate-200">{t('vl.availableVehicles')}</h2>
          {vehicles.length === 0 ? (
            <EmptyState icon={Car} title={t('vl.noVehicles')} message={t('vl.noVehiclesMsg')} />
          ) : (
            vehicles.map((vehicle) => {
              const holder = openByVehicle.get(vehicle.id);
              const last = lastReturnByVehicle.get(vehicle.id);
              if (holder) {
                return (
                  <div key={vehicle.id} className="glass bg-white/[0.03] rounded-2xl border border-white/10 p-4 opacity-70">
                    <p className="text-sm font-semibold text-slate-200 truncate">{vehicle.name}</p>
                    <p className="text-xs text-slate-400 mt-0.5">{plateOf(vehicle)}</p>
                    <p className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-amber-400/30 bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-300">
                      <ShieldAlert size={13} /> {t('vl.withDriver', { name: holder.driver_name || '—', time: formatDateTime12(holder.taken_at) })}
                    </p>
                  </div>
                );
              }
              return (
                <button
                  key={vehicle.id}
                  type="button"
                  onClick={() => { setActionError(''); setTakeTarget(vehicle); }}
                  className="w-full text-start glass bg-white/[0.055] rounded-2xl border border-white/10 shadow-sm p-4 transition-all hover:border-amber-400/40 hover:-translate-y-0.5 active:scale-[0.99] motion-reduce:transition-none motion-reduce:active:scale-100"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-100 truncate">{vehicle.name}</p>
                      <p className="text-xs text-slate-400 mt-0.5">{plateOf(vehicle)}</p>
                    </div>
                    <span className="inline-flex flex-shrink-0 items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-300">
                      <CheckCircle2 size={13} /> {t('vl.available')}
                    </span>
                  </div>
                  {last ? (
                    <div className="mt-3 space-y-2">
                      <p className="text-xs text-slate-400">
                        {t('vl.lastReturnedBy', {
                          name: last.driver_name || '—',
                          time: formatDateTime12(last.returned_at),
                          odometer: String(last.returned_odometer ?? '—'),
                        })}
                      </p>
                      <Thumbs paths={last.returned_photos} />
                    </div>
                  ) : (
                    <p className="mt-3 text-xs text-slate-500">{t('vl.noPrevious')}</p>
                  )}
                </button>
              );
            })
          )}
        </div>
      )}

      {toReview.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-slate-200">{t('vl.reviewTitle')}</h2>
          <p className="text-xs text-slate-400">{t('vl.reviewSubtitle')}</p>
          {toReview.map((row) => {
            const vehicle = vehicles.find((v) => v.id === row.vehicle_id);
            return (
              <div key={row.id} className="glass bg-white/[0.055] rounded-2xl border border-amber-400/25 p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-100 truncate">{vehicle?.name ?? t('vl.unknownVehicle')}</p>
                    <p className="text-xs text-slate-400 mt-0.5">{row.driver_name || '—'}</p>
                  </div>
                  <HandoverStatusBadge status={row.verification_status} />
                </div>

                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
                  <span>{t('vh.takenAt')}: <span className="text-slate-200">{formatDateTime12(row.taken_at)}</span></span>
                  <span>·</span>
                  <span>{t('vh.returnedAt')}: <span className="text-slate-200">{formatDateTime12(row.returned_at)}</span></span>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
                  <span className="inline-flex items-center gap-1"><Gauge size={13} /> {row.taken_odometer ?? '—'} {t('vl.km')}</span>
                  {row.returned_odometer !== null && (
                    <span className="inline-flex items-center gap-1"><Gauge size={13} /> {row.returned_odometer} {t('vl.km')}</span>
                  )}
                </div>

                {row.taken_photos.length > 0 && <Thumbs paths={row.taken_photos} />}
                {row.returned_photos.length > 0 && <Thumbs paths={row.returned_photos} />}
                {row.taken_notes && <p className="text-xs text-slate-300">{row.taken_notes}</p>}
                {row.returned_notes && <p className="text-xs text-slate-300">{row.returned_notes}</p>}

                {user && (
                  <div className="border-t border-white/10 pt-3">
                    <HandoverReviewActions
                      userId={user.id}
                      assignment={row}
                      onDone={() => {
                        setActionError('');
                        void logActivity({
                          actor: user,
                          module: 'transport',
                          action: 'review_handover',
                          entityId: row.id,
                          summary: `Reviewed handover for ${vehicle?.name ?? 'vehicle'}`,
                          meta: { vehicle_id: row.vehicle_id, driver_name: row.driver_name ?? null },
                        });
                        void load();
                      }}
                      onError={setActionError}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div className="space-y-3">
        <h2 className="text-sm font-semibold text-slate-200">{t('vl.myHistory')}</h2>
        {history.length === 0 ? (
          <EmptyState icon={History} title={t('vl.noHistory')} message={t('vl.noHistoryMsg')} />
        ) : (
          <div className="space-y-2">
            {history.map((row) => {
              const vehicle = vehicles.find((v) => v.id === row.vehicle_id);
              const km = row.returned_odometer !== null && row.taken_odometer !== null ? row.returned_odometer - row.taken_odometer : null;
              return (
                <div key={row.id} className="glass bg-white/[0.055] rounded-xl border border-white/10 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-100 truncate">{vehicle?.name ?? t('vl.unknownVehicle')}</p>
                      <p className="text-xs text-slate-400 mt-0.5">{formatDateTime12(row.taken_at)} → {formatDateTime12(row.returned_at)}</p>
                    </div>
                    <span className="flex-shrink-0 text-xs text-slate-400">
                      {formatDuration(hoursBetween(row.taken_at, row.returned_at as string))}
                      {km !== null ? ` · ${km} ${t('vl.km')}` : ''}
                    </span>
                  </div>
                  <div className="mt-2">
                    <HandoverStatusBadge status={row.verification_status} resolved={row.dispute_resolved} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {takeTarget && user && (
        <TakeVehicleModal
          driverId={user.id}
          vehicle={takeTarget}
          previous={lastReturnByVehicle.get(takeTarget.id) ?? null}
          onClose={() => setTakeTarget(null)}
          onSaved={() => {
            void logActivity({
              actor: user,
              module: 'transport',
              action: 'take_vehicle',
              entityId: takeTarget.id,
              summary: `Took vehicle ${takeTarget.name} (${plateOf(takeTarget)})`,
              meta: { registration_no: takeTarget.registration_no ?? null },
            });
            setTakeTarget(null);
            void load();
          }}
          onError={setActionError}
        />
      )}

      {returning && openAssignment && user && (
        <ReturnVehicleModal
          driverId={user.id}
          assignment={openAssignment}
          onClose={() => setReturning(false)}
          onSaved={() => {
            void logActivity({
              actor: user,
              module: 'transport',
              action: 'return_vehicle',
              entityId: openAssignment.id,
              summary: `Returned vehicle ${heldVehicle?.name ?? openAssignment.vehicle_id}`,
              meta: { vehicle_id: openAssignment.vehicle_id },
            });
            setReturning(false);
            void load();
          }}
          onError={setActionError}
        />
      )}

      {petrolFor && user && (
        <AddPetrolBillModal
          vehicleId={petrolFor.id}
          driverId={user.id}
          driverName={user.display_name || user.username}
          lockDriver
          onClose={() => setPetrolFor(null)}
          onSaved={() => {
            void logActivity({
              actor: user,
              module: 'transport',
              action: 'fuel_submit',
              entityId: petrolFor.id,
              summary: `Added petrol/fuel bill for ${petrolFor.name} (${plateOf(petrolFor)})`,
              meta: { vehicle_id: petrolFor.id, registration_no: petrolFor.registration_no ?? null, fuel_type: 'petrol' },
            });
            setPetrolFor(null);
            void load();
          }}
        />
      )}
    </div>
  );
}function TakeVehicleModal({
  driverId,
  vehicle,
  previous,
  onClose,
  onSaved,
  onError,
}: {
  driverId: string;
  vehicle: Vehicle;
  previous: VehicleAssignment | null;
  onClose: () => void;
  onSaved: () => void;
  onError: (message: string) => void;
}) {
  const { t } = useI18n();
  const [odometer, setOdometer] = useState(previous?.returned_odometer !== null && previous?.returned_odometer !== undefined ? String(previous.returned_odometer) : '');
  const [photos, setPhotos] = useState<string[]>([]);
  const [notes, setNotes] = useState('');
  const [ack, setAck] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async () => {
    setError('');
    const value = Number(odometer);
    if (odometer === '' || !(value >= 0)) { setError(t('vl.errOdometer')); return; }
    if (photos.length < 2) { setError(t('vl.errPhotos')); return; }
    if (previous && !ack) { setError(t('vl.errAck')); return; }
    setSaving(true);
    const { data, error: rpcError } = await supabase.rpc('fn_take_vehicle', {
      p_driver_id: driverId,
      p_vehicle_id: vehicle.id,
      p_odometer: Math.round(value),
      p_photos: photos,
      p_notes: notes.trim(),
      p_ack_previous: Boolean(previous && ack),
    });
    setSaving(false);
    const payload = data as { success?: boolean; reason?: string } | null;
    if (rpcError || !payload?.success) {
      const reason = payload?.reason;
      const message =
        reason === 'vehicle_taken' ? t('vl.errVehicleTaken')
          : reason === 'driver_busy' ? t('vl.errDriverBusy')
            : reason === 'ack_required' ? t('vl.errAck')
              : t('vl.errTake');
      setError(message);
      return;
    }
    onSaved();
  };

  return (
    <Modal open onClose={onClose} title={t('vl.takeVehicle')}
      footer={
        <>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>{t('vh.cancel')}</Button>
            <Button onClick={save} loading={saving}>{t('vl.confirmTake')}</Button>
          </div>
        </>
      }
    >
      <div className="space-y-4">
        <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3">
          <p className="text-sm font-semibold text-slate-100">{vehicle.name}</p>
          <p className="text-xs text-slate-400">{plateOf(vehicle)}</p>
        </div>

        {previous ? (
          <div className="rounded-2xl border border-sky-400/25 bg-sky-500/10 p-3 space-y-2">
            <p className="text-xs font-semibold text-sky-300">{t('vl.previousReturn')}</p>
            <p className="text-xs text-slate-300">
              {t('vl.lastReturnedBy', {
                name: previous.driver_name || '—',
                time: formatDateTime12(previous.returned_at),
                odometer: String(previous.returned_odometer ?? '—'),
              })}
            </p>
            <Thumbs paths={previous.returned_photos} />
          </div>
        ) : (
          <p className="text-xs text-slate-500">{t('vl.noPrevious')}</p>
        )}

        <Field label={t('vl.odometer')}>
          <Input type="number" min="0" step="1" value={odometer} onChange={(e) => setOdometer(e.target.value)} placeholder="0" />
        </Field>

        <PhotoCaptureField ownerId={vehicle.id} paths={photos} onChange={setPhotos} label={t('vl.photos')} hint={t('vl.photosHint')} />

        <Field label={t('vl.notes')}>
          <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>

        {previous && (
          <label className="flex items-start gap-2.5 rounded-2xl border border-white/10 bg-white/[0.04] p-3 min-h-[44px] cursor-pointer">
            <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="mt-0.5 h-5 w-5 accent-amber-500" />
            <span className="text-xs text-slate-300">{t('vl.ackConfirm')}</span>
          </label>
        )}

        {error && <p className="text-sm text-red-400">{error}</p>}
      </div>
    </Modal>
  );
}

function ReturnVehicleModal({
  driverId,
  assignment,
  onClose,
  onSaved,
  onError,
}: {
  driverId: string;
  assignment: VehicleAssignment;
  onClose: () => void;
  onSaved: () => void;
  onError: (message: string) => void;
}) {
  const { t } = useI18n();
  const [odometer, setOdometer] = useState(assignment.taken_odometer !== null ? String(assignment.taken_odometer) : '');
  const [photos, setPhotos] = useState<string[]>([]);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async () => {
    setError('');
    const value = Number(odometer);
    if (odometer === '' || !(value >= 0)) { setError(t('vl.errOdometer')); return; }
    if (assignment.taken_odometer !== null && value < assignment.taken_odometer) { setError(t('vl.errOdometerDecrease')); return; }
    if (photos.length < 2) { setError(t('vl.errPhotos')); return; }
    setSaving(true);
    const { data, error: rpcError } = await supabase.rpc('fn_return_vehicle', {
      p_driver_id: driverId,
      p_assignment_id: assignment.id,
      p_odometer: Math.round(value),
      p_photos: photos,
      p_notes: notes.trim(),
    });
    setSaving(false);
    const payload = data as { success?: boolean; reason?: string } | null;
    if (rpcError || !payload?.success) {
      const reason = payload?.reason;
      const message =
        reason === 'odometer_decreased' ? t('vl.errOdometerDecrease')
          : reason === 'already_returned' ? t('vl.errAlreadyReturned')
            : reason === 'not_owner' ? t('vl.errNotOwner')
              : t('vl.errReturn');
      setError(message);
      onError(message);
      return;
    }
    onSaved();
  };

  return (
    <Modal open onClose={onClose} title={t('vl.returnVehicle')}
      footer={
        <>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>{t('vh.cancel')}</Button>
            <Button onClick={save} loading={saving} icon={<Plus size={14} />}>{t('vl.confirmReturn')}</Button>
          </div>
        </>
      }
    >
      <div className="space-y-4">
        <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3">
          <p className="text-xs text-slate-400">{t('vl.startOdometer')}</p>
          <p className="text-sm font-semibold text-slate-100 mt-0.5 inline-flex items-center gap-1.5">
            <Gauge size={14} /> {assignment.taken_odometer ?? '—'} {t('vl.km')}
          </p>
        </div>

        <Field label={t('vl.returnOdometer')}>
          <Input type="number" min="0" step="1" value={odometer} onChange={(e) => setOdometer(e.target.value)} placeholder="0" />
        </Field>

        <PhotoCaptureField ownerId={assignment.vehicle_id} paths={photos} onChange={setPhotos} label={t('vl.returnPhotos')} hint={t('vl.photosHint')} />

        <Field label={t('vl.notes')}>
          <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>

        {error && <p className="text-sm text-red-400">{error}</p>}

        <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.04] p-3">
          <AlertTriangle size={15} className="flex-shrink-0 text-amber-300" />
          <p className="text-xs text-slate-300">{t('vl.returnHint')}</p>
        </div>
      </div>
    </Modal>
  );
}