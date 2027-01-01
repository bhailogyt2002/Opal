import { useEffect, useState, type CSSProperties } from 'react';
import { Plus, Trash2, Check, X, Pencil, Pin } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useI18n, type TranslationKey } from '@/i18n';

type NoteColor = 'yellow' | 'pink' | 'mint' | 'blue' | 'lavender';

type StickyNote = {
  id: string;
  content: string;
  color: NoteColor;
  is_pinned: boolean;
  created_at: string;
};

const COLORS: NoteColor[] = ['yellow', 'pink', 'mint', 'blue', 'lavender'];

const THEMES: Record<NoteColor, { bg: string; dot: string }> = {
  yellow: { bg: 'linear-gradient(160deg, #fff8c5 0%, #ffe18a 100%)', dot: '#f5c518' },
  pink: { bg: 'linear-gradient(160deg, #ffe4ee 0%, #ffc9da 100%)', dot: '#f78fb3' },
  mint: { bg: 'linear-gradient(160deg, #dcfce9 0%, #b8efce 100%)', dot: '#34d399' },
  blue: { bg: 'linear-gradient(160deg, #e0f2ff 0%, #c1e1ff 100%)', dot: '#5aa9f7' },
  lavender: { bg: 'linear-gradient(160deg, #f1e8ff 0%, #e0cfff 100%)', dot: '#a78bfa' },
};

const TEXT: Record<NoteColor, string> = {
  yellow: '#6b4d00',
  pink: '#80263f',
  mint: '#0a6538',
  blue: '#164e7d',
  lavender: '#52318c',
};

const TILTS = [-1.2, 0.8, -0.6, 1.1, -0.4, 0.7, -1, 0.5];

export type StickyNotesState = {
  notes: StickyNote[];
  loading: boolean;
  draft: string;
  saving: boolean;
  editingId: string | null;
  editDraft: string;
  removing: string[];
  error: string | null;
  setDraft: (value: string) => void;
  setEditDraft: (value: string) => void;
  addNote: () => Promise<void>;
  removeNote: (id: string) => void;
  startEdit: (n: StickyNote) => void;
  saveEdit: (id: string) => Promise<void>;
  cancelEdit: () => void;
  changeColor: (n: StickyNote, color: NoteColor) => Promise<void>;
  togglePin: (n: StickyNote) => Promise<void>;
  dismissError: () => void;
  t: (key: TranslationKey) => string;
};

const sortNotes = (list: StickyNote[]) =>
  [...list].sort((a, b) => Number(b.is_pinned) - Number(a.is_pinned) || a.created_at.localeCompare(b.created_at));

export function useStickyNotesState(): StickyNotesState {
  const { t } = useI18n();
  const [notes, setNotes] = useState<StickyNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [removing, setRemoving] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    const { data, error } = await supabase
      .from('dashboard_notes')
      .select('id, content, color, is_pinned, created_at')
      .order('is_pinned', { ascending: false })
      .order('created_at', { ascending: true });
    if (error) {
      console.error('Sticky notes: failed to load', error);
      setError(error.message);
    } else if (data) {
      setNotes(data as StickyNote[]);
    }
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const addNote = async () => {
    const content = draft.trim();
    if (!content || saving) return;
    setSaving(true);
    setError(null);

    const tempId = `temp-${Date.now()}`;
    const optimistic: StickyNote = { id: tempId, content, color: 'yellow', is_pinned: false, created_at: new Date().toISOString() };
    setNotes((prev) => sortNotes([...prev, optimistic]));
    setDraft('');
    setSaving(false);

    const { data, error } = await supabase
      .from('dashboard_notes')
      .insert({ content, color: 'yellow' })
      .select('id, content, color, is_pinned, created_at')
      .single();

    if (error) {
      console.error('Sticky notes: failed to add note', error);
      setError(error.message);
      setNotes((prev) => prev.filter((n) => n.id !== tempId));
      setDraft(content);
      return;
    }

    if (data) {
      setNotes((prev) => sortNotes(prev.map((n) => (n.id === tempId ? (data as StickyNote) : n))));
    }
  };

  const removeNote = (id: string) => {
    setRemoving((prev) => [...prev, id]);
    setTimeout(async () => {
      const { error } = await supabase.from('dashboard_notes').delete().eq('id', id);
      if (error) console.error('Sticky notes: failed to delete', error);
      setNotes((prev) => prev.filter((n) => n.id !== id));
      setRemoving((prev) => prev.filter((x) => x !== id));
    }, 210);
  };

  const startEdit = (n: StickyNote) => {
    setEditingId(n.id);
    setEditDraft(n.content);
  };

  const saveEdit = async (id: string) => {
    const content = editDraft.trim();
    if (!content) return;
    await supabase.from('dashboard_notes').update({ content }).eq('id', id);
    setNotes((prev) => prev.map((n) => (n.id === id ? { ...n, content } : n)));
    setEditingId(null);
  };

  const cancelEdit = () => setEditingId(null);

  const changeColor = async (n: StickyNote, color: NoteColor) => {
    setNotes((prev) => prev.map((x) => (x.id === n.id ? { ...x, color } : x)));
    await supabase.from('dashboard_notes').update({ color }).eq('id', n.id);
  };

  const togglePin = async (n: StickyNote) => {
    const is_pinned = !n.is_pinned;
    setNotes((prev) => sortNotes(prev.map((x) => (x.id === n.id ? { ...x, is_pinned } : x))));
    await supabase.from('dashboard_notes').update({ is_pinned }).eq('id', n.id);
  };

  const dismissError = () => setError(null);

  return {
    notes,
    loading,
    draft,
    saving,
    editingId,
    editDraft,
    removing,
    error,
    setDraft,
    setEditDraft,
    addNote,
    removeNote,
    startEdit,
    saveEdit,
    cancelEdit,
    changeColor,
    togglePin,
    dismissError,
    t,
  };
}

