import { useMemo, useState } from 'react';
import { Building2, Check, ChevronDown, MapPin, Search, User, X } from 'lucide-react';

export type ProjectOption = {
  id: string;
  name: string;
  location: string;
  client_name: string;
  thumbnailUrl: string | null;
};

export type ProjectSelectLabels = {
  placeholder: string;
  search: string;
  empty: string;
  loading: string;
  change: string;
  noLocation: string;
  noClient: string;
};

type Props = {
  options: ProjectOption[];
  value: string;
  onChange: (id: string) => void;
  labels: ProjectSelectLabels;
  loading?: boolean;
};

function Thumb({ url, size }: { url: string | null; size: string }) {
  if (url) {
    return <img src={url} alt="" loading="lazy" className={`${size} rounded-lg object-cover flex-shrink-0 bg-white/[0.06]`} />;
  }
  return (
    <div className={`${size} rounded-lg bg-white/[0.06] flex items-center justify-center flex-shrink-0`}>
      <Building2 size={18} className="text-slate-400" />
    </div>
  );
}

export default function ProjectSelect({ options, value, onChange, labels, loading = false }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const selected = useMemo(() => options.find((o) => o.id === value) || null, [options, value]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) =>
      o.name.toLowerCase().includes(q) ||
      o.location.toLowerCase().includes(q) ||
      o.client_name.toLowerCase().includes(q),
    );
  }, [options, query]);

  const pick = (id: string) => {
    onChange(id);
    setOpen(false);
    setQuery('');
  };

  return (
    <div className="space-y-2">
      {selected ? (
        <div className="flex items-center gap-3 rounded-xl border border-amber-400/35 bg-amber-400/10 p-3 shadow-[0_0_28px_-12px_rgba(251,191,36,0.5)] animate-[fadeIn_0.3s_cubic-bezier(0.22,1,0.36,1)]">
          <Thumb url={selected.thumbnailUrl} size="w-14 h-14" />
          <div className="min-w-0 flex-1 text-start">
            <p className="text-sm font-semibold text-slate-100 truncate">{selected.name}</p>
            <p className="text-xs text-slate-400 truncate flex items-center gap-1.5 mt-0.5">
              <MapPin size={12} className="text-slate-400 flex-shrink-0" />
              <span className="truncate">{selected.location || labels.noLocation}</span>
            </p>
            <p className="text-xs text-slate-400 truncate flex items-center gap-1.5 mt-0.5">
              <User size={12} className="text-slate-400 flex-shrink-0" />
              <span className="truncate">{selected.client_name || labels.noClient}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-amber-200 glass-soft border border-amber-400/30 hover:bg-amber-500/20 hover:text-white transition-colors flex-shrink-0"
          >
            {labels.change} <ChevronDown size={13} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="w-full flex items-center gap-3 rounded-xl border-2 border-dashed border-white/15 p-3 hover:border-amber-400/70 hover:bg-white/[0.04] transition-colors text-start"
        >
          <div className="w-14 h-14 rounded-lg bg-white/[0.06] flex items-center justify-center flex-shrink-0">
            <Building2 size={22} className="text-slate-400" />
          </div>
          <span className="text-sm text-slate-400 flex-1">{loading ? labels.loading : labels.placeholder}</span>
          <ChevronDown size={16} className={`text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
      )}

      {open && (
        <div className="rounded-xl glass bg-white/[0.055] overflow-hidden shadow-glass animate-[fadeIn_0.24s_cubic-bezier(0.22,1,0.36,1)]">
          <div className="p-2 border-b border-white/10">
            <div className="relative">
              <Search size={14} className="absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={labels.search}
                autoFocus
                className="field-glass ps-9 pe-9 py-2 text-sm text-start"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label={labels.change}
                  className="absolute end-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-200"
                >
                  <X size={13} />
                </button>
              )}
            </div>
          </div>

          <div className="max-h-64 overflow-y-auto p-2 space-y-1">
            {loading ? (
              <p className="text-sm text-slate-400 text-center py-4">{labels.loading}</p>
            ) : filtered.length === 0 ? (
              <p className="text-sm text-slate-400 text-center py-4">{labels.empty}</p>
            ) : (
              filtered.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => pick(o.id)}
                  className={`w-full flex items-center gap-3 rounded-lg p-2 transition-all duration-200 text-start ${o.id === value ? 'bg-amber-500/15 ring-1 ring-amber-400/40' : 'hover:bg-white/[0.07] hover:translate-x-0.5'}`}
                >
                  <Thumb url={o.thumbnailUrl} size="w-11 h-11" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-slate-100 truncate">{o.name}</span>
                    <span className="block text-xs text-slate-400 truncate">
                      {[o.location || labels.noLocation, o.client_name || labels.noClient].join(' · ')}
                    </span>
                  </span>
                  {o.id === value && <Check size={15} className="text-amber-300 flex-shrink-0" />}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
