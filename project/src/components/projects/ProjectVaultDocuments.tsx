import { useEffect, useState } from 'react';
import { AlertCircle, Download, Eye, FileText, FolderInput, Unlink } from 'lucide-react';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import QuotePreview from '@/components/vault/quote/QuotePreview';
import { supabase } from '@/lib/supabase';
import { formatDate } from '@/lib/format';
import { computeQuoteTotals, formatAmount } from '@/lib/quoteDocument';
import { downloadRecordWord, previewRecord, printRecord } from '@/lib/vaultRecordOutput';
import type { VoucherDocumentRecord } from '@/lib/voucherDocuments';

type ProjectOption = { id: string; name: string };

type Props = {
  records: VoucherDocumentRecord[];
  showAmount: boolean;
  onChanged?: () => void;
};

type Action = 'view' | 'pdf' | 'docx' | 'move';

export default function ProjectVaultDocuments({ records, showAmount, onChanged }: Props) {
  const [items, setItems] = useState<VoucherDocumentRecord[]>(records);
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [busy, setBusy] = useState<{ id: string; action: Action } | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [preview, setPreview] = useState<{ title: string; html: string } | null>(null);

  useEffect(() => {
    setItems(records);
  }, [records]);

  useEffect(() => {
    let active = true;
    void supabase
      .from('projects')
      .select('id, name')
      .order('name', { ascending: true })
      .then(({ data }) => {
        if (active && Array.isArray(data)) {
          setProjects(data as ProjectOption[]);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const run = async (record: VoucherDocumentRecord, action: Exclude<Action, 'move'>) => {
    setBusy({ id: record.id, action });
    setError('');
    setNotice('');
    try {
      if (action === 'view') {
        setPreview({ title: record.title, html: await previewRecord(record) });
      } else if (action === 'pdf') {
        await printRecord(record);
      } else {
        await downloadRecordWord(record);
      }
    } catch (err) {
      console.error(`Voucher ${action} failed`, err);
      setError(`Could not ${action === 'view' ? 'open' : 'export'} "${record.title}". Please try again.`);
    } finally {
      setBusy(null);
    }
  };

  const reassignProject = async (record: VoucherDocumentRecord, targetProjectId: string) => {
    const nextProjectId = targetProjectId === '__unassign__' ? null : targetProjectId;
    const targetProject = projects.find((p) => p.id === nextProjectId);

    setBusy({ id: record.id, action: 'move' });
    setError('');
    setNotice('');

    try {
      const { error: uerr } = await supabase
        .from('voucher_documents')
        .update({ project_id: nextProjectId })
        .eq('id', record.id);

      if (uerr) throw new Error(uerr.message);

      setItems((prev) => prev.filter((row) => row.id !== record.id));
      setNotice(
        nextProjectId
          ? `"${record.title}" moved to ${targetProject?.name || 'selected project'}.`
          : `"${record.title}" unassigned and returned to Voucher Vault.`,
      );
      onChanged?.();
    } catch (err) {
      console.error('Project reassignment failed', err);
      setError(err instanceof Error ? `Could not update project: ${err.message}` : 'Could not update project assignment.');
    } finally {
      setBusy(null);
    }
  };

  const isBusy = (id: string, action: Action) => busy?.id === id && busy.action === action;

  return (
    <div className="space-y-3">
      {error && (
        <div className="flex items-center gap-2 p-3 rounded-xl bg-red-500/10 text-red-400 text-sm">
          <AlertCircle size={16} className="flex-shrink-0" /> {error}
        </div>
      )}

      {notice && !error && (
        <div className="flex items-center gap-2 p-3 rounded-xl bg-emerald-500/10 text-emerald-300 text-sm">
          {notice}
        </div>
      )}

      <div className="glass bg-white/[0.055] rounded-2xl shadow-sm border border-white/10 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px]">
            <thead>
              <tr className="bg-white/[0.03] border-b border-white/10">
                <th className="text-left text-xs font-semibold text-slate-400 px-4 py-3">Title</th>
                <th className="text-left text-xs font-semibold text-slate-400 px-4 py-3">Date</th>
                {showAmount && <th className="text-right text-xs font-semibold text-slate-400 px-4 py-3">Amount</th>}
                <th className="text-right text-xs font-semibold text-slate-400 px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {items.map((record) => {
                const currentProjectId = record.project_id ?? '__unassign__';
                const otherProjects = projects.filter((p) => p.id !== record.project_id);

                return (
                  <tr key={record.id} className="hover:bg-white/[0.06] transition-colors">
                    <td className="px-4 py-3">
                      <p className="text-sm font-medium text-slate-100">{record.title}</p>
                      <span className="mt-1 inline-flex items-center rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-300">
                        Voucher Vault
                      </span>
                    </td>
                    <td className="px-4 py-3 text-sm text-slate-400">{formatDate(record.updated_at)}</td>
                    {showAmount && (
                      <td className="px-4 py-3 text-right text-sm font-bold text-slate-100">
                        {formatAmount(computeQuoteTotals(record.document).total)}
                      </td>
                    )}
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        <Button
                          variant="secondary"
                          size="sm"
                          icon={<Eye size={14} />}
                          loading={isBusy(record.id, 'view')}
                          disabled={busy !== null}
                          onClick={() => run(record, 'view')}
                        >
                          View
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          icon={<Download size={14} />}
                          loading={isBusy(record.id, 'pdf')}
                          disabled={busy !== null}
                          onClick={() => run(record, 'pdf')}
                        >
                          PDF
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          icon={<FileText size={14} />}
                          loading={isBusy(record.id, 'docx')}
                          disabled={busy !== null}
                          onClick={() => run(record, 'docx')}
                        >
                          Word
                        </Button>

                        <Button
                          variant="secondary"
                          size="sm"
                          icon={<Unlink size={14} />}
                          loading={isBusy(record.id, 'move')}
                          disabled={busy !== null}
                          onClick={() => void reassignProject(record, '__unassign__')}
                        >
                          Unassign
                        </Button>

                        <label className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-slate-900/80 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-amber-400/50 transition-colors">
                          <FolderInput size={13} className="text-amber-300" />
                          <select
                            aria-label={`Move ${record.title} to another project`}
                            value={currentProjectId}
                            disabled={busy !== null || otherProjects.length === 0}
                            onChange={(e) => {
                              const val = e.target.value;
                              if (val && val !== currentProjectId) {
                                void reassignProject(record, val);
                              }
                            }}
                            className="bg-transparent text-xs text-slate-200 focus:outline-none cursor-pointer"
                          >
                            <option value={currentProjectId} disabled className="bg-slate-900 text-slate-400">
                              Move to...
                            </option>
                            {otherProjects.map((proj) => (
                              <option key={proj.id} value={proj.id} className="bg-slate-900 text-slate-100">
                                {proj.name}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={preview !== null}
        onClose={() => setPreview(null)}
        title={preview?.title ?? 'Preview'}
        size="xl"
        footer={
          <div className="flex justify-end">
            <Button variant="secondary" onClick={() => setPreview(null)}>Close</Button>
          </div>
        }
      >
        {preview && <QuotePreview html={preview.html} />}
      </Modal>
    </div>
  );
}