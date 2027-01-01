import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Check, Image as ImageIcon, Trash2, Upload } from 'lucide-react';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import { Field, Input, Select, Textarea } from '@/components/ui/FormField';
import { deleteFromR2, uploadToR2 } from '@/lib/r2';
import {
  createDocumentHeader,
  headerDataUrl,
  HEADER_ACCENTS,
  HEADER_IMAGE_MAX_BYTES,
  updateDocumentHeader,
  type DocumentHeader,
  type DocumentHeaderInput,
  type HeaderMode,
} from '@/lib/documentHeaders';

type Props = {
  header: DocumentHeader | null;
  onClose: () => void;
  onSaved: (header: DocumentHeader, message: string) => void;
};

const EMPTY: DocumentHeaderInput = {
  id: '',
  name: '',
  is_default: false,
  mode: 'fields',
  image_path: null,
  logo_path: null,
  company_name: 'Aura Stone Technical Services LLC',
  subtitle: 'Technical Services · Interior Fit-Out · Stone Works',
  phone: '',
  email: '',
  address: '',
  accent: '#b45309',
};

export default function DocumentHeaderEditor({ header, onClose, onSaved }: Props) {
  const [draft, setDraft] = useState<DocumentHeaderInput>(() =>
    header ? { ...header } : { ...EMPTY, name: `Header ${new Date().toLocaleDateString()}` },
  );
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState<'banner' | 'logo' | 'save' | null>(null);
  const [error, setError] = useState('');

  const patch = (next: Partial<DocumentHeaderInput>) => {
    setDraft((current) => ({ ...current, ...next }));
    setError('');
  };

  const previewHeader = useMemo<DocumentHeader>(
    () => ({ ...draft, created_at: '', updated_at: '' }),
    [draft],
  );

  useEffect(() => {
    let active = true;
    headerDataUrl(previewHeader)
      .then((url) => {
        if (active) setPreview(url);
      })
      .catch(() => {
        if (active) setPreview(null);
      });
    return () => {
      active = false;
    };
  }, [previewHeader]);

  const uploadImage = async (file: File, target: 'banner' | 'logo') => {
    if (!file.type.startsWith('image/')) {
      setError('Please choose an image file.');
      return;
    }
    if (file.size > HEADER_IMAGE_MAX_BYTES) {
      setError('That image is larger than 6 MB. Please upload a smaller file.');
      return;
    }
    setBusy(target);
    setError('');
    try {
      const previous = target === 'banner' ? draft.image_path : draft.logo_path;
      const key = await uploadToR2('branding', `header-${target}`, file);
      if (previous) await deleteFromR2(previous).catch(() => {});
      patch(target === 'banner' ? { image_path: key } : { logo_path: key });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setBusy(null);
    }
  };

  const removeImage = async (target: 'banner' | 'logo') => {
    const path = target === 'banner' ? draft.image_path : draft.logo_path;
    if (!path) return;
    await deleteFromR2(path).catch(() => {});
    patch(target === 'banner' ? { image_path: null } : { logo_path: null });
  };

  const save = async () => {
    if (!draft.name.trim()) {
      setError('Give this header a name so it can be recognised in the list.');
      return;
    }
    if (draft.mode === 'fields' && !draft.company_name.trim()) {
      setError('Enter a company name for the editable-fields header.');
      return;
    }
    setBusy('save');
    setError('');
    try {
      const payload: DocumentHeaderInput = { ...draft, name: draft.name.trim() };
      const saved = header
        ? await updateDocumentHeader(header.id, payload)
        : await createDocumentHeader(payload);
      onSaved(saved, header ? 'Header updated.' : 'Header created.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save this header.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={header ? 'Edit document header' : 'New document header'}
      size="xl"
      footer={
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-end">
          {error && (
            <p className="flex items-center gap-2 text-sm text-red-400 sm:mr-auto">
              <AlertCircle size={15} /> {error}
            </p>
          )}
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} loading={busy === 'save'} icon={<Check size={16} />}>
            {header ? 'Save header' : 'Create header'}
          </Button>
        </div>
      }
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="space-y-5">
          <Field label="Header name">
            <Input
              value={draft.name}
              onChange={(e) => patch({ name: e.target.value })}
              placeholder="e.g. Aura Stone main letterhead"
            />
          </Field>

          <div className="space-y-2">
            <span className="text-sm font-medium text-slate-300">Header style</span>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {(
                [
                  { value: 'fields', title: 'Editable fields', hint: 'Logo, name, contact and accent' },
                  { value: 'image', title: 'Banner image', hint: 'Upload a full A4 letterhead' },
                ] as { value: HeaderMode; title: string; hint: string }[]
              ).map((option) => {
                const active = draft.mode === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => patch({ mode: option.value })}
                    className={`rounded-2xl border-2 p-3 text-left transition-all duration-200 ${
                      active
                        ? 'border-amber-300/70 bg-amber-400/15'
                        : 'border-white/10 hover:border-white/25 hover:bg-white/[0.05]'
                    }`}
                  >
                    <span className="block text-sm font-semibold text-slate-100">{option.title}</span>
                    <span className="mt-0.5 block text-xs text-slate-400">{option.hint}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {draft.mode === 'image' ? (
            <div className="space-y-3">
              <span className="text-sm font-medium text-slate-300">Letterhead banner</span>
              <div className="flex items-center gap-4">
                <div className="h-24 w-[68px] shrink-0 overflow-hidden rounded-xl border border-white/10 bg-white/[0.03]">
                  {draft.image_path && preview ? (
                    <img src={preview} alt="Letterhead banner" className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center">
                      <ImageIcon size={18} className="text-slate-500" />
                    </div>
                  )}
                </div>
                <div className="flex min-w-0 flex-col gap-2">
                  <label className="inline-flex w-fit cursor-pointer items-center gap-2 rounded-xl bg-amber-500 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-amber-600">
                    <Upload size={14} />
                    {busy === 'banner' ? 'Uploading...' : 'Upload banner'}
                    <input
                      type="file"
                      className="hidden"
                      accept="image/jpeg,image/png"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) uploadImage(file, 'banner');
                        e.target.value = '';
                      }}
                    />
                  </label>
                  {draft.image_path ? (
                    <button
                      type="button"
                      onClick={() => removeImage('banner')}
                      className="inline-flex w-fit items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium text-red-400 transition-colors hover:bg-red-500/15"
                    >
                      <Trash2 size={13} /> Remove banner
                    </button>
                  ) : null}
                </div>
              </div>
              <p className="text-xs text-slate-400">
                Use a full A4 portrait image (210 x 297 mm). Leave this empty to keep using the built-in Aura Stone
                letterhead.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center gap-4">
                <div className="h-16 w-16 shrink-0 overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]">
                  {preview ? (
                    <img src={preview} alt="" className="h-full w-full object-cover" />
                  ) : null}
                </div>
                <div className="flex flex-col gap-2">
                  <label className="inline-flex w-fit cursor-pointer items-center gap-2 rounded-xl bg-amber-500 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-amber-600">
                    <Upload size={14} />
                    {busy === 'logo' ? 'Uploading...' : 'Upload logo'}
                    <input
                      type="file"
                      className="hidden"
                      accept="image/*"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) uploadImage(file, 'logo');
                        e.target.value = '';
                      }}
                    />
                  </label>
                  {draft.logo_path ? (
                    <button
                      type="button"
                      onClick={() => removeImage('logo')}
                      className="inline-flex w-fit items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium text-red-400 transition-colors hover:bg-red-500/15"
                    >
                      <Trash2 size={13} /> Remove logo
                    </button>
                  ) : (
                    <span className="text-xs text-slate-400">Falls back to the company logo in Settings.</span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Company name" className="sm:col-span-2">
                  <Input
                    value={draft.company_name}
                    onChange={(e) => patch({ company_name: e.target.value })}
                    placeholder="Aura Stone Technical Services LLC"
                  />
                </Field>
                <Field label="Subtitle" className="sm:col-span-2">
                  <Input
                    value={draft.subtitle}
                    onChange={(e) => patch({ subtitle: e.target.value })}
                    placeholder="Technical Services · Interior Fit-Out"
                  />
                </Field>
                <Field label="Phone">
                  <Input value={draft.phone} onChange={(e) => patch({ phone: e.target.value })} placeholder="+971 50 000 0000" />
                </Field>
                <Field label="Email">
                  <Input value={draft.email} onChange={(e) => patch({ email: e.target.value })} placeholder="info@company.com" />
                </Field>
                <Field label="Address" className="sm:col-span-2">
                  <Textarea
                    rows={2}
                    value={draft.address}
                    onChange={(e) => patch({ address: e.target.value })}
                    placeholder="Street, City, Country"
                  />
                </Field>
                <Field label="Accent style" className="sm:col-span-2">
                  <Select value={draft.accent} onChange={(e) => patch({ accent: e.target.value })}>
                    {HEADER_ACCENTS.map((accent) => (
                      <option key={accent.value} value={accent.value}>
                        {accent.label}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
            </div>
          )}
        </div>

        <div className="space-y-2">
          <span className="text-sm font-medium text-slate-300">Live preview</span>
          <div className="overflow-hidden rounded-2xl border border-white/10 bg-black/30 p-2">
            {preview ? (
              <img src={preview} alt="Header preview" className="w-full rounded-lg shadow-sm" />
            ) : (
              <div className="flex aspect-[210/297] w-full items-center justify-center text-xs text-slate-500">
                Preparing preview...
              </div>
            )}
          </div>
          <p className="text-xs text-slate-400">This is how the top of every printed page will look.</p>
        </div>
      </div>
    </Modal>
  );
}