/* Compact horizontal strip of notes — no container box, no input. */
export function StickyNotesStrip(s: StickyNotesState) {
  if (s.notes.length === 0) return null;

  return (
    <div className="flex gap-3 overflow-x-auto pb-1.5 w-full max-w-full">
      {s.notes.map((n, i) => {
        const theme = THEMES[n.color] || THEMES.yellow;
        const tilt = TILTS[i % TILTS.length];
        const editing = s.editingId === n.id;

        return (
          <div
            key={n.id}
            className={`sticky-note group relative flex shrink-0 flex-col w-44 sm:w-48 min-h-[75px] p-2.5 ${s.removing.includes(n.id) ? 'removing' : ''}`}
            style={{ background: theme.bg, '--tilt': `${tilt}deg` } as CSSProperties}
          >
            <div className="flex-1 min-h-0">
              {editing ? (
                <textarea
                  autoFocus
                  value={s.editDraft}
                  onChange={(e) => s.setEditDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      s.saveEdit(n.id);
                    }
                  }}
                  className="note-hand w-full min-h-[48px] bg-transparent resize-none focus:outline-none text-xs leading-snug"
                  style={{ color: TEXT[n.color] }}
                />
              ) : (
                <p
                  className="note-hand text-xs leading-snug line-clamp-3 whitespace-pre-wrap break-words cursor-text"
                  style={{ color: TEXT[n.color] }}
                  onClick={() => s.startEdit(n)}
                >
                  {n.content}
                </p>
              )}
            </div>

            <div className="mt-1.5 flex items-center justify-between gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
              <div className="flex items-center gap-1">
                {COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => s.changeColor(n, c)}
                    title={s.t('notes.changeColor')}
                    aria-label={s.t('notes.changeColor')}
                    className={`w-3.5 h-3.5 rounded-full transition-transform hover:scale-125 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black/20 ${n.color === c ? 'ring-2 ring-offset-1 ring-black/30' : ''}`}
                    style={{ background: THEMES[c].dot }}
                  />
                ))}
              </div>
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => s.togglePin(n)}
                  title={n.is_pinned ? s.t('notes.unpin') : s.t('notes.pin')}
                  aria-label={n.is_pinned ? s.t('notes.unpin') : s.t('notes.pin')}
                  className={`p-1 rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black/20 ${n.is_pinned ? 'text-amber-600 bg-black/5' : 'text-slate-600 hover:bg-black/5'}`}
                >
                  <Pin size={12} className={n.is_pinned ? 'fill-current' : ''} />
                </button>
                {editing ? (
                  <>
                    <button
                      type="button"
                      onClick={s.cancelEdit}
                      className="p-1 rounded text-slate-600 hover:bg-black/5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black/20"
                      title={s.t('notes.cancel')}
                      aria-label={s.t('notes.cancel')}
                    >
                      <X size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={() => s.saveEdit(n.id)}
                      className="p-1 rounded text-emerald-700 hover:bg-black/5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black/20"
                      title={s.t('notes.save')}
                      aria-label={s.t('notes.save')}
                    >
                      <Check size={12} />
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => s.startEdit(n)}
                      className="p-1 rounded text-slate-600 hover:bg-black/5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black/20"
                      title={s.t('notes.edit')}
                      aria-label={s.t('notes.edit')}
                    >
                      <Pencil size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={() => s.removeNote(n.id)}
                      className="p-1 rounded text-rose-700 hover:bg-black/5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black/20"
                      title={s.t('notes.delete')}
                      aria-label={s.t('notes.delete')}
                    >
                      <Trash2 size={12} />
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* Header + quick-add bar, shown lower on the dashboard. */
export function StickyNotesComposer(s: StickyNotesState) {
  return (
    <section className="glass rounded-3xl p-4 w-full max-w-full min-w-0">
      <div className="flex items-center justify-between mb-3">
        <h2 className="font-bold text-white">{s.t('notes.title')}</h2>
        <span className="text-xs font-semibold text-slate-400">{s.notes.length}</span>
      </div>

      {s.error && (
        <div role="alert" className="mb-3 flex items-start justify-between gap-3 rounded-xl bg-rose-500/15 border border-rose-500/30 px-3.5 py-2.5 text-sm text-rose-300">
          <span>{s.t('notes.error')}: {s.error}</span>
          <button
            type="button"
            onClick={s.dismissError}
            className="shrink-0 p-0.5 rounded text-rose-300 hover:text-rose-200 transition-colors"
            aria-label={s.t('notes.cancel')}
          >
            <X size={15} />
          </button>
        </div>
      )}

      <div className="flex items-center flex-wrap gap-2">
        <input
          value={s.draft}
          onChange={(e) => s.setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) s.addNote();
          }}
          placeholder={s.t('notes.newPlaceholder')}
          className="field-glass flex-1 min-w-[140px]"
        />
        <button
          type="button"
          onClick={s.addNote}
          disabled={s.saving || !s.draft.trim()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300/50 bg-gradient-to-b from-amber-400 to-amber-600 px-3.5 py-2 text-sm font-semibold text-white shadow-glow-sm hover:brightness-110 active:scale-[0.97] disabled:opacity-40 disabled:cursor-not-allowed transition-all shrink-0"
        >
          <Plus size={15} />
          <span className="hidden sm:inline">{s.t('notes.add')}</span>
        </button>
      </div>
    </section>
  );
}
