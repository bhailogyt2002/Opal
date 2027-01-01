import { useState } from 'react';
import { Lock, ShieldCheck } from 'lucide-react';
import { vaultLabels, type VaultId } from '@/lib/vault';
import VaultGate from '@/components/documents/VaultGate';
import VaultBrowser from '@/components/documents/VaultBrowser';

const vaults: VaultId[] = ['company', 'personal'];

export default function Documents() {
  const [active, setActive] = useState<VaultId>('company');
  const [passwords, setPasswords] = useState<Partial<Record<VaultId, string>>>({});
  const password = passwords[active];

  const setPassword = (vault: VaultId, value: string | null) => {
    setPasswords((prev) => {
      const next = { ...prev };
      if (value === null) delete next[vault];
      else next[vault] = value;
      return next;
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-100">Documents</h1>
        <p className="text-slate-400 text-sm mt-1">Company and personal records, protected by a vault password</p>
      </div>

      <div className="flex gap-1 p-1 bg-white/[0.06] rounded-xl w-full sm:w-fit">
        {vaults.map((v) => {
          const unlocked = Boolean(passwords[v]);
          const Icon = unlocked ? ShieldCheck : Lock;
          return (
            <button
              key={v}
              onClick={() => setActive(v)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${active === v ? 'bg-white/[0.055] text-slate-100 shadow-sm' : 'text-slate-400 hover:text-slate-100'}`}
            >
              <Icon size={15} className={unlocked ? 'text-emerald-300' : ''} />
              {vaultLabels[v]}
            </button>
          );
        })}
      </div>

      {password ? (
        <VaultBrowser
          key={active}
          vault={active}
          label={vaultLabels[active]}
          password={password}
          onLock={() => setPassword(active, null)}
          onPasswordChanged={(next) => setPassword(active, next)}
        />
      ) : (
        <VaultGate
          key={active}
          vault={active}
          label={vaultLabels[active]}
          onUnlock={(pw) => setPassword(active, pw)}
        />
      )}
    </div>
  );
}
