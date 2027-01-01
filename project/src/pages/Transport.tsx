import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Truck } from 'lucide-react';
import { supabase, type Vehicle, type VehicleAssignment } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/i18n';
import Button from '@/components/ui/Button';
import EmptyState from '@/components/ui/EmptyState';
import VehicleFormModal from '@/components/transport/VehicleFormModal';
import VehicleDetail from '@/components/transport/VehicleDetail';

const statusKeys: Record<Vehicle['status'], { key: 'vd.statusActive' | 'vd.statusInService' | 'vd.statusRetired'; className: string }> = {
  active: { key: 'vd.statusActive', className: 'bg-emerald-500/10 text-emerald-300 border-emerald-400/30' },
  in_service: { key: 'vd.statusInService', className: 'bg-amber-500/10 text-amber-300 border-amber-400/30' },
  retired: { key: 'vd.statusRetired', className: 'bg-white/[0.06] text-slate-400 border-white/10' },
};

export default function Transport() {
  const { user } = useAuth();
  const { t } = useI18n();
  const canManage = user?.role === 'admin';
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [openRows, setOpenRows] = useState<VehicleAssignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    const [vehiclesRes, openRes] = await Promise.all([
      supabase.from('vehicles').select('*').order('name'),
      supabase.from('vehicle_assignments').select('*').is('returned_at', null),
    ]);
    if (vehiclesRes.error) setLoadError(t('vh.errLoad'));
    if (openRes.error) console.error('Transport: open handovers', openRes.error.message);
    setVehicles((vehiclesRes.data ?? []) as Vehicle[]);
    setOpenRows((openRes.data ?? []) as VehicleAssignment[]);
    setLoading(false);
  }, [t]);

  useEffect(() => { load(); }, [load]);

  const openByVehicle = useMemo(() => {
    const map = new Map<string, VehicleAssignment>();
    openRows.forEach((row) => { if (!map.has(row.vehicle_id)) map.set(row.vehicle_id, row); });
    return map;
  }, [openRows]);

  const selected = vehicles.find((v) => v.id === selectedId);
  if (selected) {
    return (
      <VehicleDetail
        vehicle={selected}
        onBack={() => setSelectedId(null)}
        onUpdated={load}
        onDeleted={() => { setSelectedId(null); load(); }}
        canManage={canManage}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-100">{t('nav.transport')}</h1>
          <p className="text-slate-400 text-sm mt-1">{t('tr.subtitle')}</p>
        </div>
        {canManage && <Button icon={<Plus size={16} />} onClick={() => setAdding(true)}>{t('tr.addVehicle')}</Button>}
      </div>

      {loadError && <p className="text-sm text-red-400">{loadError}</p>}

      {loading ? (
        <div className="flex justify-center py-20"><div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" /></div>
      ) : vehicles.length === 0 ? (
        <EmptyState icon={Truck} title={t('tr.noVehicles')} message={canManage ? t('tr.noVehiclesAdmin') : t('tr.noVehiclesMsg')} />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {vehicles.map((v) => {
            const status = statusKeys[v.status];
            const holder = openByVehicle.get(v.id);
            return (
              <button
                key={v.id}
                onClick={() => setSelectedId(v.id)}
                className="text-left glass bg-white/[0.055] rounded-2xl shadow-sm border border-white/10 p-5 hover:shadow-md hover:-translate-y-0.5 transition-all"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-base font-semibold text-slate-100 truncate">{v.name}</p>
                    <p className="text-xs text-slate-400 mt-1 truncate">{v.registration_no || t('tr.noRegistration')}</p>
                  </div>
                  <span className={`px-2.5 py-1 text-xs font-medium rounded-full border flex-shrink-0 ${status.className}`}>{t(status.key)}</span>
                </div>
                <p className="text-sm text-slate-400 mt-3 capitalize">
                  {[v.make, v.model, v.year].filter(Boolean).join(' ') || v.vehicle_type}
                </p>
                <p className={`text-xs mt-2 ${holder ? 'text-amber-300' : 'text-slate-500'}`}>
                  {holder ? t('tr.withDriver', { name: holder.driver_name || '—' }) : t('tr.available')}
                </p>
              </button>
            );
          })}
        </div>
      )}

      {adding && (
        <VehicleFormModal
          vehicle={null}
          onClose={() => setAdding(false)}
          onSaved={() => { setAdding(false); load(); }}
        />
      )}
    </div>
  );
}
