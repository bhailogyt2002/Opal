import { useCallback, useEffect, useState } from 'react';
import { FileUp, Plus, Receipt } from 'lucide-react';
import { supabase, type SupervisorBill } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { logActivity } from '@/lib/activityLog';
import { formatCurrency, formatDate } from '@/lib/format';
import { openStoredFile } from '@/lib/attachments';
import { expenseCategoryLabels } from '@/lib/expenseCategories';
import { sendTelegramAlert } from '@/lib/telegramNotify';
import { useI18n } from '@/i18n';
import Button from '@/components/ui/Button';
import EmptyState from '@/components/ui/EmptyState';
import FileActionButtons from '@/components/ui/FileActionButtons';
import BillStatusBadge from '@/components/bills/BillStatusBadge';
import SubmitBillModal from '@/components/bills/SubmitBillModal';

export default function SupervisorBills() {
  const { user } = useAuth();
  const { t } = useI18n();
  const submitter = user?.display_name || user?.username || '';
  const [bills, setBills] = useState<SupervisorBill[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [viewError, setViewError] = useState('');
  const [submitOpen, setSubmitOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    const { data, error } = await supabase
      .from('supervisor_bills')
      .select('*, project:projects(name)')
      .eq('submitted_by', submitter)
      .order('created_at', { ascending: false });
    if (error) setLoadError('Could not load your submitted bills. Please try again.');
    setBills((data ?? []) as unknown as SupervisorBill[]);
    setLoading(false);
  }, [submitter]);

  useEffect(() => { load(); }, [load]);

  const view = (path: string) => {
    setViewError('');
    openStoredFile(path).catch(() => setViewError('Could not open that file. Please try again.'));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-100">{t('bill.supervisorTitle')}</h1>
          <p className="text-slate-400 text-sm mt-1">{t('bill.supervisorSubtitle')}</p>
        </div>
        <Button icon={<Plus size={16} />} onClick={() => setSubmitOpen(true)}>{t('bill.submit')}</Button>
      </div>

      {loadError && <p className="text-sm text-red-400">{loadError}</p>}
      {viewError && <p className="text-sm text-red-400">{viewError}</p>}

      {loading ? (
        <div className="flex justify-center py-20"><div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" /></div>
      ) : bills.length === 0 ? (
        <EmptyState icon={FileUp} title={t('bill.empty')} message={t('bill.emptyMsg')} />
      ) : (
        <div className="space-y-3">
          {bills.map((bill) => (
            <div key={bill.id} className="glass bg-white/[0.055] rounded-2xl shadow-sm border border-white/10 p-4 sm:p-5">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-semibold text-slate-100 truncate">
                    {bill.is_shared ? t('shared.submitTitle') : bill.project?.name ?? t('bill.generalExpense')}
                  </p>
                  <p className="text-xs text-slate-400">
                    {formatDate(bill.bill_date)} · {expenseCategoryLabels[bill.category] ?? bill.category}
                  </p>
                  {(bill.payee || bill.description) && (
                    <p className="text-sm text-slate-400 truncate">{[bill.payee, bill.description].filter(Boolean).join(' - ')}</p>
                  )}
                  {bill.status === 'rejected' && bill.review_note && (
                    <p className="text-sm text-red-400">{t('bill.rejectReason')}: {bill.review_note}</p>
                  )}
                  {bill.edited_at && bill.edited_by && (
                    <p className="text-xs text-slate-400">{t('bill.editedBy', { name: bill.edited_by })}</p>
                  )}
                </div>
                <div className="flex items-center gap-3 flex-shrink-0">
                  <span className="text-base font-bold text-slate-100">{formatCurrency(bill.amount, bill.currency)}</span>
                  <BillStatusBadge status={bill.status} />
                </div>
              </div>
              <div className="mt-3 pt-3 border-t border-white/10 flex items-center gap-3">
                <button onClick={() => view(bill.attachment_path)} className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-300 hover:text-blue-300">
                  <Receipt size={14} /> {t('bill.viewBill')}
                </button>
                <FileActionButtons path={bill.attachment_path} title="Supervisor bill" onError={setViewError} />
              </div>
            </div>
          ))}
        </div>
      )}

      {submitOpen && (
        <SubmitBillModal
          submitter={submitter}
          onClose={() => setSubmitOpen(false)}
          onSubmitted={() => {
            setSubmitOpen(false);
            void load();
            void logActivity({
              actor: user,
              module: 'bills',
              action: 'submit',
              summary: `Submitted a supervisor bill (${submitter || 'Supervisor'})`,
              meta: { submitted_by: submitter || 'Supervisor' },
            });
            void sendTelegramAlert({
              type: 'bill',
              supervisor: submitter || 'Supervisor',
              billRef: 'NEW-BILL',
              amount: 'Submitted',
              category: t('bill.supervisorTitle'),
            });
          }}
        />
      )}
    </div>
  );
}