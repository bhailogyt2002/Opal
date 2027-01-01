import { useState } from 'react';
import { Clock, MessageSquareWarning, ShieldAlert, ShieldCheck } from 'lucide-react';
import { supabase, type VehicleAssignment } from '@/lib/supabase';
import { useI18n } from '@/i18n';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import { Field, Textarea } from '@/components/ui/FormField';

type Status = VehicleAssignment['verification_status'];

const TONE: Record<Status, string> = {
  pending: 'border-amber-400/30 bg-amber-500/15 text-amber-300',
  confirmed: 'border-emerald-400/30 bg-emerald-500/15 text-emerald-300',
  disputed: 'border-rose-400/30 bg-rose-500/15 text-rose-300',
};

export function HandoverStatusBadge({ status, resolved = false }: { status: Status; resolved?: boolean }) {
  const { t } = useI18n();
  const effective: Status = status === 'disputed' && resolved ? 'confirmed' : status;
  const label =
    effective === 'pending' ? t('vh.verifyPending')
      : effective === 'confirmed' ? (status === 'disputed' ? t('vh.resolvedBadge') : t('vh.verified'))
        : t('vh.disputedBadge');
  const Icon = effective === 'pending' ? Clock : effective === 'confirmed' ? ShieldCheck : ShieldAlert;

  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${TONE[effective]}`}>
      <Icon size={13} /> {label}
    </span>
  );
}

export function HandoverReviewActions({
  userId,
  assignment,
  onDone,
  onError,
}: {
  userId: string;
  assignment: VehicleAssignment;
  onDone: () => void;
  onError: (message: string) => void;
}) {
  const { t } = useI18n();
  const [objecting, setObjecting] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const reasonMessage = (reason?: string): string =>
    reason === 'own_entry' ? t('vh.errOwnEntry')
      : reason === 'already_reviewed' ? t('vh.errAlreadyReviewed')
        : reason === 'reason_required' ? t('vh.errDisputeReason')
          : t('vh.errConfirm');

  const confirm = async () => {
    setError('');
    setBusy(true);
    const { data, error: rpcError } = await supabase.rpc('fn_confirm_handover', {
      p_user_id: userId,
      p_assignment_id: assignment.id,
    });
    setBusy(false);
    const payload = data as { success?: boolean; reason?: string } | null;
    if (rpcError || !payload?.success) {
      const message = reasonMessage(payload?.reason);
      setError(message);
      onError(message);
      return;
    }
    onDone();
  };

  const dispute = async () => {
    setError('');
    if (!reason.trim()) { setError(t('vh.errDisputeReason')); return; }
    setBusy(true);
    const { data, error: rpcError } = await supabase.rpc('fn_dispute_handover', {
      p_user_id: userId,
      p_assignment_id: assignment.id,
      p_reason: reason.trim(),
    });
    setBusy(false);
    const payload = data as { success?: boolean; reason?: string } | null;
    if (rpcError || !payload?.success) {
      const message = payload?.reason === 'reason_required' ? t('vh.errDisputeReason')
        : payload?.reason === 'own_entry' ? t('vh.errOwnEntry')
          : payload?.reason === 'already_reviewed' ? t('vh.errAlreadyReviewed')
            : t('vh.errDispute');
      setError(message);
      onError(message);
      return;
    }
    setObjecting(false);
    onDone();
  };

  if (assignment.verification_status !== 'pending') return null;

  if (assignment.driver_id === userId) {
    return <p className="text-xs text-slate-500">{t('vh.ownEntryNote')}</p>;
  }

  return (
    <div className="space-y-2">
      <p className="text-xs text-slate-400">{t('vh.confirmHint')}</p>
      {error && <p className="text-xs text-red-400">{error}</p>}
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button
          size="sm"
          className="min-h-[44px] flex-1"
          icon={<ShieldCheck size={15} />}
          loading={busy && !objecting}
          onClick={confirm}
        >
          {t('vh.confirmEntry')}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          className="min-h-[44px] flex-1"
          icon={<MessageSquareWarning size={15} />}
          onClick={() => { setError(''); setObjecting(true); }}
        >
          {t('vh.raiseObjection')}
        </Button>
      </div>

      {objecting && (
        <Modal open onClose={() => setObjecting(false)} title={t('vh.raiseObjection')} size="sm"
          footer={
            <>
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={() => setObjecting(false)}>{t('vh.cancel')}</Button>
                <Button variant="danger" onClick={dispute} loading={busy}>{t('vh.raiseObjection')}</Button>
              </div>
            </>
          }
        >
          <div className="space-y-4">
            <p className="text-xs text-slate-400">{t('vh.disputeReasonHint')}</p>
            <Field label={t('vh.disputeReason')}>
              <Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
            </Field>
            {error && <p className="text-sm text-red-400">{error}</p>}
          </div>
        </Modal>
      )}
    </div>
  );
}
