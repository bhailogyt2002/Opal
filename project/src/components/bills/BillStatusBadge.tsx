import type { SupervisorBill } from '@/lib/supabase';
import { useI18n, type TranslationKey } from '@/i18n';

const config: Record<SupervisorBill['status'], { key: TranslationKey; className: string }> = {
  pending: { key: 'bill.statusPending', className: 'bg-amber-500/10 text-amber-300 border-amber-400/30' },
  approved: { key: 'bill.statusApproved', className: 'bg-emerald-500/10 text-emerald-300 border-emerald-400/30' },
  edited_approved: { key: 'bill.statusEditedApproved', className: 'bg-teal-500/10 text-teal-300 border-teal-400/30' },
  rejected: { key: 'bill.statusRejected', className: 'bg-red-500/10 text-red-400 border-red-500/30' },
};

export default function BillStatusBadge({ status }: { status: SupervisorBill['status'] }) {
  const { t } = useI18n();
  const c = config[status];
  return <span className={`px-2.5 py-1 text-xs font-medium rounded-full border ${c.className}`}>{t(c.key)}</span>;
}
