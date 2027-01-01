import { useState } from 'react';
import { addVaultDocument, type VaultId } from '@/lib/vault';
import { useDraftAttachment } from '@/lib/useDraftAttachment';
import { deleteFromR2 } from '@/lib/r2';
import type { VaultCategory } from '@/lib/supabase';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import { Field, Input, Select } from '@/components/ui/FormField';
import AttachmentField from '@/components/ui/AttachmentField';

type Props = {
  vault: VaultId;
  password: string;
  categories: VaultCategory[];
  defaultCategoryId: string;
  onClose: () => void;
  onSaved: () => void;
};

export default function AddVaultDocumentModal({ vault, password, categories, defaultCategoryId, onClose, onSaved }: Props) {
  const attachment = useDraftAttachment('documents', vault);
  const [file, setFile] = useState<{ type: string; size: number } | null>(null);
  const [form, setForm] = useState({ categoryId: defaultCategoryId, title: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const close = () => {
    void attachment.discard();
    onClose();
  };

  const onSelect = async (picked: File) => {
    setFile({ type: picked.type, size: picked.size });
    if (!form.title.trim()) setForm((f) => ({ ...f, title: picked.name.replace(/\.[^.]+$/, '') }));
    await attachment.select(picked);
  };

  const save = async () => {
    setError('');
    if (!form.categoryId) { setError('Choose a category.'); return; }
    if (!form.title.trim()) { setError('Enter a title for the document.'); return; }
    if (!attachment.path || !file) { setError('Attach a PDF or image file.'); return; }
    setSaving(true);
    try {
      await addVaultDocument(vault, password, {
        categoryId: form.categoryId,
        title: form.title.trim(),
        filePath: attachment.path,
        mimeType: file.type,
        fileSize: file.size,
      });
      onSaved();
    } catch (err) {
      await deleteFromR2(attachment.path).catch(() => {});
      setError(err instanceof Error ? err.message : 'Could not save the document. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={close} title="Add Document"
      footer={
        <>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={close}>Cancel</Button>
            <Button onClick={save} loading={saving} disabled={attachment.uploading}>Save Document</Button>
          </div>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Category">
          <Select value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </Field>
        <Field label="Title">
          <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Trade licence 2026" />
        </Field>
        <AttachmentField
          value={attachment.path}
          uploading={attachment.uploading}
          onSelect={onSelect}
          onRemove={attachment.discard}
          label="Attach PDF or image"
        />
        {(error || attachment.error) && <p className="text-sm text-red-400">{error || attachment.error}</p>}
      </div>
    </Modal>
  );
}
