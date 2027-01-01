import { useState } from 'react';
import { Lock, ShieldCheck } from 'lucide-react';
import { checkVaultPassword, type VaultId } from '@/lib/vault';
import Button from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/FormField';

type Props = { vault: VaultId; label: string; onUnlock: (password: string) => void };

export default function VaultGate({ vault, label, onUnlock }: Props) {
  const [password, setPassword] = useState('');
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    if (!password) { setError('Enter the vault password.'); return; }
    setChecking(true);
    setError('');
    try {
      const ok = await checkVaultPassword(vault, password);
      if (!ok) { setError('Incorrect vault password.'); return; }
      onUnlock(password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="max-w-md mx-auto glass bg-white/[0.055] rounded-2xl shadow-sm border border-white/10 p-8 text-center space-y-6">
      <div className="mx-auto w-14 h-14 rounded-2xl bg-white/[0.06] flex items-center justify-center">
        <Lock size={24} className="text-slate-400" />
      </div>
      <div>
        <h2 className="text-lg font-semibold text-slate-100">{label}</h2>
        <p className="text-sm text-slate-400 mt-1">Enter the vault password to view these documents.</p>
      </div>
      <div className="space-y-3 text-left">
        <Field label="Vault Password">
          <Input
            type="password"
            value={password}
            autoComplete="off"
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') submit(); }}
          />
        </Field>
        {error && <p className="text-sm text-red-400">{error}</p>}
        <Button className="w-full" icon={<ShieldCheck size={16} />} onClick={submit} loading={checking}>Unlock</Button>
      </div>
    </div>
  );
}
