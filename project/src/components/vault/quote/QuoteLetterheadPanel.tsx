import { useEffect, useState } from 'react';
import { Crop, ImageUp, RotateCcw, Trash2 } from 'lucide-react';
import { readImageFile } from '@/lib/voucherAssets';

export type CustomLetterhead = {
  name: string;
  dataUrl: string;
  sourceDataUrl?: string;
  topCropPct?: number;
  bottomCropPct?: number;
};

type Props = {
  title: string;
  hint: string;
  custom: CustomLetterhead | null;
  fallbackNote: string;
  onChange: (custom: CustomLetterhead | null) => void;
};

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not process image crop.'));
    img.src = src;
  });
}

async function applyCropToDataUrl(
  sourceDataUrl: string,
  topCropPct: number,
  bottomCropPct: number,
): Promise<string> {
  const safeTop = Math.max(0, Math.min(45, topCropPct));
  const safeBottom = Math.max(0, Math.min(60, bottomCropPct));
  if (safeTop === 0 && safeBottom === 0) return sourceDataUrl;

  const img = await loadHtmlImage(sourceDataUrl);
  const sy = Math.round((img.naturalHeight * safeTop) / 100);
  const bottomCutPx = Math.round((img.naturalHeight * safeBottom) / 100);
  const sHeight = Math.max(20, img.naturalHeight - sy - bottomCutPx);

  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = sHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) return sourceDataUrl;

  ctx.drawImage(img, 0, sy, img.naturalWidth, sHeight, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/png');
}

export default function QuoteLetterheadPanel({ title, hint, custom, fallbackNote, onChange }: Props) {
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);
  const [cropping, setCropping] = useState(false);
  const [showCrop, setShowCrop] = useState(false);

  const sourceUrl = custom?.sourceDataUrl ?? custom?.dataUrl ?? '';
  const topCrop = custom?.topCropPct ?? 0;
  const bottomCrop = custom?.bottomCropPct ?? 0;

  useEffect(() => {
    if (custom && (topCrop > 0 || bottomCrop > 0)) {
      setShowCrop(true);
    }
  }, [custom, topCrop, bottomCrop]);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setReading(true);
    try {
      const { dataUrl } = await readImageFile(file);
      onChange({
        name: file.name,
        dataUrl,
        sourceDataUrl: dataUrl,
        topCropPct: 0,
        bottomCropPct: 0,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the image.');
    } finally {
      setReading(false);
    }
  };

  const updateCrop = async (nextTop: number, nextBottom: number) => {
    if (!custom || !sourceUrl) return;
    setError('');
    setCropping(true);
    try {
      const croppedUrl = await applyCropToDataUrl(sourceUrl, nextTop, nextBottom);
      onChange({
        ...custom,
        dataUrl: croppedUrl,
        sourceDataUrl: sourceUrl,
        topCropPct: nextTop,
        bottomCropPct: nextBottom,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not apply crop.');
    } finally {
      setCropping(false);
    }
  };

  return (
    <div className="rounded-2xl border border-white/10 glass bg-white/[0.055] p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-slate-100">{title}</p>
          <p className="text-xs text-slate-400 mt-1">{hint}</p>
        </div>
        {custom && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setShowCrop((prev) => !prev)}
              aria-label={`Crop ${title.toLowerCase()}`}
              title="Crop top/bottom (header or footer)"
              className={`p-1.5 rounded-lg transition-colors ${
                showCrop ? 'bg-amber-400/20 text-amber-300' : 'text-slate-400 hover:text-amber-300 hover:bg-white/10'
              }`}
            >
              <Crop size={15} />
            </button>
            <button
              type="button"
              onClick={() => onChange(null)}
              aria-label={`Remove ${title.toLowerCase()}`}
              className="p-1.5 rounded-lg text-slate-400 hover:text-red-400 hover:bg-red-500/15 transition-colors"
            >
              <Trash2 size={15} />
            </button>
          </div>
        )}
      </div>

      <p className="text-xs text-slate-400">{custom ? `Using ${custom.name}.` : fallbackNote}</p>

      <label
        className={`flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-
        white/10 px-4 py-4 text-sm font-medium text-slate-200 hover:border-amber-300 hover:bg-amber-400/15 transition-colors ${
          reading ? 'opacity-60 pointer-events-none' : ''
        }`}
      >
        <ImageUp size={18} className="text-slate-400" />
        {reading ? 'Loading...' : custom ? 'Replace image' : 'Upload image'}
        <input
          type="file"
          accept="image/png,image/jpeg"
          className="hidden"
          onChange={(e) => {
            void handleFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </label>

      {custom && showCrop && (
        <div className="rounded-xl border border-white/10 bg-slate-950/60 p-3 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-200">Crop Header / Footer (%)</span>
            <button
              type="button"
              disabled={cropping || (topCrop === 0 && bottomCrop === 0)}
              onClick={() => void updateCrop(0, 0)}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-300 hover:bg-white/10 disabled:opacity-40"
            >
              <RotateCcw size={12} />
              Reset
            </button>
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[11px] text-slate-400">
              <span>Top Crop (Header)</span>
              <span>{topCrop}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={45}
              step={1}
              value={topCrop}
              disabled={cropping}
              onChange={(e) => void updateCrop(Number(e.target.value), bottomCrop)}
              className="w-full accent-amber-400"
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[11px] text-slate-400">
              <span>Bottom Crop (Footer)</span>
              <span>{bottomCrop}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={60}
              step={1}
              value={bottomCrop}
              disabled={cropping}
              onChange={(e) => void updateCrop(topCrop, Number(e.target.value))}
              className="w-full accent-amber-400"
            />
          </div>

          {cropping && <p className="text-[11px] text-amber-300">Applying crop...</p>}
        </div>
      )}

      {error && <p className="text-xs text-red-400">{error}</p>}
    </div>
  );
}