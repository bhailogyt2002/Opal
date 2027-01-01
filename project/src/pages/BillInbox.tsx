import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, ClipboardCheck, Pencil, Receipt, X } from 'lucide-react';
import { supabase, type SupervisorBill } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { formatCurrency, formatDate } from '@/lib/format';
import { openStoredFile } from '@/lib/attachments';
import { expenseCategoryLabels } from '@/lib/expenseCategories';
import { useI18n } from '@/i18n';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import { Field, Textarea } from '@/components/ui/FormField';
import EmptyState from '@/components/ui/EmptyState';
import FileActionButtons from '@/components/ui/FileActionButtons';
import BillStatusBadge from '@/components/bills/BillStatusBadge';
import BillEditModal from '@/components/bills/BillEditModal';

type StatusFilter = SupervisorBill['status'] | 'all';
type ReviewAction = 'approve' | 'reject';

const filterIds: StatusFilter[] = ['pending', 'approved', 'edited_approved', 'rejected', 'all'];

export default function BillInbox() {
  const { user } = useAuth();
  const { t } = useI18n();
  const [bills, setBills] = useState<SupervisorBill[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [pageError, setPageError] = useState('');
  const [filter, setFilter] = useState<StatusFilter>('pending');
  const [editBill, setEditBill] = useState<SupervisorBill | null>(null);
  const [review, setReview] = useState<{ bill: SupervisorBill; action: ReviewAction } | null>(null);
  const [note, setNote] = useState('');
  const [reviewError, setReviewError] = useState('');
  const [reviewing, setReviewing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    const { data, error } = await supabase
      .from('supervisor_bills')
      .select('*, project:projects(name)')
      .order('created_at', { ascending: false });
    if (error) setLoadError('Could not load bills. Please try again.');
    setBills((data ?? []) as unknown as SupervisorBill[]);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const visible = useMemo(
    () => (filter === 'all' ? bills : bills.filter((b) => b.status === filter)),
    [bills, filter]
  );

  const counts = useMemo(() => ({
    pending: bills.filter((b) => b.status === 'pending').length,
    approved: bills.filter((b) => b.status === 'approved').length,
    edited_approved: bills.filter((b) => b.status === 'edited_approved').length,
    rejected: bills.filter((b) => b.status === 'rejected').length,
    all: bills.length,
  }), [bills]);

  const filterLabel = (id: StatusFilter) => (
    id === 'pending' ? t('bill.statusPending')
      : id === 'approved' ? t('bill.statusApproved')
        : id === 'edited_approved' ? t('bill.statusEditedApproved')
          : id === 'rejected' ? t('bill.statusRejected')
            : t('exp.all')
  );

  const openReview = (bill: SupervisorBill, action: ReviewAction) => {
    setNote('');
    setReviewError('');
    setReview({ bill, action });
  };

  const submitReview = async () => {
    if (!review || !user) return;
    const trimmed = note.trim();
    if (review.action === 'reject' && !trimmed) {
      setReviewError(t('bill.rejectReason'));
      return;
    }
    setReviewing(true);
    setReviewError('');
    const { error } = await supabase.rpc('fn_review_supervisor_bill', {
      p_reviewer_id: user.id,
      p_bill_id: review.bill.id,
      p_action: review.action,
      p_note: trimmed,
    });
    setReviewing(false);
    if (error) {
      setReviewError(error.message.includes('already reviewed')
        ? 'This bill was already reviewed.'
        : 'Could not complete the review. Please try again.');
      return;
    }
    setReview(null);
    load();
  };

  const view = (path: string) => {
    setPageError('');
    openStoredFile(path).catch(() => setPageError('Could not open that file. Please try again.'));
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-100">{t('bill.inboxTitle')}</h1>
        <p className="text-slate-400 text-sm mt-1">{t('bill.inboxSubtitle')}</p>
      </div>

      <div className="flex flex-wrap gap-2">
        {filterIds.map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-3.5 py-2 rounded-xl text-sm font-medium border transition-colors ${filter === f ? 'bg-slate-800 text-white border-white/10' : 'bg-white/[0.055] text-slate-400 border-white/10 hover:bg-white/[0.06]'}`}
          >
            {filterLabel(f)} <span className="opacity-70">({counts[f]})</span>
          </button>
        ))}
      </div>

      {loadError && <p className="text-sm text-red-400">{loadError}</p>}
      {pageError && <p className="text-sm text-red-400">{pageError}</p>}

      {loading ? (
        <div className="flex justify-center py-20"><div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" /></div>
      ) : visible.length === 0 ? (
        <EmptyState icon={ClipboardCheck} title={t('bill.noBills')} message={t('bill.noBillsMsg')} />
      ) : (
        <div className="space-y-3">
          {visible.map((bill) => (
            <div key={bill.id} className="glass bg-white/[0.055] rounded-2xl shadow-sm border border-white/10 p-4 sm:p-5">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-semibold text-slate-100 truncate">
                    {bill.is_shared ? t('shared.submitTitle') : bill.project?.name ?? t('bill.generalExpense')}
                  </p>
                  <p className="text-xs text-slate-400">
                    {bill.submitted_by || 'unknown'} · {formatDate(bill.bill_date)} · {expenseCategoryLabels[bill.category] ?? bill.category}
                  </p>
                  {(bill.payee || bill.description) && (
                    <p className="text-sm text-slate-400 truncate">{[bill.payee, bill.description].filter(Boolean).join(' - ')}</p>
                  )}
                  {bill.edited_at && bill.edited_by && (
                    <p className="text-xs text-amber-300/80">{t('bill.editedBy', { name: bill.edited_by })}</p>
                  )}
                  {bill.review_note && <p className="text-sm text-slate-400">{t('bill.notes')}: {bill.review_note}</p>}
                </div>
                <div className="flex items-center gap-3 flex-shrink-0">
                  <span className="text-base font-bold text-slate-100">{formatCurrency(bill.amount, bill.currency)}</span>
                  <BillStatusBadge status={bill.status} />
                </div>
              </div>
              <div className="mt-3 pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  <button onClick={() => view(bill.attachment_path)} className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-300 hover:text-blue-300">
                    <Receipt size={14} /> {t('bill.viewBill')}
                  </button>
                  <FileActionButtons path={bill.attachment_path} title="Supervisor bill" onError={setPageError} />
                </div>
                {bill.status === 'pending' && (
                  <div className="flex gap-2">
                    <Button size="sm" variant="secondary" icon={<Pencil size={14} />} onClick={() => setEditBill(bill)}>{t('bill.editRequest')}</Button>
                    <Button size="sm" variant="danger" icon={<X size={14} />} onClick={() => openReview(bill, 'reject')}>{t('bill.statusRejected')}</Button>
                    <Button size="sm" variant="success" icon={<Check size={14} />} onClick={() => openReview(bill, 'approve')}>{t('bill.statusApproved')}</Button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {editBill && (
        <BillEditModal
          bill={editBill}
          onClose={() => setEditBill(null)}
          onSaved={() => { setEditBill(null); load(); }}
        />
      )}

      {review && (
        <Modal open onClose={() => setReview(null)} title={review.action === 'approve' ? t('bill.statusApproved') : t('bill.statusRejected')}
          footer={
            <>
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={() => setReview(null)}>{t('exp.cancel')}</Button>
                <Button variant={review.action === 'approve' ? 'success' : 'danger'} loading={reviewing} onClick={submitReview}>
                  {review.action === 'approve' ? t('bill.statusApproved') : t('bill.statusRejected')}
                </Button>
              </div>
            </>
          }
        >
          <div className="space-y-4">
            <p className="text-sm text-slate-400">
              {review.action === 'approve'
                ? t('bill.approveAdds', { amount: formatCurrency(review.bill.amount, review.bill.currency), project: review.bill.project?.name ?? '—' })
                : t('bill.rejectHint')}
            </p>
            <Field label={review.action === 'approve' ? t('bill.approveNote') : t('bill.rejectReason')}>
              <Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
            {reviewError && <p className="text-sm text-red-400">{reviewError}</p>}
          </div>
        </Modal>
      )}
    </div>
  );
}
