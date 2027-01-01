import { useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, Loader2, Trash2, Upload } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { cropToSquareJpeg } from '@/lib/avatarImage';
import { removeStoredFile, resolveStoredUrl, uploadToR2 } from '@/lib/r2';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/FormField';

type Props = {
  open: boolean;
  onClose: () => void;
};

const LEGACY_BUCKET = 'documents';

export default function ProfileEditModal({ open, onClose }: Props) {
  const { user, updateProfile } = useAuth();
  const [name, setName] = useState('');
  const [avatarPath, setAvatarPath] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const objectUrlRef = useRef<string | null>(null);
  const initializedRef = useRef(false);

  useEffect(() => {
    if (open && !initializedRef.current) {
      initializedRef.current = true;
      setName(user?.display_name || user?.username || '');
      setAvatarPath(user?.avatar_path || '');
      setError('');
      setSaved(false);
      setPreviewUrl(null);
    }
    if (!open) initializedRef.current = false;
  }, [open, user]);

  useEffect(() => () => {
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
  }, []);

  useEffect(() => {
    let active = true;
    if (!open || previewUrl || !avatarPath) return;
    resolveStoredUrl(avatarPath, LEGACY_BUCKET)
      .then((url) => { if (active) setPreviewUrl(url); })
      .catch(() => {});
    return () => { active = false; };
  }, [open, avatarPath, previewUrl]);

  const applyFile = async (file: File) => {
    if (!user) return;
    setError('');
    setUploading(true);
    try {
      const sourceUrl = URL.createObjectURL(file);
      const dataUrl = await cropToSquareJpeg(sourceUrl, 240);
      URL.revokeObjectURL(sourceUrl);
      const blob = await fetch(dataUrl).then((r) => r.blob());
      const cropped = new File([blob], 'avatar.jpg', { type: 'image/jpeg' });

      const previous = avatarPath;
      const nextPath = await uploadToR2('avatars', user.id, cropped);
      if (previous && previous !== nextPath) {
        await removeStoredFile(previous, LEGACY_BUCKET).catch(() => {});
      }

      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = URL.createObjectURL(cropped);
      setPreviewUrl(objectUrlRef.current);
      setAvatarPath(nextPath);

      const ok = await updateProfile(name.trim() || user.display_name, nextPath);
      if (!ok) throw new Error('The picture was uploaded but could not be saved to your profile.');
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the picture.');
    } finally {
      setUploading(false);
    }
  };

  const clearAvatar = async () => {
    if (!user) return;
    setError('');
    setUploading(true);
    try {
      if (avatarPath) await removeStoredFile(avatarPath, LEGACY_BUCKET).catch(() => {});
      if (objectUrlRef.current) { URL.revokeObjectURL(objectUrlRef.current); objectUrlRef.current = null; }
      setAvatarPath('');
      setPreviewUrl(null);
      const ok = await updateProfile(name.trim() || user.display_name, '');
      if (!ok) throw new Error('Could not remove the picture.');
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove the picture.');
    } finally {
      setUploading(false);
    }
  };

  const save = async () => {
    if (!user) return;
    const trimmed = name.trim();
    if (!trimmed) { setError('Enter a display name.'); return; }
    setError('');
    setSaving(true);
    const ok = await updateProfile(trimmed, null);
    setSaving(false);
    if (!ok) { setError('Could not save your profile. Please try again.'); return; }
    setSaved(true);
    window.setTimeout(onClose, 900);
  };

  const initial = (name.trim() || user?.username || '?').charAt(0).toUpperCase();

  return (
    <Modal open={open} onClose={onClose} title="Edit Profile"
      footer={
        <>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>Cancel</Button>
            <Button onClick={save} loading={saving} disabled={uploading}>Save Name</Button>
          </div>
        </>
      }
    >
      <div className="space-y-5">
        <div className="flex flex-col items-center gap-3">
          <div className="relative">
            {previewUrl ? (
              <img src={previewUrl} alt="Profile" className="w-24 h-24 rounded-2xl object-cover ring-1 ring-white/15" />
            ) : (
              <div className="w-24 h-24 rounded-2xl bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center text-white font-bold text-3xl ring-1 ring-white/15">
                {initial}
              </div>
            )}
            <label className="absolute -bottom-2 -right-2 cursor-pointer rounded-xl glass-strong p-2 text-amber-200 hover:text-white transition-colors" title="Upload picture">
              {uploading ? <Loader2 size={15} className="animate-spin" /> : <Camera size={15} />}
              <input
                type="file"
                className="hidden"
                accept="image/*"
                disabled={uploading}
                onChange={(e) => { const f = e.target.files?.[0]; if (f) applyFile(f); e.target.value = ''; }}
              />
            </label>
          </div>
          <div className="flex items-center gap-2">
            <label className="cursor-pointer">
              <input
                type="file"
                className="hidden"
                accept="image/*"
                disabled={uploading}
                onChange={(e) => { const f = e.target.files?.[0]; if (f) applyFile(f); e.target.value = ''; }}
              />
              <span className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-xl bg-amber-500/15 text-amber-200 hover:bg-amber-500/25 transition-colors">
                <Upload size={14} /> {uploading ? 'Uploading...' : 'Upload Picture'}
              </span>
            </label>
            {(previewUrl || avatarPath) && (
              <button
                onClick={clearAvatar}
                disabled={uploading}
                className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-xl bg-red-500/15 text-red-300 hover:bg-red-500/25 transition-colors disabled:opacity-50"
              >
                <Trash2 size={14} /> Remove
              </button>
            )}
          </div>
          <p className="text-xs text-slate-400">Square crop, saved automatically.</p>
        </div>

        <Field label="Display Name">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Spencer"
            maxLength={80}
          />
        </Field>
        <Field label="Username">
          <Input value={user?.username || ''} readOnly disabled className="bg-white/[0.03] text-slate-400" />
        </Field>

        {error && (
          <p className="flex items-center gap-2 p-3 rounded-xl bg-red-500/10 border border-red-500/25 text-red-300 text-sm">{error}</p>
        )}
        {saved && !error && (
          <p className="flex items-center gap-2 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-sm">
            <CheckCircle2 size={16} /> Profile updated.
          </p>
        )}
      </div>
    </Modal>
  );
}
