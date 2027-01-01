import { useEffect, useState } from 'react';
import { History } from 'lucide-react';
import { supabase, type SupervisorBill, type SupervisorBillAudit } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { uploadToR2, deleteFromR2 } from '@/lib/r2';
import { useI18n } from '@/i18n';
import { formatDate } from '@/lib/format';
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
import { useProjectOptions } from '@/lib/useProjectOptions';

type Props = { bill: SupervisorBill; onClose: () => void; onSaved: () => void };

const FIELD_LABEL_KEYS: Record<string, 'bill.fieldProject' | 'bill.fieldDate' | 'bill.fieldCategory' | 'bill.fieldAmount' | 'bill.fieldPayee' | 'bill.fieldDescription' | 'bill.fieldAttachment'> = {
  project_id: 'bill.fieldProject',
  bill_date: 'bill.fieldDate',
  category: 'bill.fieldCategory',
  amount: 'bill.fieldAmount',
  payee: 'bill.fieldPayee',
  description: 'bill.fieldDescription',
  attachment_path: 'bill.fieldAttachment',
};

export default function BillEditModal({ bill, onClose, onSaved }: Props) {
  const { user } = useAuth();
  const { t } = useI18n();
  const { options, loading: projectsLoading, error: projectsError } = useProjectOptions(false);
  const [projectId, setProjectId] = useState(bill.project_id ?? '');
  const [form, setForm] = useState<ExpenseFormState>(() => ({
    ...emptyExpenseForm(),
    expense_date: bill.bill_date,
    category: bill.category,
    amount: String(bill.amount),
    currency: bill.currency || 'AED',
    payee: bill.payee || '',
    notes: bill.description || '',
    attachment_path: bill.attachment_path || '',
  }));
  const [audit, setAudit] = useState<SupervisorBillAudit[]>([]);
  const [auditLoading, setAuditLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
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

  useEffect(() => {
    let active = true;
    (async () => {
      const { data, error: err } = await supabase
        .from('supervisor_bill_audit')
        .select('*')
        .eq('bill_id', bill.id)
        .order('created_at', { ascending: false });
      if (!active) return;
      setAudit(err ? [] : ((data ?? []) as SupervisorBillAudit[]));
      setAuditLoading(false);
    })();
    return () => { active = false; };
  }, [bill.id]);

  const replaceAttachment = async (file: File) => {
    setUploadError('');
    setUploading(true);
    const previous = form.attachment_path;
    try {
      const key = await uploadToR2('bills', bill.id, file);
      if (previous && previous !== key) await deleteFromR2(previous).catch(() => {});
      setForm((f) => ({ ...f, attachment_path: key }));
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed. Please try again.');
    } finally {
      setUploading(false);
    }
  };

  const clearAttachment = async () => {
    const previous = form.attachment_path;
    setForm((f) => ({ ...f, attachment_path: '' }));
    if (previous) await deleteFromR2(previous).catch(() => {});
  };

  const save = async () => {
    if (!user) return;
    setError('');
    const amount = Number(form.amount);
    if (!projectId) { setError(t('bill.errProject')); return; }
    if (!(amount > 0)) { setError(t('bill.errAmount')); return; }
    if (!form.attachment_path) { setError(t('bill.errAttachment')); return; }

    setSaving(true);
    const { error: rpcError } = await supabase.rpc('fn_edit_supervisor_bill', {
      p_actor_id: user.id,
      p_bill_id: bill.id,
      p_project_id: projectId,
      p_bill_date: form.expense_date,
      p_category: form.category,
      p_amount: amount,
      p_currency: form.currency,
      p_payee: form.payee.trim(),
      p_description: form.notes.trim(),
      p_attachment_path: form.attachment_path,
    });
    setSaving(false);
    if (rpcError) { setError(t('bill.errEdit')); return; }
    onSaved();
  };

  const message = error || uploadError || projectsError;

  return (
    <Modal open onClose={onClose} title={t('bill.editTitle')} size="lg"
      footer={
        <>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>{t('exp.cancel')}</Button>
            <Button onClick={save} loading={saving}>{t('bill.saveChanges')}</Button>
          </div>
        </>
      }
    >
      <div className="space-y-4">
        <Field label={t('bill.fieldProject')}>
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
        </Field>

        <ExpenseFormFields form={form} onChange={setForm} idPrefix="bill-edit" />

        <div className="pt-3 border-t border-white/10">
          <AttachmentField
            value={form.attachment_path}
            uploading={uploading}
            onSelect={(f) => { setScanFile(f); void replaceAttachment(f); }}
            onRemove={clearAttachment}
            label={t('bill.attachLabel')}
          />
          <div className="mt-2">
            <BillScanButton file={scanFile} onScan={applyScan} />
          </div>
        </div>

        <div className="pt-3 border-t border-white/10">
          <div className="flex items-center gap-2 mb-3">
            <History size={15} className="text-slate-400" />
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">{t('bill.auditLog')}</p>
          </div>
          {auditLoading ? (
            <p className="text-sm text-slate-400">…</p>
          ) : audit.length === 0 ? (
            <p className="text-sm text-slate-400">{t('bill.auditEmpty')}</p>
          ) : (
            <ul className="space-y-2">
              {audit.map((entry) => (
                <li key={entry.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                  <p className="text-xs text-slate-400">
                    {entry.action === 'edit' ? t('bill.editRequest') : entry.action === 'approve' ? t('bill.statusApproved') : t('bill.statusRejected')}
                    {' · '}
                    {t('bill.editedBy', { name: entry.actor_name || '—' })}
                    {' · '}
                    {formatDate(entry.created_at)}
                  </p>
                  {entry.changes.length > 0 && (
                    <ul className="mt-1.5 space-y-0.5">
                      {entry.changes.map((c, i) => (
                        <li key={i} className="text-xs text-slate-300">
                          <span className="text-slate-400">{t(FIELD_LABEL_KEYS[c.field] ?? 'bill.fieldDescription')}:</span>{' '}
                          <span className="line-through opacity-60">{c.from || '—'}</span>
                          {' → '}
                          <span className="font-medium text-amber-200">{c.to || '—'}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        {message && <p className="text-sm text-red-400">{message}</p>}
      </div>
    </Modal>
  );
}
