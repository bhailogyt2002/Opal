import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useDraftAttachment } from '@/lib/useDraftAttachment';
import { useProjectOptions } from '@/lib/useProjectOptions';
import { useI18n } from '@/i18n';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import { Field } from '@/components/ui/FormField';
import AttachmentField from '@/components/ui/AttachmentField';
import BillScanButton from '@/components/BillScanButton';
import type { ScannedBill } from '@/lib/billScan';
import ProjectSelect from '@/components/bills/ProjectSelect';
import ExpenseFormFields, {
  emptyExpenseForm, type ExpenseFormState,
} from '@/components/bills/ExpenseFormFields';

type Props = { submitter: string; onClose: () => void; onSubmitted: () => void };

export default function SubmitBillModal({ submitter, onClose, onSubmitted }: Props) {
  const { t } = useI18n();
  const [draftId] = useState(() => crypto.randomUUID());
  const attachment = useDraftAttachment('bills', draftId);
  const { options, loading: projectsLoading, error: projectsError } = useProjectOptions(true);
  const [projectId, setProjectId] = useState('');
  const [isShared, setIsShared] = useState(false);
  const [form, setForm] = useState<ExpenseFormState>(emptyExpenseForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [scanFile, setScanFile] = useState<File | null>(null);

  const applyScan = (d: ScannedBill) => {
    setForm((f) => ({
      ...f,
      payee: d.vendor || f.payee,
      expense_date: d.date || f.expense_date,
      amount: d.total || f.amount,
      notes: [f.notes.trim(), d.vatNumber ? `TRN ${d.vatNumber}` : '', d.referenceNo ? `Ref ${d.referenceNo}` : '']
        .filter(Boolean)
        .join(' · '),
    }));
  };

  const close = () => {
    void attachment.discard();
    onClose();
  };

  const save = async () => {
    setError('');
    const amount = Number(form.amount);
    // Project selection is optional: no project = general expense (lands in
    // Main Expenses on approval). Shared / General Stock keeps its sentinel.
    let payloadProjectId: string | null = null;
    if (isShared) {
      const { data: sentinel } = await supabase
        .from('projects').select('id').eq('name', 'Shared / General Stock').limit(1).maybeSingle();
      if (!sentinel) { setError(t('shared.loadError')); return; }
      payloadProjectId = sentinel.id;
    } else if (projectId) {
      payloadProjectId = projectId;
    }
    if (!(amount > 0)) { setError(t('bill.errAmount')); return; }
    if (!attachment.path) { setError(t('bill.errAttachment')); return; }
    if (!submitter) { setError('Your account name is missing. Please sign out and sign in again.'); return; }

    setSaving(true);
    const { error: dbError } = await supabase.from('supervisor_bills').insert({
      id: draftId,
      project_id: payloadProjectId,
      submitted_by: submitter,
      bill_date: form.expense_date,
      category: form.category,
      amount,
      currency: form.currency,
      payee: form.payee.trim(),
      description: form.notes.trim(),
      attachment_path: attachment.path,
      is_shared: isShared,
      status: 'pending',
    });
    setSaving(false);
    if (dbError) { setError(t('bill.errSave')); return; }
    onSubmitted();
  };

  const message = error || attachment.error || projectsError;

  return (
    <Modal open onClose={close} title={t('bill.submit')} size="lg"
      footer={
        <>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={close}>{t('exp.cancel')}</Button>
            <Button onClick={save} loading={saving} disabled={attachment.uploading}>{t('bill.submit')}</Button>
          </div>
        </>
      }
    >
      <div className="space-y-4">
        <Field label={t('bill.fieldProject')}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => { setIsShared(false); }}
              className={`px-3 py-2.5 rounded-xl text-sm font-medium border text-start transition-colors ${!isShared ? 'bg-amber-500/15 border-amber-400 text-amber-200' : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.07]'}`}
            >
              {t('bill.fieldProject')}
            </button>
            <button
              type="button"
              onClick={() => { setIsShared(true); setProjectId(''); }}
              className={`px-3 py-2.5 rounded-xl text-sm font-medium border text-start transition-colors ${isShared ? 'bg-cyan-500/15 border-cyan-400 text-cyan-200' : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.07]'}`}
            >
              {t('shared.submitTitle')}
            </button>
          </div>
          {isShared ? (
            <p className="mt-2 text-xs text-cyan-300/80">{t('shared.submitHint')}</p>
          ) : (
            <div className="mt-2 space-y-2">
              <ProjectSelect
                options={options}
                value={projectId}
                onChange={setProjectId}
                loading={projectsLoading}
                labels={{
                  placeholder: t('bill.selectProject'),
                  search: t('bill.searchProject'),
                  empty: t('bill.noProjects'),
                  loading: t('bill.loadingProjects'),
                  change: t('bill.change'),
                  noLocation: t('proj.locationNotSet'),
                  noClient: t('proj.noClient'),
                }}
              />
              <p className="text-xs text-slate-400/80">{t('bill.projectOptionalHint')}</p>
            </div>
          )}
        </Field>

        <ExpenseFormFields form={form} onChange={setForm} idPrefix="bill-form" />

        <div className="pt-3 border-t border-white/10">
          <AttachmentField
            value={attachment.path}
            uploading={attachment.uploading}
            onSelect={(f) => { setScanFile(f); void attachment.select(f); }}
            onRemove={() => { setScanFile(null); void attachment.discard(); }}
            label={t('bill.attachLabel')}
          />
          <div className="mt-2">
            <BillScanButton file={scanFile} onScan={applyScan} />
          </div>
        </div>

        {message && <p className="text-sm text-red-400">{message}</p>}
      </div>
    </Modal>
  );
}
