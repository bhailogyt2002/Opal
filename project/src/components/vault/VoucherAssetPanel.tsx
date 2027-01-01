import { useState } from 'react';
import { ImageUp, Trash2 } from 'lucide-react';
import { ASSET_LIMITS, readImageFile, type AssetPages, type AssetPlacement, type AssetSlot, type DocumentAssets } from '@/lib/voucherAssets';

type Props = {
  assets: DocumentAssets;
  onChange: (assets: DocumentAssets) => void;
  showPageTarget?: boolean;
};

const PLACEMENTS: { value: AssetPlacement; label: string }[] = [
  { value: 'left', label: 'Left' },
  { value: 'center', label: 'Center' },
  { value: 'right', label: 'Right' },
];

const PAGE_TARGETS: { value: AssetPages; label: string }[] = [
  { value: 'last', label: 'Last Page Only' },
  { value: 'every', label: 'Every Page' },
];

export default function VoucherAssetPanel({ assets, onChange, showPageTarget = false }: Props) {
  return (
    <div className="space-y-4">
      <div>
        <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Signature & Stamp</p>
        <p className="text-xs text-slate-400 mt-1">PNG or JPG. Placed above the signature line at the bottom of the document.</p>
      </div>
      <AssetCard
        label="Digital Signature"
        slot={assets.signature}
        defaults={{ placement: 'right', widthMm: 40 }}
        showPageTarget={showPageTarget}
        onChange={(signature) => onChange({ ...assets, signature })}
      />
      <AssetCard
        label="Company Stamp"
        slot={assets.stamp}
        defaults={{ placement: 'left', widthMm: 35 }}
        showPageTarget={showPageTarget}
        onChange={(stamp) => onChange({ ...assets, stamp })}
      />
    </div>
  );
}

type CardProps = {
  label: string;
  slot: AssetSlot | null;
  defaults: { placement: AssetPlacement; widthMm: number };
  showPageTarget: boolean;
  onChange: (slot: AssetSlot | null) => void;
};

function AssetCard({ label, slot, defaults, showPageTarget, onChange }: CardProps) {
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setReading(true);
    try {
      const { dataUrl, aspect } = await readImageFile(file);
      onChange({
        name: file.name,
        dataUrl,
        aspect,
        placement: slot?.placement ?? defaults.placement,
        pages: slot?.pages ?? 'last',
        widthMm: slot?.widthMm ?? defaults.widthMm,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the image.');
    } finally {
      setReading(false);
    }
  };

  return (
    <div className="rounded-2xl border border-white/10 glass bg-white/[0.055] p-4 space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-slate-100">{label}</p>
        {slot && (
          <button
            type="button"
            onClick={() => onChange(null)}
            aria-label={`Remove ${label.toLowerCase()}`}
            className="p-1.5 rounded-lg text-slate-400 hover:text-red-400 hover:bg-red-500/15 transition-colors"
          >
            <Trash2 size={15} />
          </button>
        )}
      </div>

      {slot ? (
        <>
          <div className="flex h-20 items-center justify-center rounded-xl bg-white/[0.03] border border-white/10 p-2">
            <img src={slot.dataUrl} alt={label} className="max-h-full max-w-full object-contain" />
          </div>
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-white/[0.06] p-1">
            {PLACEMENTS.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => onChange({ ...slot, placement: option.value })}
                className={`rounded-lg py-1.5 text-xs font-medium transition-all ${
                  slot.placement === option.value ? 'bg-white/[0.055] text-slate-100 shadow-sm' : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
          {showPageTarget && (
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-white/[0.06] p-1">
              {PAGE_TARGETS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => onChange({ ...slot, pages: option.value })}
                  className={`rounded-lg py-1.5 text-xs font-medium transition-all ${
                    slot.pages === option.value ? 'bg-white/[0.055] text-slate-100 shadow-sm' : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          )}
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs text-slate-400">
              <span>Size</span>
              <span className="font-medium text-slate-200">{slot.widthMm} mm wide</span>
            </div>
            <input
              type="range"
              min={ASSET_LIMITS.minWidthMm}
              max={ASSET_LIMITS.maxWidthMm}
              step={1}
              value={slot.widthMm}
              onChange={(e) => onChange({ ...slot, widthMm: Number(e.target.value) })}
              className="w-full accent-amber-500"
              aria-label={`${label} size`}
            />
          </div>
          <p className="text-xs text-slate-400 truncate" title={slot.name}>{slot.name}</p>
        </>
      ) : (
        <label
          className={`flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-white/10 px-4 py-6 text-center cursor-pointer hover:border-amber-300 hover:bg-amber-400/15 transition-colors ${
            reading ? 'opacity-60 pointer-events-none' : ''
          }`}
        >
          <ImageUp size={22} className="text-slate-400" />
          <span className="text-sm font-medium text-slate-200">{reading ? 'Loading...' : 'Upload PNG or JPG'}</span>
          <span className="text-xs text-slate-400">Up to 2 MB</span>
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
      )}

      {error && <p className="text-xs text-red-400">{error}</p>}
    </div>
  );
}
