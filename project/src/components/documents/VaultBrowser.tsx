import { useCallback, useEffect, useState } from 'react';
import { FileText, FolderPlus, Image as ImageIcon, KeyRound, Lock, Plus, Trash2, Eye } from 'lucide-react';
import { loadVault, addVaultCategory, deleteVaultCategory, deleteVaultDocument, type VaultId, type VaultSnapshot } from '@/lib/vault';
import { openStoredFile } from '@/lib/attachments';
import FileActionButtons from '@/components/ui/FileActionButtons';
import { deleteFromR2 } from '@/lib/r2';
import { formatDate } from '@/lib/format';
import type { VaultCategory, VaultDocument } from '@/lib/supabase';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/FormField';
import EmptyState from '@/components/ui/EmptyState';
import AddVaultDocumentModal from '@/components/documents/AddVaultDocumentModal';
import ChangeVaultPasswordModal from '@/components/documents/ChangeVaultPasswordModal';

const ALL = 'all';

function formatSize(bytes: number): string {
  if (!bytes) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

type Props = {
  vault: VaultId;
  label: string;
  password: string;
  onLock: () => void;
  onPasswordChanged: (next: string) => void;
};

export default function VaultBrowser({ vault, label, password, onLock, onPasswordChanged }: Props) {
  const [data, setData] = useState<VaultSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [active, setActive] = useState<string>(ALL);
  const [showAddDoc, setShowAddDoc] = useState(false);
  const [showChangePw, setShowChangePw] = useState(false);
  const [showAddCat, setShowAddCat] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [catError, setCatError] = useState('');
  const [savingCat, setSavingCat] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      setData(await loadVault(vault, password));
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not load documents. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [vault, password]);

  useEffect(() => { load(); }, [load]);

  const categories: VaultCategory[] = data?.categories ?? [];
  const documents: VaultDocument[] = data?.documents ?? [];
  const visibleDocs = active === ALL ? documents : documents.filter((d) => d.category_id === active);
  const categoryName = (id: string) => categories.find((c) => c.id === id)?.name ?? 'Uncategorised';

  const createCategory = async () => {
    const name = newCatName.trim();
    if (!name) { setCatError('Enter a category name.'); return; }
    setSavingCat(true);
    setCatError('');
    try {
      await addVaultCategory(vault, password, name);
      setShowAddCat(false);
      setNewCatName('');
      load();
    } catch (err) {
      setCatError(err instanceof Error ? err.message : 'Could not create the category.');
    } finally {
      setSavingCat(false);
    }
  };

  const removeCategory = async (cat: VaultCategory) => {
    const count = documents.filter((d) => d.category_id === cat.id).length;
    const warning = count ? ` and its ${count} document${count === 1 ? '' : 's'}` : '';
    if (!confirm(`Delete "${cat.name}"${warning}? The files will be permanently removed.`)) return;
    setActionError('');
    try {
      const paths = await deleteVaultCategory(vault, password, cat.id);
      await Promise.all(paths.map((p) => deleteFromR2(p).catch(() => {})));
      if (active === cat.id) setActive(ALL);
      load();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not delete the category.');
    }
  };

  const removeDocument = async (doc: VaultDocument) => {
    if (!confirm(`Delete "${doc.title}"? This cannot be undone.`)) return;
    setActionError('');
    try {
      const path = await deleteVaultDocument(vault, password, doc.id);
      if (path) await deleteFromR2(path).catch(() => {});
      load();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not delete the document.');
    }
  };

  const view = (path: string) => {
    setActionError('');
    openStoredFile(path).catch(() => setActionError('Could not open that file. Please try again.'));
  };

  const activeCategory = categories.find((c) => c.id === active);

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-100">{label}</h2>
          <p className="text-sm text-slate-400 mt-1">{documents.length} document{documents.length === 1 ? '' : 's'} in {categories.length} categor{categories.length === 1 ? 'y' : 'ies'}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" icon={<KeyRound size={14} />} onClick={() => setShowChangePw(true)}>Change Password</Button>
          <Button variant="secondary" size="sm" icon={<Lock size={14} />} onClick={onLock}>Lock</Button>
          <Button variant="secondary" size="sm" icon={<FolderPlus size={14} />} onClick={() => setShowAddCat(true)}>New Category</Button>
          <Button size="sm" icon={<Plus size={14} />} onClick={() => setShowAddDoc(true)} disabled={categories.length === 0}>Add Document</Button>
        </div>
      </div>

      {loadError && <p className="text-sm text-red-400">{loadError}</p>}
      {actionError && <p className="text-sm text-red-400">{actionError}</p>}

      {loading && !data ? (
        <div className="flex justify-center py-20"><div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" /></div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <CategoryChip label="All" count={documents.length} active={active === ALL} onClick={() => setActive(ALL)} />
            {categories.map((cat) => (
              <CategoryChip
                key={cat.id}
                label={cat.name}
                count={documents.filter((d) => d.category_id === cat.id).length}
                active={active === cat.id}
                onClick={() => setActive(cat.id)}
              />
            ))}
            {activeCategory && (
              <button onClick={() => removeCategory(activeCategory)} className="ml-1 inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-400 rounded-lg hover:bg-red-500/15 transition-colors">
                <Trash2 size={13} /> Delete category
              </button>
            )}
          </div>

          {categories.length === 0 ? (
            <EmptyState icon={FolderPlus} title="Create your first category" message="Group documents into categories such as Licences, Certificates or Contracts." />
          ) : visibleDocs.length === 0 ? (
            <EmptyState icon={FileText} title="No documents here" message="Add a PDF or image to this category." />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {visibleDocs.map((doc) => {
                const isImage = doc.mime_type.startsWith('image/');
                const Icon = isImage ? ImageIcon : FileText;
                return (
                  <div key={doc.id} className="glass bg-white/[0.055] rounded-xl border border-white/10 shadow-sm p-4 flex items-start gap-3">
                    <div className="w-10 h-10 rounded-lg bg-white/[0.06] flex items-center justify-center flex-shrink-0">
                      <Icon size={18} className="text-slate-400" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-slate-100 truncate">{doc.title}</p>
                      <p className="text-xs text-slate-400 mt-0.5">
                        {active === ALL && `${categoryName(doc.category_id)} · `}
                        {formatSize(doc.file_size)}{formatSize(doc.file_size) && ' · '}{formatDate(doc.created_at.slice(0, 10))}
                      </p>
                      <div className="flex gap-1 mt-2">
                        <button onClick={() => view(doc.file_path)} className="p-1.5 rounded-lg text-blue-300 hover:bg-blue-500/15 transition-colors" title="View">
                          <Eye size={15} />
                        </button>
                        <FileActionButtons path={doc.file_path} title={doc.title} onError={setActionError} />
                        <button onClick={() => removeDocument(doc)} className="p-1.5 rounded-lg text-red-400 hover:bg-red-500/15 transition-colors" title="Delete">
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {showAddDoc && (
        <AddVaultDocumentModal
          vault={vault}
          password={password}
          categories={categories}
          defaultCategoryId={active === ALL ? categories[0]?.id ?? '' : active}
          onClose={() => setShowAddDoc(false)}
          onSaved={() => { setShowAddDoc(false); load(); }}
        />
      )}

      {showChangePw && (
        <ChangeVaultPasswordModal
          vault={vault}
          onClose={() => setShowChangePw(false)}
          onChanged={(next) => { setShowChangePw(false); onPasswordChanged(next); }}
        />
      )}

      {showAddCat && (
        <Modal open onClose={() => setShowAddCat(false)} title="New Category"
          footer={
            <>
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={() => setShowAddCat(false)}>Cancel</Button>
                <Button onClick={createCategory} loading={savingCat}>Create Category</Button>
              </div>
            </>
          }
        >
          <div className="space-y-4">
            <Field label="Category Name">
              <Input value={newCatName} onChange={(e) => setNewCatName(e.target.value)} placeholder="e.g. Trade Licences" onKeyDown={(e) => { if (e.key === 'Enter') createCategory(); }} />
            </Field>
            {catError && <p className="text-sm text-red-400">{catError}</p>}
          </div>
        </Modal>
      )}
    </div>
  );
}

function CategoryChip({ label, count, active, onClick }: { label: string; count: number; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors ${active ? 'bg-slate-800 text-white border-white/10' : 'bg-white/[0.055] text-slate-400 border-white/10 hover:border-white/25'}`}
    >
      {label} <span className={active ? 'text-slate-400' : 'text-slate-400'}>{count}</span>
    </button>
  );
}
