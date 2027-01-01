import { useState } from 'react';
import { supabase, type Vehicle } from '@/lib/supabase';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import { Field, Input, Select, Textarea } from '@/components/ui/FormField';

type Props = { vehicle: Vehicle | null; onClose: () => void; onSaved: () => void };

const vehicleTypes = [
  { value: 'truck', label: 'Truck' },
  { value: 'pickup', label: 'Pickup' },
  { value: 'van', label: 'Van' },
  { value: 'car', label: 'Car' },
  { value: 'other', label: 'Other' },
];
const fuelTypes = [
  { value: 'petrol', label: 'Petrol' },
  { value: 'diesel', label: 'Diesel' },
  { value: 'other', label: 'Other' },
];
const statusOptions: { value: Vehicle['status']; label: string }[] = [
  { value: 'active', label: 'Active' },
  { value: 'in_service', label: 'In Service' },
  { value: 'retired', label: 'Retired' },
];

export default function VehicleFormModal({ vehicle, onClose, onSaved }: Props) {
  const [form, setForm] = useState({
    name: vehicle?.name ?? '',
    registration_no: vehicle?.registration_no ?? '',
    make: vehicle?.make ?? '',
    model: vehicle?.model ?? '',
    year: vehicle?.year ? String(vehicle.year) : '',
    vehicle_type: vehicle?.vehicle_type ?? 'truck',
    fuel_type: vehicle?.fuel_type ?? 'petrol',
    status: vehicle?.status ?? 'active',
    notes: vehicle?.notes ?? '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async () => {
    setError('');
    const name = form.name.trim();
    if (!name) { setError('Enter a name for the vehicle.'); return; }
    let year: number | null = null;
    if (form.year) {
      year = Number(form.year);
      if (!Number.isInteger(year) || year < 1950 || year > new Date().getFullYear() + 1) {
        setError('Enter a valid model year.');
        return;
      }
    }
    const payload = {
      name,
      registration_no: form.registration_no.trim(),
      make: form.make.trim(),
      model: form.model.trim(),
      year,
      vehicle_type: form.vehicle_type,
      fuel_type: form.fuel_type,
      status: form.status,
      notes: form.notes.trim(),
    };
    setSaving(true);
    const res = vehicle
      ? await supabase.from('vehicles').update(payload).eq('id', vehicle.id)
      : await supabase.from('vehicles').insert(payload);
    setSaving(false);
    if (res.error) { setError('Could not save the vehicle. Please try again.'); return; }
    onSaved();
  };

  return (
    <Modal open onClose={onClose} title={vehicle ? 'Edit Vehicle' : 'Add Vehicle'} size="lg"
      footer={
        <>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>Cancel</Button>
            <Button onClick={save} loading={saving}>{vehicle ? 'Save Changes' : 'Add Vehicle'}</Button>
          </div>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Vehicle Name">
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Site Truck 01" />
          </Field>
          <Field label="Registration No.">
            <Input value={form.registration_no} onChange={(e) => setForm({ ...form, registration_no: e.target.value })} placeholder="Plate number" />
          </Field>
          <Field label="Make">
            <Input value={form.make} onChange={(e) => setForm({ ...form, make: e.target.value })} placeholder="e.g. Toyota" />
          </Field>
          <Field label="Model">
            <Input value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} placeholder="e.g. Hilux" />
          </Field>
          <Field label="Model Year">
            <Input type="number" value={form.year} onChange={(e) => setForm({ ...form, year: e.target.value })} placeholder="e.g. 2022" />
          </Field>
          <Field label="Type">
            <Select value={form.vehicle_type} onChange={(e) => setForm({ ...form, vehicle_type: e.target.value })}>
              {vehicleTypes.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </Select>
          </Field>
          <Field label="Fuel">
            <Select value={form.fuel_type} onChange={(e) => setForm({ ...form, fuel_type: e.target.value })}>
              {fuelTypes.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </Select>
          </Field>
          <Field label="Status">
            <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as Vehicle['status'] })}>
              {statusOptions.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </Select>
          </Field>
        </div>
        <Field label="Notes">
          <Textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Anything the team should know" />
        </Field>
        {error && <p className="text-sm text-red-400">{error}</p>}
      </div>
    </Modal>
  );
}
