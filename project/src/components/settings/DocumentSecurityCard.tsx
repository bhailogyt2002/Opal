import { useState } from 'react';
import { KeyRound, Lock } from 'lucide-react';
import { vaultLabels, type VaultId } from '@/lib/vault';
import ChangeVaultPasswordModal from '@/components/documents/ChangeVaultPasswordModal';
import Button from '@/components/ui/Button';

const vaults: VaultId[] = ['company', 'personal'];

export default function DocumentSecurityCard() {
  const [editing, setEditing] = useState<VaultId | null>(null);
  const [success, setSuccess] = useState('');

  return (
    <div className="glass bg-white/[0.055] rounded-2xl shadow-sm border border-white/10 overflow-hidden">
      <div className="px-6 py-5 border-b border-white/10 flex items-center gap-2">
        <div className="w-9 h-9 rounded-xl bg-emerald-500/20 flex items-center justify-center">
          <Lock size={18} className="text-emerald-300" />
        </div>
        <div className="flex-1">
          <h2 className="text-lg font-bold text-slate-100">Document Security Password</h2>
          <p className="text-xs text-slate-400">The password that unlocks the Company and Personal Documents pages</p>
        </div>
      </div>

      <div className="divide-y divide-white/10">
        {vaults.map((vault) => (
          <div key={vault} className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-slate-100">{vaultLabels[vault]}</p>
              <p className="text-xs text-slate-400">Stored securely and never shown in full. Enter the current password to change it.</p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              icon={<KeyRound size={14} />}
              onClick={() => { setSuccess(''); setEditing(vault); }}
            >
              Change Password
            </Button>
          </div>
        ))}
      </div>

      {success && <p className="px-6 py-3 text-sm text-emerald-300 bg-emerald-500/10 border-t border-emerald-500/20">{success}</p>}

      {editing && (
        <ChangeVaultPasswordModal
          vault={editing}
          onClose={() => setEditing(null)}
          onChanged={() => { setSuccess(`${vaultLabels[editing]} password updated.`); setEditing(null); }}
        />
      )}
    </div>
  );
}
