import { useEffect, useState, useCallback } from 'react';
import { Package, Plus, Search, Pencil, Trash2, AlertTriangle, CheckCircle2, Upload, Paperclip, Eye, X, AlertCircle } from 'lucide-react';
import { supabase, type InventoryItem, type ScaffoldSizes, type ScaffoldType } from '@/lib/supabase';
import { formatCurrency } from '@/lib/format';
import Modal from '@/components/ui/Modal';
import ModalPreviewOverlay from '@/components/ui/ModalPreviewOverlay';
import Button from '@/components/ui/Button';
import { Field, Input, Select, Textarea } from '@/components/ui/FormField';
import EmptyState from '@/components/ui/EmptyState';
import FileActionButtons from '@/components/ui/FileActionButtons';
import { uploadToR2, getR2DownloadUrl, deleteFromR2, isPdfPath } from '@/lib/r2';

const categoryLabels: Record<string, string> = {
  scaffolding: 'Scaffolding', cement: 'Cement', steel: 'Steel', bricks: 'Bricks', tools: 'Tools', other: 'Other',
};

const categoryColors: Record<string, string> = {
  scaffolding: 'bg-orange-500/10 text-orange-300', cement: 'bg-gray-50 text-gray-700',
  steel: 'bg-blue-500/10 text-blue-300', bricks: 'bg-red-500/10 text-red-300',
  tools: 'bg-amber-500/10 text-amber-300', other: 'bg-white/[0.03] text-slate-200',
};

type ScaffoldTone = { box: string; title: string; pill: string; line: string; value: string; empty: string };

const scaffoldTypes: { key: ScaffoldType; label: string; tone: ScaffoldTone }[] = [
  {
    key: 'standard',
    label: 'Standard',
    tone: { box: 'bg-sky-500/10 border-sky-400/30', title: 'text-sky-200', pill: 'bg-sky-500/20 text-sky-200', line: 'text-sky-300', value: 'text-sky-200', empty: 'text-sky-300' },
  },
  {
    key: 'ledger',
    label: 'Ledger',
    tone: { box: 'bg-emerald-500/10 border-emerald-400/30', title: 'text-emerald-200', pill: 'bg-emerald-500/20 text-emerald-200', line: 'text-emerald-300', value: 'text-emerald-200', empty: 'text-emerald-300' },
  },
  {
    key: 'base_jack',
    label: 'Base Jack',
    tone: { box: 'bg-rose-500/10 border-rose-500/30', title: 'text-rose-200', pill: 'bg-rose-500/20 text-rose-200', line: 'text-rose-300', value: 'text-rose-200', empty: 'text-rose-300' },
  },
  {
    key: 'connector',
    label: 'Connector',
    tone: { box: 'bg-teal-500/10 border-teal-400/30', title: 'text-teal-200', pill: 'bg-teal-500/20 text-teal-200', line: 'text-teal-300', value: 'text-teal-200', empty: 'text-teal-300' },
  },
  {
    key: 'dosa',
    label: 'Dosa',
    tone: { box: 'bg-orange-500/10 border-orange-400/30', title: 'text-orange-200', pill: 'bg-orange-500/20 text-orange-200', line: 'text-orange-300', value: 'text-orange-200', empty: 'text-orange-300' },
  },
];

type ScaffoldRow = { size: string; pieces: string };
type ScaffoldForm = Record<ScaffoldType, ScaffoldRow[]>;

const newScaffoldForm = (): ScaffoldForm => ({ standard: [], ledger: [], base_jack: [], connector: [], dosa: [] });

const roundQty = (n: number) => Math.round(n * 100) / 100;

const sumPieces = (f: ScaffoldForm) => roundQty(Object.values(f).flat().reduce((sum, r) => sum + (Number(r.pieces) || 0), 0));

const toScaffoldForm = (item: InventoryItem): ScaffoldForm => {
  const sizes = item.scaffold_sizes ?? {};
  const form = newScaffoldForm();
  for (const { key } of scaffoldTypes) {
    form[key] = (sizes[key] ?? []).map((e) => ({ size: e.size ? String(e.size) : '', pieces: String(e.pieces) }));
  }
  const hasSizes = Object.keys(sizes).length > 0;
  if (!hasSizes && item.category === 'scaffolding' && item.total_qty > 0) {
    form.standard = [{ size: '', pieces: String(item.total_qty) }];
  }
  return form;
};

