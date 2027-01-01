import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, FileSignature, Pencil, Plus, Star, Trash2 } from 'lucide-react';
import Button from '@/components/ui/Button';
import DocumentHeaderEditor from '@/components/settings/DocumentHeaderEditor';
import {
  deleteDocumentHeader,
  headerPreviewUrl,
  listDocumentHeaders,
  setDefaultDocumentHeader,
  type DocumentHeader,
} from '@/lib/documentHeaders';

export default function DocumentHeadersCard() {
  const [headers, setHeaders] = useState<DocumentHeader[]>([]);
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState<DocumentHeader | null>(null);
  const [creating, setCreating] = useState(false);
  const [pending, setPending] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const rows = await listDocumentHeaders(true);
      setHeaders(rows);
      const entries = await Promise.all(
        rows.map(async (row) => [row.id, await headerPreviewUrl(row).catch(() => '')] as const),
      );
      setPreviews(Object.fromEntries(entries.filter(([, url]) => url)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the document headers.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const makeDefault = async (header: DocumentHeader) => {
    setPending(header.id);
    setError('');
    setNotice('');
    try {
      await setDefaultDocumentHeader(header.id);
      await load();
      setNotice(`"${header.name}" is now the default header for every document.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change the default header.');
    } finally {
      setPending(null);
    }
  };

  const remove = async (header: DocumentHeader) => {
    if (!confirm(`Delete the header "${header.name}"? Documents using it will fall back to the default header.`)) return;
    setPending(header.id);
    setError('');
    setNotice('');
    try {
      await deleteDocumentHeader(header.id);
      await load();
      setNotice(`"${header.name}" was deleted.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete this header.');
    } finally {
      setPending(null);
    }
  };

  const onSaved = async (saved: DocumentHeader, message: string) => {
    setEditing(null);
    setCreating(false);
    await load();
    setNotice(`${message} "${saved.name}"`);
  };

  return (
    <div className="glass bg-white/[0.055] rounded-2xl shadow-sm border border-white/10 overflow-hidden">
      <div className="px-4 md:px-6 py-5 border-b border-white/10 flex items-center gap-2">
        <div className="w-9 h-9 rounded-xl bg-amber-500/20 flex items-center justify-center">
          <FileSignature size={18} className="text-amber-300" />
        </div>
        <div className="flex-1 min-w-0">
          <h2 className="text-lg font-bold text-slate-100">Document Headers</h2>
          <p className="text-xs text-slate-400">
            Letterheads used by every Quotation, Invoice, Agreement and Voucher
          </p>
        </div>
        <Button variant="secondary" size="sm" icon={<Plus size={14} />} onClick={() => setCreating(true)}>
          New header
        </Button>
      </div>

      {error && (
        <div className="flex items-center gap-2 px-4 md:px-6 py-3 text-sm text-red-400 bg-red-500/10 border-b border-red-500/20">
          <AlertCircle size={16} />{error}
        </div>
      )}
      {notice && !error && (
        <div className="flex items-center gap-2 px-4 md:px-6 py-3 text-sm text-emerald-300 bg-emerald-500/10 border-b border-emerald-500/20">
          <CheckCircle2 size={16} />{notice}
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-12">
          <div className="w-7 h-7 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
        </div>
      ) : (
        <div className="divide-y divide-white/10">
          {headers.map((header) => (
            <div key={header.id} className="flex flex-col gap-3 px-4 md:px-6 py-4 sm:flex-row sm:items-center">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <div className="h-14 w-10 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-white/[0.03]">
                  {previews[header.id] ? (
                    <img src={previews[header.id]} alt="" className="h-full w-full object-cover" />
                  ) : null}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-sm font-semibold text-slate-100">{header.name}</p>
                    {header.is_default && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
                        <Star size={11} /> Default
                      </span>
                    )}
                    <span className="rounded-full bg-white/[0.07] px-2 py-0.5 text-[11px] font-medium text-slate-300">
                      {header.mode === 'image' ? 'Banner image' : 'Editable fields'}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-slate-400">
                    {header.mode === 'image'
                      ? header.image_path
                        ? 'Custom A4 banner uploaded'
                        : 'Built-in Aura Stone letterhead'
                      : [header.company_name, header.phone, header.email].filter(Boolean).join(' · ')}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {!header.is_default && (
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={<Star size={13} />}
                    loading={pending === header.id}
                    onClick={() => makeDefault(header)}
                  >
                    Make default
                  </Button>
                )}
                <Button variant="ghost" size="sm" icon={<Pencil size={13} />} onClick={() => setEditing(header)}>
                  Edit
                </Button>
                {!header.is_default && headers.length > 1 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<Trash2 size={13} />}
                    className="text-red-400"
                    onClick={() => remove(header)}
                  >
                    Delete
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {(creating || editing) && (
        <DocumentHeaderEditor
          header={editing}
          onClose={() => {
            setEditing(null);
            setCreating(false);
          }}
          onSaved={onSaved}
        />
      )}
    </div>
  );
}
