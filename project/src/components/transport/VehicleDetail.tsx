import { useState } from 'react';
import { ArrowLeft, FileText, Fuel, History, Pencil, Trash2, Wrench } from 'lucide-react';
import { supabase, type Vehicle } from '@/lib/supabase';
import { deleteFromR2 } from '@/lib/r2';
import { useI18n } from '@/i18n';
import Button from '@/components/ui/Button';
import VehicleFormModal from '@/components/transport/VehicleFormModal';
import VehicleDocumentsTab from '@/components/transport/VehicleDocumentsTab';
import PetrolBillsTab from '@/components/transport/PetrolBillsTab';
import MaintenanceTab from '@/components/transport/MaintenanceTab';
import HandoverLogTab from '@/components/transport/HandoverLogTab';

import type { TranslationKey } from '@/i18n';

type Tab = 'documents' | 'petrol' | 'maintenance' | 'handover';

const tabs: { id: Tab; labelKey: TranslationKey; icon: typeof FileText }[] = [
  { id: 'documents', labelKey: 'vd.documents', icon: FileText },
  { id: 'petrol', labelKey: 'vd.petrolBills', icon: Fuel },
  { id: 'maintenance', labelKey: 'vd.maintenance', icon: Wrench },
  { id: 'handover', labelKey: 'vh.handoverLog', icon: History },
];

const statusLabels: Record<Vehicle['status'], TranslationKey> = {
  active: 'vd.statusActive',
  in_service: 'vd.statusInService',
  retired: 'vd.statusRetired',
};

type Props = {
  vehicle: Vehicle;
  onBack: () => void;
  onUpdated: () => void;
  onDeleted: () => void;
  canManage: boolean;
};

export default function VehicleDetail({ vehicle, onBack, onUpdated, onDeleted, canManage }: Props) {
  const { t } = useI18n();
  const [tab, setTab] = useState<Tab>('documents');
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const removeVehicle = async () => {
    if (!confirm(t('vd.confirmDelete', { name: vehicle.name }))) return;
    setDeleting(true);
    setDeleteError('');
    const [docs, bills, logs, handovers] = await Promise.all([
      supabase.from('vehicle_documents').select('file_path').eq('vehicle_id', vehicle.id),
      supabase.from('petrol_bills').select('file_path').eq('vehicle_id', vehicle.id),
      supabase.from('maintenance_logs').select('file_path').eq('vehicle_id', vehicle.id),
      supabase.from('vehicle_assignments').select('taken_photos, returned_photos').eq('vehicle_id', vehicle.id),
    ]);
    if (docs.error || bills.error || logs.error) {
      setDeleting(false);
      setDeleteError(t('vd.errDelete'));
      return;
    }
    const { error } = await supabase.from('vehicles').delete().eq('id', vehicle.id);
    setDeleting(false);
    if (error) { setDeleteError(t('vd.errDelete')); return; }
    const paths = [...(docs.data ?? []), ...(bills.data ?? []), ...(logs.data ?? [])]
      .map((r) => r.file_path)
      .filter(Boolean);
    (handovers.data ?? []).forEach((row) => {
      paths.push(...(row.taken_photos ?? []), ...(row.returned_photos ?? []));
    });
    await Promise.all(paths.map((p) => deleteFromR2(p).catch(() => {})));
    onDeleted();
  };

  return (
    <div className="space-y-6">
      <button onClick={onBack} className="inline-flex items-center gap-2 text-sm font-medium text-slate-400 hover:text-white transition-colors">
        <ArrowLeft size={16} className="rtl:rotate-180" /> {t('vd.allVehicles')}
      </button>

      <div className="glass bg-white/[0.055] rounded-2xl shadow-sm border border-white/10 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-slate-100 truncate">{vehicle.name}</h1>
          <p className="text-sm text-slate-400 mt-1">
            {[vehicle.registration_no, [vehicle.make, vehicle.model].filter(Boolean).join(' '), vehicle.year].filter(Boolean).join(' · ') || 'No details yet'}
          </p>
          <p className="text-xs text-slate-400 mt-1 capitalize">{vehicle.vehicle_type} · {vehicle.fuel_type} · {t(statusLabels[vehicle.status])}</p>
        </div>
        <div className="flex gap-2 flex-shrink-0">
          {canManage && (
            <>
              <Button variant="secondary" size="sm" icon={<Pencil size={14} />} onClick={() => setEditing(true)}>{t('vd.edit')}</Button>
              <Button variant="danger" size="sm" icon={<Trash2 size={14} />} onClick={removeVehicle} loading={deleting}>{t('vd.delete')}</Button>
            </>
          )}
        </div>
      </div>
      {deleteError && <p className="text-sm text-red-400">{deleteError}</p>}

      <div className="flex gap-1 p-1 bg-white/[0.06] rounded-xl w-full sm:w-fit overflow-x-auto">
        {tabs.map((item) => (
          <button
            key={item.id}
            onClick={() => setTab(item.id)}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${tab === item.id ? 'bg-white/[0.055] text-slate-100 shadow-sm' : 'text-slate-400 hover:text-slate-100'}`}
          >
            <item.icon size={15} /> {t(item.labelKey)}
          </button>
        ))}
      </div>

      {tab === 'documents' && <VehicleDocumentsTab vehicleId={vehicle.id} canManage={canManage} />}
      {tab === 'petrol' && <PetrolBillsTab vehicleId={vehicle.id} canManage={canManage} />}
      {tab === 'maintenance' && <MaintenanceTab vehicleId={vehicle.id} canManage={canManage} />}
      {tab === 'handover' && <HandoverLogTab vehicleId={vehicle.id} canManage={canManage} />}

      {editing && (
        <VehicleFormModal
          vehicle={vehicle}
          onClose={() => setEditing(false)}
          onSaved={() => { setEditing(false); onUpdated(); }}
        />
      )}
    </div>
  );
}
