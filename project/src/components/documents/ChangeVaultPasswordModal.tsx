import { useState } from 'react';
import { KeyRound } from 'lucide-react';
import { changeVaultPassword, type VaultId } from '@/lib/vault';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/FormField';

type Props = {
  vault: VaultId;
  onClose: () => void;
  onChanged: (newPassword: string) => void;
};

export default function ChangeVaultPasswordModal({ vault, onClose, onChanged }: Props) {
  const [form, setForm] = useState({ current: '', next: '', confirm: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async () => {
    setError('');
    if (form.next.length < 6) { setError('The new password must be at least 6 characters.'); return; }
    if (form.next !== form.confirm) { setError('The new passwords do not match.'); return; }
    if (form.next === form.current) { setError('Choose a password different from the current one.'); return; }
    setSaving(true);
    try {
      await changeVaultPassword(vault, form.current, form.next);
      onChanged(form.next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change the password. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="Change Vault Password"
      footer={
        <>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>Cancel</Button>
            <Button icon={<KeyRound size={16} />} onClick={save} loading={saving}>Update Password</Button>
          </div>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Current Vault Password">
          <Input type="password" autoComplete="off" value={form.current} onChange={(e) => setForm({ ...form, current: e.target.value })} />
        </Field>
        <Field label="New Vault Password">
          <Input type="password" autoComplete="new-password" value={form.next} onChange={(e) => setForm({ ...form, next: e.target.value })} />
        </Field>
        <Field label="Confirm New Password">
          <Input type="password" autoComplete="new-password" value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} />
        </Field>
        {error && <p className="text-sm text-red-400">{error}</p>}
      </div>
    </Modal>
  );
}