function ScaffoldBreakdown({ sizes, total }: { sizes: ScaffoldSizes; total: number }) {
  return (
    <div className="grid grid-cols-2 gap-2 mb-3">
      {scaffoldTypes.map(({ key, label, tone }) => {
        const entries = sizes[key] ?? [];
        const pieces = entries.reduce((sum, e) => sum + e.pieces, 0);
        return (
          <div key={key} className={`rounded-xl border p-2.5 min-w-0 ${tone.box}`}>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <p className={`text-xs font-semibold truncate ${tone.title}`}>{label}</p>
              <span className={`flex-shrink-0 rounded-full px-1.5 py-0.5 text-[11px] font-semibold ${tone.pill}`}>{pieces} pcs</span>
            </div>
            {entries.length === 0 ? (
              <p className={`text-xs ${tone.empty}`}>None added</p>
            ) : (
              <ul className="max-h-20 overflow-y-auto space-y-1 pr-1">
                {entries.map((e, idx) => (
                  <li key={idx} className={`flex justify-between gap-2 text-xs ${tone.line}`}>
                    <span>{e.size ? `Size ${e.size}` : 'No size'}</span>
                    <span className={`font-semibold ${tone.value}`}>{e.pieces}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
      <div className="rounded-xl bg-slate-900/80 p-2.5 flex flex-col items-center justify-center">
        <p className="text-lg font-bold text-white">{total}</p>
        <p className="text-xs font-medium text-slate-400">Total Items</p>
      </div>
    </div>
  );
}

export default function Inventory({ userRole = 'admin' }: { userRole?: string }) {
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [thumbUrls, setThumbUrls] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<InventoryItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingAtt, setUploadingAtt] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const [form, setForm] = useState({
    name: '', category: 'scaffolding', total_qty: '', dispatched_qty: '', returned_qty: '',
    damaged_qty: '', unit: 'pcs', unit_cost: '', currency: 'AED', notes: '', attachment_path: '',
    scaffold: newScaffoldForm(),
  });

  const scaffoldTotal = sumPieces(form.scaffold);

  const updateScaffoldRow = (type: ScaffoldType, index: number, field: keyof ScaffoldRow, value: string) =>
    setForm((f) => ({ ...f, scaffold: { ...f.scaffold, [type]: f.scaffold[type].map((r, i) => (i === index ? { ...r, [field]: value } : r)) } }));

  const addScaffoldRow = (type: ScaffoldType) =>
    setForm((f) => ({ ...f, scaffold: { ...f.scaffold, [type]: [...f.scaffold[type], { size: '', pieces: '' }] } }));

  const removeScaffoldRow = (type: ScaffoldType, index: number) =>
    setForm((f) => ({ ...f, scaffold: { ...f.scaffold, [type]: f.scaffold[type].filter((_, i) => i !== index) } }));

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase.from('inventory').select('*').order('created_at', { ascending: false });
    setItems(data || []);
    setLoading(false);
    // Fetch thumbnails lazily for non-PDF attachments to render inline image previews.
    const urls: Record<string, string> = {};
    await Promise.all((data || []).filter((i) => i.attachment_path && !isPdfPath(i.attachment_path)).map(async (i) => {
      try { urls[i.attachment_path] = await getR2DownloadUrl(i.attachment_path); } catch { /* ignore */ }
    }));
    setThumbUrls(urls);
  }, []);

  useEffect(() => { load(); }, [load]);

  const openAdd = () => {
    setEditing(null);
    setForm({ name: '', category: 'scaffolding', total_qty: '', dispatched_qty: '', returned_qty: '', damaged_qty: '', unit: 'pcs', unit_cost: '', currency: 'AED', notes: '', attachment_path: '', scaffold: newScaffoldForm() });
    setModalOpen(true);
  };

  const openEdit = (i: InventoryItem) => {
    setEditing(i);
    setForm({
      name: i.name, category: i.category, total_qty: String(i.total_qty), dispatched_qty: String(i.dispatched_qty),
      returned_qty: String(i.returned_qty), damaged_qty: String(i.damaged_qty), unit: i.unit,
      unit_cost: String(i.unit_cost), currency: i.currency, notes: i.notes, attachment_path: i.attachment_path || '',
      scaffold: toScaffoldForm(i),
    });
    setModalOpen(true);
  };

  const uploadAttachment = async (file: File) => {
    if (!editing) return;
    setUploadingAtt(true);
    setError('');
    try {
      if (form.attachment_path) {
        await deleteFromR2(form.attachment_path).catch(() => {});
      }
      const filePath = await uploadToR2('inventory', editing.id, file);
      await supabase.from('inventory').update({ attachment_path: filePath }).eq('id', editing.id);
      setForm({ ...form, attachment_path: filePath });
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploadingAtt(false);
    }
  };

  const removeAttachment = async () => {
    if (!editing || !form.attachment_path) return;
    setUploadingAtt(true);
    setError('');
    try {
      await deleteFromR2(form.attachment_path);
      await supabase.from('inventory').update({ attachment_path: '' }).eq('id', editing.id);
      setForm({ ...form, attachment_path: '' });
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Removal failed.');
    } finally {
      setUploadingAtt(false);
    }
  };

  const isScaffoldCategory = form.category === 'scaffolding';

  const save = async () => {
    if (!form.name.trim()) return;
    setSaving(true);
    const isScaffold = form.category === 'scaffolding';
    const payload = {
      name: form.name.trim(), category: form.category,
      total_qty: isScaffold ? scaffoldTotal : Number(form.total_qty) || 0,
      dispatched_qty: Number(form.dispatched_qty) || 0,
      returned_qty: Number(form.returned_qty) || 0, damaged_qty: Number(form.damaged_qty) || 0,
      unit: form.unit,
      // Scaffolding is reusable equipment tracked as pieces only — never priced,
      // so it can never leak into any expense report.
      unit_cost: isScaffold ? 0 : Number(form.unit_cost) || 0,
      currency: form.currency, notes: form.notes,
      attachment_path: form.attachment_path,
      scaffold_sizes: Object.fromEntries(
        scaffoldTypes.map(({ key }) => [
          key,
          form.scaffold[key]
            .filter((r) => r.size || r.pieces)
            .map((r) => ({ size: Number(r.size) || 0, pieces: Number(r.pieces) || 0 })),
        ]),
      ),
    };
    if (editing) {
      await supabase.from('inventory').update(payload).eq('id', editing.id);
    } else {
      const { data } = await supabase.from('inventory').insert(payload).select();
      if (data && data[0]) setEditing(data[0] as InventoryItem);
    }
    setSaving(false);
    setModalOpen(false);
    load();
  };

  const remove = async (id: string, attachmentPath?: string) => {
    if (!confirm('Delete this inventory item?')) return;
    if (attachmentPath) await deleteFromR2(attachmentPath).catch(() => {});
    await supabase.from('inventory').delete().eq('id', id);
    load();
  };

  const showAttachment = async (path: string) => {
    try {
      const url = await getR2DownloadUrl(path);
      if (isPdfPath(path)) {
        window.open(url, '_blank');
      } else {
        setPreviewUrl(url);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load attachment.');
    }
  };

  const filtered = items.filter((i) => {
    const matchSearch = !search || i.name.toLowerCase().includes(search.toLowerCase());
    const matchCat = !catFilter || i.category === catFilter;
    return matchSearch && matchCat;
  });

  const available = (i: InventoryItem) => Number(i.total_qty) - Number(i.dispatched_qty) + Number(i.returned_qty);
  const status = (i: InventoryItem): { label: string; color: string; icon: typeof CheckCircle2 } => {
    const avail = available(i);
    const damaged = Number(i.damaged_qty);
    if (damaged > 0) return { label: `${damaged} damaged`, color: 'bg-red-500/10 text-red-400', icon: AlertTriangle };
    if (avail <= 0) return { label: 'Out of stock', color: 'bg-red-500/10 text-red-400', icon: AlertTriangle };
    if (avail <= 5) return { label: 'Low stock', color: 'bg-amber-500/10 text-amber-300', icon: AlertTriangle };
    return { label: 'In stock', color: 'bg-emerald-500/10 text-emerald-300', icon: CheckCircle2 };
  };

  return (
    <div className="space-y-6 pb-16 md:pb-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-100">Inventory</h1>
          <p className="text-slate-400 text-sm mt-1">Stock & material tracking for scaffolding and construction materials</p>
        </div>
        <div className="hidden sm:flex items-center gap-2">
          {userRole === 'admin' && <Button icon={<Plus size={16} />} onClick={openAdd}>Add Item</Button>}
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input placeholder="Search items..." value={search} onChange={(e) => setSearch(e.target.value)} className="h-11 md:h-auto pl-9 rounded-full" />
        </div>
        <Select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="hidden sm:block sm:w-48">
          <option value="">All Categories</option>
          {Object.entries(categoryLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
      </div>

      {/* Mobile category pills (Stitch design) */}
      <div className="sm:hidden flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
        <button
          onClick={() => setCatFilter('')}
          className={`flex-shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border transition-all duration-200 ${
            catFilter === ''
              ? 'bg-amber-500 text-white border-amber-400 shadow-md shadow-amber-500/30'
              : 'bg-white/[0.04] text-slate-400 border-white/10 active:bg-white/10'
          }`}
        >
          All
        </button>
        {Object.entries(categoryLabels).map(([k, v]) => (
          <button
            key={k}
            onClick={() => setCatFilter(k)}
            className={`flex-shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border transition-all duration-200 ${
              catFilter === k
                ? 'bg-amber-500 text-white border-amber-400 shadow-md shadow-amber-500/30'
                : 'bg-white/[0.04] text-slate-400 border-white/10 active:bg-white/10'
            }`}
          >
            {v}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex justify-center py-20"><div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" /></div>
      ) : filtered.length === 0 ? (
        <EmptyState icon={Package} title="No inventory items" message="Add scaffolding, cement, steel, bricks, tools, and other materials to track stock." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 md:gap-4">
          {filtered.map((item) => {
            const st = status(item);
            const avail = available(item);
            const attUrl = item.attachment_path ? thumbUrls[item.attachment_path] : null;
            const isImage = item.attachment_path && !item.attachment_path.toLowerCase().endsWith('.pdf');
            return (
              <div key={item.id} className="glass bg-white/[0.055] rounded-2xl shadow-sm border border-white/10 p-4 md:p-5 hover:shadow-md transition-shadow">
                <div className="flex items-start justify-between mb-4">
                  <div className="flex items-center gap-3 min-w-0">
                    {attUrl && isImage ? (
                      <button onClick={() => showAttachment(item.attachment_path)} className="w-11 h-11 rounded-xl overflow-hidden flex-shrink-0 border border-white/10 hover:opacity-80 transition-opacity">
                        <img src={attUrl} alt={item.name} className="w-full h-full object-cover" />
                      </button>
                    ) : attUrl ? (
                      <button onClick={() => showAttachment(item.attachment_path)} className="w-11 h-11 rounded-xl bg-blue-500/10 flex items-center justify-center flex-shrink-0 hover:bg-blue-500/25 transition-colors">
                        <Paperclip size={20} className="text-blue-300" />
                      </button>
                    ) : (
                      <div className="w-11 h-11 rounded-xl bg-white/[0.06] flex items-center justify-center flex-shrink-0">
                        <Package size={20} className="text-slate-400" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <h3 className="font-bold text-slate-100 truncate">{item.name}</h3>
                      <span className={`inline-block px-2 py-0.5 text-xs font-medium rounded-full ${categoryColors[item.category]}`}>
                        {categoryLabels[item.category]}
                      </span>
                    </div>
                  </div>
                  <div className={`flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-full flex-shrink-0 ${st.color}`}>
                    <st.icon size={12} />
                    {st.label}
                  </div>
                </div>
                {item.category === 'scaffolding' ? (
                  <ScaffoldBreakdown sizes={item.scaffold_sizes ?? {}} total={item.total_qty} />
                ) : (
                  <div className="grid grid-cols-3 gap-2 mb-3">
                    <div className="text-center p-2 rounded-xl bg-white/[0.03]">
                      <p className="text-lg font-bold text-slate-100">{item.total_qty}</p>
                      <p className="text-xs text-slate-400">Total</p>
                    </div>
                    <div className="text-center p-2 rounded-xl bg-blue-500/10">
                      <p className="text-lg font-bold text-blue-300">{item.dispatched_qty}</p>
                      <p className="text-xs text-blue-400">Dispatched</p>
                    </div>
                    <div className="text-center p-2 rounded-xl bg-emerald-500/10">
                      <p className="text-lg font-bold text-emerald-300">{item.returned_qty}</p>
                      <p className="text-xs text-emerald-400">Returned</p>
                    </div>
                  </div>
                )}
                <div className="flex items-center justify-between text-sm pt-3 border-t border-white/10">
                  <div className="flex items-center gap-2 text-slate-400">
                    <span>Available: <strong className="text-slate-100">{avail} {item.unit}</strong></span>
                    {item.damaged_qty > 0 && <span className="text-red-400 font-medium">· {item.damaged_qty} damaged</span>}
                  </div>
                  {item.category !== 'scaffolding' && item.unit_cost > 0 && <span className="text-xs text-slate-400">{formatCurrency(item.unit_cost, item.currency)}/{item.unit}</span>}
                </div>
                <div className="flex items-center gap-2 mt-4 pt-3 border-t border-white/10">
                  {attUrl && (
                    <button onClick={() => showAttachment(item.attachment_path)} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl text-blue-300 hover:bg-blue-500/15 transition-colors">
                      <Eye size={14} /> View
                    </button>
                  )}
                  {attUrl && <FileActionButtons path={item.attachment_path} title={item.name} onError={setError} />}
                  {userRole === 'admin' && (
                    <>
                      <Button size="sm" variant="ghost" icon={<Pencil size={14} />} onClick={() => openEdit(item)}>Edit</Button>
                      <button onClick={() => remove(item.id, item.attachment_path || undefined)} className="ml-auto p-2 rounded-lg text-red-400 hover:bg-red-500/15 transition-colors">
                        <Trash2 size={15} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Item' : 'Add Item'}
        footer={
          <>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
              <Button onClick={save} loading={saving}>{editing ? 'Update' : 'Add Item'}</Button>
            </div>
          </>
        }
      >
        <div className="space-y-4">
          {error && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-red-500/10 text-red-400 text-sm">
              <AlertCircle size={16} />
              {error}
            </div>
          )}
          <Field label="Item Name"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Steel Pipe 2inch" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Category">
              <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                {Object.entries(categoryLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
            <Field label="Unit"><Input value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} placeholder="pcs, kg, bag..." /></Field>
          </div>
          {!isScaffoldCategory && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Unit Cost"><Input type="number" value={form.unit_cost} onChange={(e) => setForm({ ...form, unit_cost: e.target.value })} placeholder="0" /></Field>
              <Field label="Currency">
                <Select value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
                  <option value="AED">AED</option>
                </Select>
              </Field>
            </div>
          )}

          {form.category === 'scaffolding' ? (
            <>
              <div className="space-y-3">
                {scaffoldTypes.map(({ key, label }) => (
                  <div key={key} className="rounded-xl border border-white/10 p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-semibold text-slate-200">{label}</p>
                      <button type="button" onClick={() => addScaffoldRow(key)} className="inline-flex items-center gap-1 text-xs font-medium text-amber-300 hover:text-amber-200 transition-colors">
                        <Plus size={14} /> Add size
                      </button>
                    </div>
                    {form.scaffold[key].length === 0 ? (
                      <p className="text-xs text-slate-400">No sizes added</p>
                    ) : (
                      <div className="space-y-2">
                        <div className="grid grid-cols-[1fr_1fr_auto] gap-2 px-1 text-xs font-medium text-slate-400">
                          <span>Size</span>
                          <span>Pieces</span>
                          <span className="w-8" />
                        </div>
                        {form.scaffold[key].map((row, idx) => (
                          <div key={idx} className="grid grid-cols-[1fr_1fr_auto] gap-2 items-center">
                            <Input type="number" step="any" min="0" placeholder="e.g. 1.2" value={row.size} onChange={(e) => updateScaffoldRow(key, idx, 'size', e.target.value)} />
                            <Input type="number" step="any" min="0" placeholder="0" value={row.pieces} onChange={(e) => updateScaffoldRow(key, idx, 'pieces', e.target.value)} />
                            <button type="button" onClick={() => removeScaffoldRow(key, idx)} aria-label="Remove size" className="p-2 rounded-lg text-red-400 hover:bg-red-500/15 transition-colors">
                              <X size={14} />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
              <Field label="Damaged / Missing"><Input type="number" value={form.damaged_qty} onChange={(e) => setForm({ ...form, damaged_qty: e.target.value })} placeholder="0" /></Field>
              <Field label="Total Item">
                <Input type="number" value={String(scaffoldTotal)} readOnly className="bg-white/[0.03] font-semibold text-slate-100" />
              </Field>
            </>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Total Quantity"><Input type="number" value={form.total_qty} onChange={(e) => setForm({ ...form, total_qty: e.target.value })} placeholder="0" /></Field>
                <Field label="Dispatched"><Input type="number" value={form.dispatched_qty} onChange={(e) => setForm({ ...form, dispatched_qty: e.target.value })} placeholder="0" /></Field>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Returned"><Input type="number" value={form.returned_qty} onChange={(e) => setForm({ ...form, returned_qty: e.target.value })} placeholder="0" /></Field>
                <Field label="Damaged / Missing"><Input type="number" value={form.damaged_qty} onChange={(e) => setForm({ ...form, damaged_qty: e.target.value })} placeholder="0" /></Field>
              </div>
            </>
          )}
          <Field label="Notes"><Textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Notes..." /></Field>

          {/* Attachment Section */}
          {editing && (
            <div className="pt-3 border-t border-white/10">
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-2">Image / Document Attachment</p>
              {form.attachment_path ? (
                <div className="space-y-2">
                  {form.attachment_path.toLowerCase().endsWith('.pdf') ? (
                    <div className="flex items-center justify-between p-3 rounded-xl bg-white/[0.03]">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-lg bg-blue-500/20 flex items-center justify-center flex-shrink-0">
                          <Paperclip size={16} className="text-blue-300" />
                        </div>
                        <span className="text-sm font-medium text-slate-200 truncate">PDF document attached</span>
                      </div>
                      <div className="flex items-center gap-1 flex-shrink-0">
                        <button onClick={() => showAttachment(form.attachment_path)} className="p-2 rounded-lg text-blue-300 hover:bg-blue-500/15 transition-colors">
                          <Eye size={15} />
                        </button>
                        <button onClick={removeAttachment} className="p-2 rounded-lg text-red-400 hover:bg-red-500/15 transition-colors">
                          <X size={15} />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="relative group rounded-xl overflow-hidden">
                      <img src={thumbUrls[form.attachment_path] || ''} alt="Attachment" className="w-full h-40 object-cover" />
                      <div className="absolute top-2 right-2 flex gap-1">
                        <button onClick={() => showAttachment(form.attachment_path)} className="p-1.5 rounded-lg bg-black/60 backdrop-blur-sm text-blue-200 hover:bg-black/80 transition-colors">
                          <Eye size={15} />
                        </button>
                        <button onClick={removeAttachment} className="p-1.5 rounded-lg bg-black/60 backdrop-blur-sm text-red-300 hover:bg-black/80 transition-colors">
                          <X size={15} />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <label className="flex flex-col items-center justify-center gap-2 p-4 rounded-xl border-2 border-dashed border-white/10 hover:border-amber-400 hover:bg-amber-400/15 cursor-pointer transition-all">
                  <Upload size={20} className="text-slate-400" />
                  <span className="text-sm text-slate-400">{uploadingAtt ? 'Uploading...' : 'Upload image or document (PNG, JPG, PDF)'}</span>
                  <input type="file" className="hidden" accept="image/*,.pdf" onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadAttachment(f); e.target.value = ''; }} />
                </label>
              )}
            </div>
          )}
        </div>
      </Modal>

      <ModalPreviewOverlay url={previewUrl} onClose={() => setPreviewUrl(null)} />

      {/* Mobile FAB (Stitch design) */}
      {userRole === 'admin' && (
        <button
          onClick={openAdd}
          aria-label="Add Item"
          className="sm:hidden fixed bottom-24 end-4 z-40 w-14 h-14 rounded-full bg-gradient-to-b from-amber-400 to-amber-600 text-white shadow-xl shadow-amber-500/40 flex items-center justify-center active:scale-95 transition-transform"
        >
          <Plus size={24} />
        </button>
      )}
    </div>
  );
}
