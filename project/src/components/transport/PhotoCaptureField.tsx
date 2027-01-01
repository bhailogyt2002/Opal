import { useEffect, useRef, useState } from 'react';
import { Camera, Loader2, X } from 'lucide-react';
import { deleteFromR2, resolveStoredUrls, uploadToR2 } from '@/lib/r2';
import { compressImage } from '@/lib/imageCompress';
import { useI18n } from '@/i18n';
import MediaPreview, { usePreviewUrls } from '@/components/ui/MediaPreview';

type Props = {
  ownerId: string;
  paths: string[];
  onChange: (paths: string[]) => void;
  label: string;
  hint?: string;
};

export default function PhotoCaptureField({ ownerId, paths, onChange, label, hint }: Props) {
  const { t } = useI18n();
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [urls, setUrls] = useState<Record<string, string>>({});
  const inputRef = useRef<HTMLInputElement>(null);
  const preview = usePreviewUrls();

  useEffect(() => {
    let active = true;
    if (paths.length === 0) { setUrls({}); return; }
    resolveStoredUrls(paths, 'documents')
      .then((map) => { if (active) setUrls(map); })
      .catch(() => { if (active) setUrls({}); });
    return () => { active = false; };
  }, [paths]);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setError('');
    setUploading(true);
    try {
      const added: string[] = [];
      for (const file of Array.from(files)) {
        const compressed = await compressImage(file);
        added.push(await uploadToR2('transport', ownerId, compressed));
      }
      onChange([...paths, ...added]);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('vh.errPhotoUpload'));
    } finally {
      setUploading(false);
    }
  };

  const remove = async (path: string) => {
    onChange(paths.filter((p) => p !== path));
    await deleteFromR2(path).catch(() => {});
  };

  const openPreview = (index: number) => {
    const items = paths
      .map((p) => urls[p])
      .filter((u): u is string => Boolean(u))
      .map((url) => ({ url, type: 'image' as const, name: 'Vehicle photo' }));
    preview.openPreview(items, Math.min(index, Math.max(0, items.length - 1)));
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">{label}</p>
        <span className="text-xs font-medium text-slate-400">{t('vh.photosCount', { count: String(paths.length) })}</span>
      </div>
      {hint && <p className="text-xs text-slate-400">{hint}</p>}

      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {paths.map((path, index) => (
          <div key={path} className="relative aspect-square rounded-xl overflow-hidden border border-white/10 bg-white/[0.04]">
            {urls[path] ? (
              <button type="button" onClick={() => openPreview(index)} className="h-full w-full active:scale-95 transition-transform motion-reduce:transition-none">
                <img src={urls[path]} alt="" className="h-full w-full object-cover" />
              </button>
            ) : (
              <div className="h-full w-full flex items-center justify-center">
                <Loader2 size={16} className="animate-spin text-slate-500" />
              </div>
            )}
            <button
              type="button"
              onClick={() => void remove(path)}
              className="absolute top-1 end-1 grid h-7 w-7 place-items-center rounded-full bg-black/70 text-white transition-colors hover:bg-red-500"
              title={t('vh.removePhoto')}
            >
              <X size={14} />
            </button>
          </div>
        ))}

        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          className="aspect-square rounded-xl border-2 border-dashed border-white/15 hover:border-amber-400 hover:bg-amber-400/10 transition-all flex flex-col items-center justify-center gap-1 text-slate-400 disabled:opacity-60"
        >
          {uploading ? <Loader2 size={18} className="animate-spin text-amber-400" /> : <Camera size={18} />}
          <span className="text-[11px] font-medium px-1 text-center">{uploading ? t('vh.photoUploading') : t('vh.addPhoto')}</span>
        </button>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        multiple
        className="hidden"
        onChange={(e) => { void handleFiles(e.target.files); e.target.value = ''; }}
      />

      {error && <p className="text-xs text-red-400">{error}</p>}

      <MediaPreview
        items={preview.previewItems}
        index={preview.previewIndex}
        setIndex={preview.setPreviewIndex}
        open={preview.previewOpen}
        onClose={preview.closePreview}
      />
    </div>
  );
}
