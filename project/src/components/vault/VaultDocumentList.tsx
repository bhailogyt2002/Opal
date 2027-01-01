import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  BadgeCheck,
  ChevronDown,
  FileDown,
  FolderOpen,
  Link2,
  MessageCircle,
  Pencil,
  Search,
  Share2,
  Trash2,
} from 'lucide-react';
import Button from '@/components/ui/Button';
import EmptyState from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/FormField';
import Modal from '@/components/ui/Modal';
import { formatDate } from '@/lib/format';
import { useI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import {
  bilingualLabel,
  computeQuoteTotals,
  formatAmount,
  QUOTE_KIND_NAMES,
  type QuoteKind,
} from '@/lib/quoteDocument';
import {
  assignVoucherDocument,
  createSignLink,
  listActiveProjects,
  listDocumentsByKind,
  type ActiveProject,
  type VoucherDocumentRecord,
} from '@/lib/voucherDocuments';
import { printRecord } from '@/lib/vaultRecordOutput';

type Props = {
  kind: QuoteKind;
  reloadKey: number;
  onOpen: (record: VoucherDocumentRecord) => void;
};

type AssignmentFilter = 'all' | 'unassigned' | 'assigned';
type SortMode = 'newest' | 'oldest' | 'amount_desc';

const PUBLIC_APP_URL = (import.meta.env.VITE_PUBLIC_APP_URL as string | undefined)?.replace(/\/+$/, '') || 'https://aurastonedubai.com';

/** Live origin when the app runs on the real domain; the pinned public URL in
 *  previews/dev so shared links never point at a temporary sandbox host. */
function shareOrigin(): string {
  if (typeof window !== 'undefined' && /^[^:]+:\/\/(www\.)?aurastonedubai\.com$/.test(window.location.origin)) {
    return window.location.origin;
  }
  return PUBLIC_APP_URL;
}

function buildSignUrl(token: string): string {
  return `${shareOrigin()}/#/sign/${token}`;
}

function buildShareSummary(record: VoucherDocumentRecord, kindLabel: string): string {
  const number = record.document?.number?.trim() || 'Auto';
  const client = [record.document?.client?.en, record.document?.client?.ar].filter(Boolean).join(' / ');
  const total = computeQuoteTotals(record.document).total;
  const project = record.project_id ? record.project?.name ?? 'Linked project' : 'Unassigned';

  return [
    `${kindLabel}: ${record.title}`,
    `Number: ${number}`,
    client ? `Client: ${client}` : null,
    `Date: ${formatDate(record.created_at)}`,
    `Amount: ${formatAmount(total)}`,
    `Project: ${project}`,
  ]
    .filter(Boolean)
    .join('\n');
}

export default function VaultDocumentList({ kind, reloadKey, onOpen }: Props) {
  const { t } = useI18n();
  const [records, setRecords] = useState<VoucherDocumentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [query, setQuery] = useState('');
  const [assignmentFilter, setAssignmentFilter] = useState<AssignmentFilter>('all');
  const [sortMode, setSortMode] = useState<SortMode>('newest');
  const [pendingDelete, setPendingDelete] = useState<VoucherDocumentRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRecords(await listDocumentsByKind(kind));
      setError('');
    } catch (err) {
      setRecords([]);
      setError(err instanceof Error ? `Could not load documents: ${err.message}` : 'Could not load documents.');
    } finally {
      setLoading(false);
    }
  }, [kind]);

  useEffect(() => {
    load();
  }, [load, reloadKey]);

  const onAssigned = (id: string, project: ActiveProject) => {
    setRecords((current) =>
      current.map((record) =>
        record.id === id ? { ...record, project_id: project.id, project: { name: project.name } } : record,
      ),
    );
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    setError('');
    setNotice('');
    try {
      const { error: derr } = await supabase.from('voucher_documents').delete().eq('id', pendingDelete.id);
      if (derr) throw new Error(derr.message);
      setRecords((current) => current.filter((r) => r.id !== pendingDelete.id));
      setNotice(`"${pendingDelete.title}" deleted.`);
      setPendingDelete(null);
    } catch (err) {
      setError(err instanceof Error ? `Could not delete: ${err.message}` : 'Could not delete this document.');
    } finally {
      setDeleting(false);
    }
  };

  const counts = useMemo(() => {
    const assigned = records.filter((r) => Boolean(r.project_id)).length;
    return {
      all: records.length,
      assigned,
      unassigned: records.length - assigned,
    };
  }, [records]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = records.filter((record) => {
      if (assignmentFilter === 'assigned' && !record.project_id) return false;
      if (assignmentFilter === 'unassigned' && record.project_id) return false;
      if (!q) return true;
      const number = record.document?.number ?? '';
      const client = [record.document?.client?.en, record.document?.client?.ar].filter(Boolean).join(' ');
      return `${number} ${record.title} ${client} ${record.project?.name ?? ''}`.toLowerCase().includes(q);
    });

    return [...filtered].sort((a, b) => {
      if (sortMode === 'amount_desc') {
        return computeQuoteTotals(b.document).total - computeQuoteTotals(a.document).total;
      }
      const timeA = new Date(a.created_at).getTime();
      const timeB = new Date(b.created_at).getTime();
      return sortMode === 'oldest' ? timeA - timeB : timeB - timeA;
    });
  }, [records, query, assignmentFilter, sortMode]);

  const label = bilingualLabel(QUOTE_KIND_NAMES[kind]);

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-400">Saved {label}</h2>
        {!loading && <span className="text-xs text-slate-400">{visible.length} shown</span>}
      </div>

      <div className="flex flex-col md:flex-row md:items-center gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search size={16} className="absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('vault.search')} className="ps-9" />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {([
            ['all', `All (${counts.all})`],
            ['unassigned', `Unassigned (${counts.unassigned})`],
            ['assigned', `Assigned (${counts.assigned})`],
          ] as [AssignmentFilter, string][]).map(([key, text]) => {
            const active = assignmentFilter === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setAssignmentFilter(key)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors border ${
                  active
                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                    : 'bg-white/[0.04] text-slate-400 border-white/10 hover:text-slate-100'
                }`}
              >
                {text}
              </button>
            );
          })}
        </div>

        <select
          aria-label="Sort documents"
          value={sortMode}
          onChange={(e) => setSortMode(e.target.value as SortMode)}
          className="rounded-lg border border-white/10 bg-slate-900/80 px-3 py-1.5 text-xs font-medium text-slate-200 
        focus:outline-none focus:border-amber-400/50 md:ms-auto"
        >
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
          <option value="amount_desc">Highest amount</option>
        </select>
      </div>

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

      {loading ? (
        <div className="flex justify-center py-12">
          <div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
        </div>
      ) : visible.length === 0 ? (
        <div className="rounded-2xl glass bg-white/[0.055] border border-white/10">
          <EmptyState
            icon={FolderOpen}
            title={records.length === 0 ? `No ${label} saved yet` : t('vault.noMatch')}
            message={
              records.length === 0
                ? 'Documents you create from the Create menu are saved here, whether or not they are assigned to a project.'
                : t('vault.search')
            }
          />
        </div>
      ) : (
        <div className="rounded-2xl glass bg-white/[0.055] border border-white/10 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px]">
              <thead>
                <tr className="bg-white/[0.03] border-b border-white/10">
                  <th className="text-start text-xs font-semibold text-slate-400 px-4 py-3 whitespace-nowrap">Number</th>
                  <th className="text-start text-xs font-semibold text-slate-400 px-4 py-3">Title</th>
                  <th className="text-start text-xs font-semibold text-slate-400 px-4 py-3 whitespace-nowrap">Saved</th>
                  <th className="text-start text-xs font-semibold text-slate-400 px-4 py-3">Project</th>
                  <th className="text-end text-xs font-semibold text-slate-400 px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {visible.map((record) => {
                  const number = record.document?.number?.trim();
                  const projectName = record.project_id ? record.project?.name ?? 'Linked project' : null;
                  return (
                    <tr key={record.id} className="hover:bg-white/[0.06] transition-colors">
                      <td className="px-4 py-3 whitespace-nowrap">
                        {number ? (
                          <span className="text-sm font-mono font-semibold text-slate-100">{number}</span>
                        ) : (
                          <span className="text-xs italic text-slate-400">{t('num.auto')}</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-sm font-medium text-slate-100 min-w-[12rem]">{record.title}</p>
                        {record.signed_status === 'signed' && (
                          <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-300">
                            <BadgeCheck size={12} />
                            Signed{record.signer_name ? ` · ${record.signer_name}` : ''}
                            {record.signed_at ? ` · ${formatDate(record.signed_at)}` : ''}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-sm text-slate-400 whitespace-nowrap">{formatDate(record.created_at)}</td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {projectName ? (
                          <span className="inline-flex items-center rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-300">
                            {projectName}
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-full bg-amber-500/10 px-2 py-0.5 text-xs font-medium text-amber-300">
                            Unassigned
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button variant="secondary" size="sm" icon={<Pencil size={14} />} onClick={() => onOpen(record)}>
                            Open
                          </Button>
                          {record.signed_status === 'signed' && record.signature_data && (
                            <DownloadSignedPdfButton record={record} />
                          )}
                          <ShareDocumentMenu record={record} kindLabel={label} />
                          {!record.project_id && <AssignProjectMenu documentId={record.id} onAssigned={onAssigned} />}
                          <Button
                            variant="secondary"
                            size="sm"
                            icon={<Trash2 size={14} className="text-red-400" />}
                            onClick={() => setPendingDelete(record)}
                            aria-label={`Delete ${record.title}`}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={pendingDelete !== null}
        onClose={() => !deleting && setPendingDelete(null)}
        title="Delete document?"
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setPendingDelete(null)} disabled={deleting}>
              Cancel
            </Button>
            <Button
              variant="secondary"
              onClick={() => void confirmDelete()}
              loading={deleting}
              className="!bg-red-500/15 !text-red-300 !border-red-500/30 hover:!bg-red-500/25"
            >
              Delete
            </Button>
          </div>
        }
      >
        <p className="text-sm text-slate-300">
          Are you sure you want to permanently delete{' '}
          <span className="font-semibold text-slate-100">{pendingDelete?.title}</span>? This cannot be undone.
        </p>
      </Modal>
    </section>
  );
}

function ShareDocumentMenu({ record, kindLabel }: { record: VoucherDocumentRecord; kindLabel: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<'pdf' | 'link' | null>(null);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  type ShareOutcome = 'shared' | 'whatsapp' | 'copied' | 'aborted';

  /** Mobile-safe share: the native sheet must be triggered inside the tap
   *  gesture, so prefer it first; WhatsApp navigation (not window.open, which
   *  WebViews block) and clipboard come after any awaited work. */
  const shareText = async (text: string): Promise<ShareOutcome> => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: 'Aura Stone UAE', text });
        return 'shared';
      } catch (err) {
        const name = err instanceof DOMException ? err.name : '';
        if (name === 'AbortError') return 'aborted';
        // NotAllowedError (share outside the gesture) and others fall through.
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      return 'copied';
    } catch {
      // Clipboard can be denied in WebViews; open WhatsApp as the last resort.
    }
    window.location.href = `https://wa.me/?text=${encodeURIComponent(text)}`;
    return 'whatsapp';
  };

  const sendPdf = () => {
    setBusy('pdf');
    setError('');
    setInfo('');
    void shareText(buildShareSummary(record, kindLabel)).then((outcome) => {
      setBusy(null);
      if (outcome === 'copied') setInfo('Copied — paste it in any chat.');
      if (outcome !== 'aborted') setOpen(false);
    });
  };

  const sendSignLink = async () => {
    setBusy('link');
    setError('');
    setInfo('');
    try {
      const token = await createSignLink(record.id);
      const url = buildSignUrl(token);
      const outcome = await shareText(`Please review and sign: ${kindLabel} - ${record.title}\n${url}`);
      if (outcome === 'copied') setInfo('Sign link copied — paste it in any chat.');
      if (outcome !== 'aborted') setOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the sign link.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="relative">
      <Button
        variant="secondary"
        size="sm"
        icon={<Share2 size={14} />}
        onClick={() => { setOpen((v) => !v); setInfo(''); }}
        aria-label={`Share ${record.title}`}
      >
        Share
      </Button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} aria-hidden="true" />
          <div className="absolute end-0 mt-2 w-56 z-20 rounded-2xl glass bg-slate-900/95 border border-white/10 shadow-xl p-1.5">
            {error && <p className="px-3 py-1.5 text-xs text-red-400">{error}</p>}
            {info && <p className="px-3 py-1.5 text-xs text-emerald-300">{info}</p>}
            <button
              type="button"
              onClick={sendPdf}
              disabled={busy !== null}
              className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-start text-sm text-slate-100 hover:bg-white/[0.08] transition-colors disabled:opacity-50"
            >
              {busy === 'pdf' ? (
                <span className="w-[15px] h-[15px] border-2 border-emerald-400 border-t-transparent rounded-full animate-spin" />
              ) : (
                <MessageCircle size={15} className="text-emerald-400" />
              )}
              Send PDF
            </button>
            <button
              type="button"
              onClick={() => void sendSignLink()}
              disabled={busy !== null}
              className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-start text-sm text-slate-100 hover:bg-white/[0.08] transition-colors disabled:opacity-50"
            >
              {busy === 'link' ? (
                <span className="w-[15px] h-[15px] border-2 border-amber-400 border-t-transparent rounded-full animate-spin" />
              ) : (
                <Link2 size={15} className="text-amber-300" />
              )}
              Send Sign Link
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function DownloadSignedPdfButton({ record }: { record: VoucherDocumentRecord }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  const download = async () => {
    setBusy(true);
    setError(false);
    try {
      await printRecord(record);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button
      variant="secondary"
      size="sm"
      icon={<FileDown size={14} className="text-emerald-400" />}
      onClick={() => void download()}
      loading={busy}
      aria-label={`Download signed PDF for ${record.title}`}
    >
      {error ? 'Retry' : 'Signed PDF'}
    </Button>
  );
}

function AssignProjectMenu({
  documentId,
  onAssigned,
}: {
  documentId: string;
  onAssigned: (id: string, project: ActiveProject) => void;
}) {
  const [open, setOpen] = useState(false);
  const [projects, setProjects] = useState<ActiveProject[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [assigning, setAssigning] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const updatePos = () => {
    const rect = wrapRef.current?.getBoundingClientRect();
    if (rect) setMenuPos({ top: rect.bottom + 8, left: Math.max(8, rect.right - 256) });
  };

  useEffect(() => {
    if (!open || !menuPos) return;
    window.addEventListener('resize', updatePos);
    window.addEventListener('scroll', updatePos, true);
    return () => {
      window.removeEventListener('resize', updatePos);
      window.removeEventListener('scroll', updatePos, true);
    };
  }, [open, menuPos]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = async () => {
    if (open) {
      setOpen(false);
      return;
    }
    updatePos();
    setOpen(true);
    setLoadError('');
    try {
      setProjects(await listActiveProjects());
    } catch (err) {
      setProjects([]);
      setLoadError(err instanceof Error ? err.message : 'Could not load projects.');
    }
  };

  const assign = async (project: ActiveProject) => {
    setAssigning(true);
    setLoadError('');
    try {
      await assignVoucherDocument(documentId, project.id);
      setOpen(false);
      onAssigned(documentId, project);
    } catch (err) {
      setLoadError(err instanceof Error ? `Could not assign: ${err.message}` : 'Could not assign this document.');
    } finally {
      setAssigning(false);
    }
  };

  return (
    <div className="relative" ref={wrapRef}>
      <Button size="sm" icon={<ChevronDown size={14} />} onClick={toggle} disabled={assigning}>
        Assign to Project
      </Button>
      {open && menuPos && createPortal(
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} aria-hidden="true" />
          <div
            className="fixed z-50 w-64 rounded-2xl glass bg-white/[0.055] border border-white/10 shadow-xl p-1.5"
            style={{ top: menuPos.top, left: menuPos.left }}
          >
            {projects === null ? (
              <p className="px-3 py-2.5 text-sm text-slate-400">Loading projects...</p>
            ) : projects.length === 0 ? (
              <p className="px-3 py-2.5 text-sm text-slate-400">
                {loadError || 'No active projects. Create or reopen a project first.'}
              </p>
            ) : (
              <ul className="max-h-72 overflow-y-auto">
                {projects.map((project) => (
                  <li key={project.id}>
                    <button
                      type="button"
                      onClick={() => assign(project)}
                      disabled={assigning}
                      className="w-full rounded-xl px-3 py-2.5 text-start hover:bg-white/[0.06] transition-colors disabled:opacity-50"
                    >
                      <span className="block text-sm font-medium text-slate-100">{project.name}</span>
                      {project.client_name && <span className="block text-xs text-slate-400">{project.client_name}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {loadError && projects && projects.length > 0 && (
              <p className="px-3 py-2 text-xs text-red-400">{loadError}</p>
            )}
          </div>
        </>,
        document.body,
      )}
    </div>
  );
}