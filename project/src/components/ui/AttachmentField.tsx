import { useState } from 'react';
import { Eye, Loader2, Paperclip, Upload, X } from 'lucide-react';
import { openStoredFile } from '@/lib/attachments';

type Props = {
  value: string;
  uploading?: boolean;
  label?: string;
  onSelect: (file: File) => void;
  onRemove?: () => void;
};

export default function AttachmentField({ value, uploading = false, label = 'Attach PDF or image', onSelect, onRemove }: Props) {
  const [viewError, setViewError] = useState('');

  const handleView = async () => {
    setViewError('');
    try {
      await openStoredFile(value);
    } catch (err) {
      setViewError(err instanceof Error ? err.message : 'Unable to open the file.');
    }
  };

  const picker = () => (
    <input
      type="file"
      className="hidden"
      accept="image/*,.pdf"
      disabled={uploading}
      onChange={(e) => {
        const f = e.target.files?.[0];
        if (f) onSelect(f);
        e.target.value = '';
      }}
    />
  );

  if (!value) {
    return (
      <div>
        <label className="flex flex-col items-center justify-center gap-2 p-4 rounded-xl border-2 border-dashed border-white/10 hover:border-amber-400 hover:bg-amber-400/15 cursor-pointer transition-all">
          {uploading ? <Loader2 size={20} className="text-amber-400 animate-spin" /> : <Upload size={20} className="text-slate-400" />}
          <span className="text-sm text-slate-400">{uploading ? 'Uploading...' : label}</span>
          {picker()}
        </label>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-white/[0.03]">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-blue-500/20 flex items-center justify-center flex-shrink-0">
            <Paperclip size={16} className="text-blue-300" />
          </div>
          <span className="text-sm font-medium text-slate-200 truncate">File attached</span>
        </div>
        <div className="flex items-center gap-1 flex-shrink-0">
          <button type="button" onClick={handleView} className="p-2 rounded-lg text-blue-300 hover:bg-blue-500/15 transition-colors" title="View file">
            <Eye size={15} />
          </button>
          <label className="px-2 py-1 text-xs font-medium rounded-lg text-amber-300 hover:bg-amber-500/15 cursor-pointer transition-colors">
            {uploading ? 'Uploading...' : 'Replace'}
            {picker()}
          </label>
          {onRemove && (
            <button type="button" onClick={onRemove} disabled={uploading} className="p-2 rounded-lg text-red-400 hover:bg-red-500/15 transition-colors disabled:opacity-50" title="Remove file">
              <X size={15} />
            </button>
          )}
        </div>
      </div>
      {viewError && <p className="text-xs text-red-400">{viewError}</p>}
    </div>
  );
}
