import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  BadgeCheck,
  Camera,
  CheckCircle2,
  Loader2,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/i18n';
import { uploadToR2, deleteFromR2, resolveStoredUrls } from '@/lib/r2';
import { compressImage } from '@/lib/imageCompress';
import { formatCurrency } from '@/lib/format';
import ProjectSelect, { type ProjectOption } from '@/components/bills/ProjectSelect';
import { useProjectOptions } from '@/lib/useProjectOptions';
import Modal from '@/components/ui/Modal';
import VoiceRecorder from '@/components/ui/VoiceRecorder';
import AudioProofPlayer from '@/components/ui/AudioProofPlayer';

/* ------------------------------------------------------------------ */
/* Text (English + Urdu). Is page ka apna dictionary hai, i18n file    */
/* me kuch add karne ki zaroorat nahi.                                 */
/* ------------------------------------------------------------------ */
const TEXT = {
  en: {
    title: 'Petty Cash',
    balance: 'Cash In Hand',
    received: 'Received',
    spent: 'Spent',
    receivedHelp: 'Cash received from admin',
    spentHelp: 'Money spent: amount + bill photo + voice',
    amount: 'Amount (AED)',
    photoBill: 'Bill / slip photo (optional)',
    photoOptional: 'Photo (optional)',
    voiceSpent: 'Voice note (optional)',
    voiceOptional: 'Voice note (optional)',
    date: 'Date',
    description: 'Description (optional)',
    project: 'Project (optional)',
    projectLabel: 'Project',
    takePhoto: 'Take photo',
    retake: 'Take again',
    save: 'Save',
    cancel: 'Cancel',
    saving: 'Saving…',
    history: 'My entries',
    empty: 'No entries yet',
    errAmount: 'Please enter the amount.',
    errSave: 'Could not save. Please try again.',
    errLoad: 'Could not load entries.',
    negative: 'You have spent more than you received.',
    adminTitle: 'Petty Cash – All People',
    everyone: 'Everyone',
    person: 'Person',
    giveCash: 'Give Cash',
    giveCashTo: 'Give cash to',
    giveCashConfirm: 'Cash will be added to {name}’s account.',
    errPerson: 'Choose a person.',
    totalIn: 'Total received',
    totalOut: 'Total spent',
    inHand: 'Cash in hand',
    reviewed: 'Seen',
    markSeen: 'Mark as seen',
    remove: 'Delete',
    confirmDelete: 'Delete this entry?',
    note: 'Admin note',
    saveNote: 'Save note',
    noPhoto: 'No photo',
    projPlaceholder: 'Choose a project (optional)',
    projSearch: 'Search by name, location or client…',
    projEmpty: 'No matching projects',
    projLoading: 'Loading projects…',
    projChange: 'Change',
    projNoLocation: 'No location',
    projNoClient: 'No client',
    addedToExpenses: 'Added to Expenses',
    verifyAdd: 'Verify & Add to Expenses',
    verifying: 'Adding…',
    errVerify: 'Could not add to expenses. Please try again.',
    noProjects: 'No projects',
  },
  ur: {
    title: 'پیٹی کیش',
    balance: 'بچا ہوا کیش',
    received: 'ملا',
    spent: 'خرچہ کیا',
    receivedHelp: 'ایڈمن سے کیش ملا',
    spentHelp: 'پیسہ خرچ ہوا: رقم + بل کی فوٹو + آواز',
    amount: 'رقم (درہم)',
    photoBill: 'بل / پرچی کی فوٹو (اختیاری)',
    photoOptional: 'فوٹو (اگر چاہیں)',
    voiceSpent: 'آواز (اختیاری)',
    voiceOptional: 'آواز (اگر چاہیں)',
    date: 'تاریخ',
    description: 'تفصیل (اگر چاہیں)',
    project: 'منصوبہ (اگر چاہیں)',
    projectLabel: 'منصوبہ',
    takePhoto: 'فوٹو لیں',
    retake: 'دوبارہ فوٹو لیں',
    save: 'محفوظ کریں',
    cancel: 'واپس',
    saving: 'محفوظ ہو رہا ہے…',
    history: 'میری انٹریاں',
    empty: 'ابھی کوئی انٹری نہیں',
    errAmount: 'رقم لکھیں۔',
    errSave: 'محفوظ نہیں ہو سکا۔ دوبارہ کوشش کریں۔',
    errLoad: 'انٹریاں لوڈ نہیں ہو سکیں۔',
    negative: 'آپ نے ملے ہوئے سے زیادہ خرچ کیا ہے۔',
    adminTitle: 'پیٹی کیش – سب لوگ',
    everyone: 'سب',
    person: 'بندہ',
    giveCash: 'نقد دیں',
    giveCashTo: 'کس کو نقد دیں',
    giveCashConfirm: 'یہ نقد {name} کے حساب میں جمع ہو گا۔',
    errPerson: 'بندہ منتخب کریں۔',
    totalIn: 'کل ملا',
    totalOut: 'کل خرچ',
    inHand: 'بچا ہوا کیش',
    reviewed: 'دیکھ لیا',
    markSeen: 'دیکھ لیا لکھیں',
    remove: 'حذف',
    confirmDelete: 'یہ انٹری حذف کریں؟',
    note: 'ایڈمن نوٹ',
    saveNote: 'نوٹ محفوظ کریں',
    noPhoto: 'فوٹو نہیں',
    projPlaceholder: 'منصوبہ چنیں (اگر چاہیں)',
    projSearch: 'نام، مقام یا کلائنٹ سے تلاش کریں…',
    projEmpty: 'کوئی منصوبہ میچ نہیں ہوا',
    projLoading: 'منصوبے لوڈ ہو رہے ہیں…',
    projChange: 'تبدیل کریں',
    projNoLocation: 'مقام نہیں',
    projNoClient: 'کلائنٹ نہیں',
    addedToExpenses: 'اخراجات میں شامل ہو گیا',
    verifyAdd: 'تصدیق کریں اور اخراجات میں ڈالیں',
    verifying: 'شامل ہو رہا ہے…',
    errVerify: 'اخراجات میں شامل نہیں ہو سکا۔ دوبارہ کوشش کریں۔',
    noProjects: 'کوئی منصوبہ نہیں',
  },
};

type Entry = {
  id: string;
  user_id: string;
  user_name: string;
  kind: 'in' | 'out';
  amount: number;
  entry_date: string;
  project_id: string | null;
  description: string;
  expense_id: string | null;
  photo_path: string;
  audio_path: string;
  audio_name: string;
  audio_mime: string;
  admin_note: string;
  reviewed: boolean;
  created_at: string;
};

type Person = { id: string; display_name: string; role: string };

type ProjLabels = {
  placeholder: string; search: string; empty: string; loading: string;
  change: string; noLocation: string; noClient: string;
};

const projLabels = (T: typeof TEXT.en): ProjLabels => ({
  placeholder: T.projPlaceholder,
  search: T.projSearch,
  empty: T.projEmpty,
  loading: T.projLoading,
  change: T.projChange,
  noLocation: T.projNoLocation,
  noClient: T.projNoClient,
});

const QUICK_AMOUNTS = [50, 100, 200, 500];

const sumBy = (rows: Entry[], kind: 'in' | 'out') =>
  rows.filter((r) => r.kind === kind).reduce((s, r) => s + Number(r.amount || 0), 0);

const formatWhen = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}  ${p(d.getHours())}:${p(d.getMinutes())}`;
};

const formatDay = (day: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day || '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : day;
};

const todayIso = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */
export default function PettyCash() {
  const { user } = useAuth();
  const { language } = useI18n();
  const T = language === 'ur' ? TEXT.ur : TEXT.en;

  const [entries, setEntries] = useState<Entry[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const { options: projects, loading: projectsLoading } = useProjectOptions(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modal, setModal] = useState<'in' | 'out' | null>(null);
  const [personFilter, setPersonFilter] = useState('all');
  const historyRef = useRef<HTMLDivElement | null>(null);

  const isAdmin = user?.role === 'admin';

  const load = useCallback(async () => {
    if (!user) return;
    setError('');
    let query = supabase
      .from('petty_cash_entries')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(500);
    // Supervisor / field worker: sirf apni entries.
    if (!isAdmin) query = query.eq('user_id', user.id);
    const { data, error: err } = await query;
    if (err) setError(T.errLoad);
    else setEntries((data ?? []) as Entry[]);
    setLoading(false);
  }, [user, isAdmin, T.errLoad]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!user || !isAdmin) return;
    (async () => {
      const { data } = await supabase.rpc('fn_list_portal_users', { p_admin_id: user.id });
      const rows = Array.isArray(data) ? data : [];
      setPeople(rows.filter((p: Person) => p.id !== user.id));
    })();
  }, [user, isAdmin]);

  const visible = useMemo(
    () => (isAdmin && personFilter !== 'all' ? entries.filter((e) => e.user_id === personFilter) : entries),
    [entries, isAdmin, personFilter],
  );

  const peopleMap = useMemo(() => {
    const map = new Map<string, { id: string; name: string; rows: Entry[] }>();
    for (const e of entries) {
      const item = map.get(e.user_id) ?? { id: e.user_id, name: e.user_name || '—', rows: [] };
      item.rows.push(e);
      map.set(e.user_id, item);
    }
    for (const p of people) {
      if (!map.has(p.id)) map.set(p.id, { id: p.id, name: p.display_name || '—', rows: [] });
    }
    return Array.from(map.values());
  }, [entries, people]);

  const totalIn = sumBy(visible, 'in');
  const totalOut = sumBy(visible, 'out');
  const balance = totalIn - totalOut;

  if (!user) return null;

  return (
    <div className="mx-auto max-w-2xl space-y-5" dir={language === 'ur' ? 'rtl' : 'ltr'}>
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-100">{isAdmin ? T.adminTitle : T.title}</h1>
        {isAdmin && (
          <button
            type="button"
            onClick={() => setModal('in')}
            className="inline-flex shrink-0 items-center gap-2 rounded-2xl bg-gradient-to-b from-emerald-500 to-green-700 px-5 py-3 text-lg font-bold text-white shadow-lg active:scale-95"
          >
            <ArrowDownCircle size={22} /> {T.giveCash}
          </button>
        )}
      </div>

      {error && <p className="text-sm text-red-400">{error}</p>}

      {/* 3) BACHA HUA CASH — blue, bara number */}
      <button
        type="button"
        onClick={() => historyRef.current?.scrollIntoView({ behavior: 'smooth' })}
        className="w-full rounded-3xl bg-gradient-to-br from-sky-500 to-blue-700 p-6 text-center shadow-lg active:scale-[0.99]"
      >
        <Wallet size={44} className="mx-auto text-white" />
        <p className="mt-2 text-lg font-semibold text-sky-100">{isAdmin ? T.inHand : T.balance}</p>
        <p className="mt-1 text-5xl font-extrabold tabular-nums text-white" dir="ltr">
          {loading ? '…' : formatCurrency(balance)}
        </p>
        {balance < 0 && <p className="mt-2 text-sm font-semibold text-amber-200">{T.negative}</p>}
        {isAdmin && (
          <p className="mt-3 text-sm text-sky-100" dir="ltr">
            {T.totalIn}: {formatCurrency(totalIn)} &nbsp;•&nbsp; {T.totalOut}: {formatCurrency(totalOut)}
          </p>
        )}
      </button>

      {/* 1) MILA + 2) KHARCHA — sirf supervisor / field worker ko */}
      {!isAdmin && (
        <div className="grid grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => setModal('in')}
            className="flex min-h-[170px] flex-col items-center justify-center gap-2 rounded-3xl bg-gradient-to-br from-emerald-500 to-green-700 p-4 text-white shadow-lg active:scale-95"
          >
            <ArrowDownCircle size={64} />
            <span className="text-3xl font-extrabold">{T.received}</span>
            <span className="text-center text-xs text-emerald-100">{T.receivedHelp}</span>
          </button>
          <button
            type="button"
            onClick={() => setModal('out')}
            className="flex min-h-[170px] flex-col items-center justify-center gap-2 rounded-3xl bg-gradient-to-br from-rose-500 to-orange-600 p-4 text-white shadow-lg active:scale-95"
          >
            <ArrowUpCircle size={64} />
            <span className="text-3xl font-extrabold">{T.spent}</span>
            <span className="text-center text-xs text-orange-100">{T.spentHelp}</span>
          </button>
        </div>
      )}

      {/* Admin: banday ka filter + har bande ka balance */}
      {isAdmin && peopleMap.length > 0 && (
        <div className="space-y-3">
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-400">{T.person}</label>
          <select
            value={personFilter}
            onChange={(e) => setPersonFilter(e.target.value)}
            className="w-full rounded-xl border border-white/10 bg-white/[0.06] px-4 py-3 text-lg text-slate-100"
          >
            <option value="all" className="text-black">{T.everyone}</option>
            {peopleMap.map((p) => (
              <option key={p.id} value={p.id} className="text-black">{p.name}</option>
            ))}
          </select>
          {personFilter === 'all' && (
            <div className="grid grid-cols-2 gap-3">
              {peopleMap.map((p) => {
                const b = sumBy(p.rows, 'in') - sumBy(p.rows, 'out');
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPersonFilter(p.id)}
                    className="rounded-2xl border border-white/10 bg-white/[0.055] p-3 text-start"
                  >
                    <p className="truncate text-sm text-slate-300">{p.name}</p>
                    <p className={`text-xl font-bold tabular-nums ${b < 0 ? 'text-rose-300' : 'text-sky-300'}`} dir="ltr">
                      {formatCurrency(b)}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* History */}
      <div ref={historyRef} className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-400">{T.history}</h2>
        {loading ? (
          <div className="flex justify-center py-10"><Loader2 className="animate-spin text-amber-400" /></div>
        ) : visible.length === 0 ? (
          <p className="py-8 text-center text-slate-400">{T.empty}</p>
        ) : (
          visible.map((e) => (
            <EntryCard key={e.id} entry={e} isAdmin={isAdmin} projects={projects} projectsLoading={projectsLoading} T={T} onChanged={load} />
          ))
        )}
      </div>

      {modal && (
        <EntryModal
          kind={modal}
          T={T}
          people={isAdmin ? people : []}
          pickPerson={isAdmin}
          projects={projects}
          projectsLoading={projectsLoading}
          onClose={() => setModal(null)}
          onSaved={() => { setModal(null); void load(); }}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Ek entry ka card                                                    */
/* ------------------------------------------------------------------ */
function EntryCard({
  entry, isAdmin, projects, projectsLoading, T, onChanged,
}: {
  entry: Entry;
  isAdmin: boolean;
  projects: ProjectOption[];
  projectsLoading: boolean;
  T: typeof TEXT.en;
  onChanged: () => void;
}) {
  const [photoUrl, setPhotoUrl] = useState('');
  const [audioUrl, setAudioUrl] = useState('');
  const [note, setNote] = useState(entry.admin_note);
  const [busy, setBusy] = useState(false);
  const [verifyErr, setVerifyErr] = useState('');
  const isIn = entry.kind === 'in';

  useEffect(() => {
    let active = true;
    const paths = [entry.photo_path, entry.audio_path].filter(Boolean);
    if (paths.length === 0) return;
    resolveStoredUrls(paths, 'documents')
      .then((map) => {
        if (!active) return;
        setPhotoUrl(entry.photo_path ? map[entry.photo_path] ?? '' : '');
        setAudioUrl(entry.audio_path ? map[entry.audio_path] ?? '' : '');
      })
      .catch(() => {});
    return () => { active = false; };
  }, [entry.photo_path, entry.audio_path]);

  const update = async (patch: Partial<Entry>) => {
    setBusy(true);
    await supabase.from('petty_cash_entries').update(patch).eq('id', entry.id);
    setBusy(false);
    onChanged();
  };

  const remove = async () => {
    if (!window.confirm(T.confirmDelete)) return;
    setBusy(true);
    await supabase.from('petty_cash_entries').delete().eq('id', entry.id);
    await Promise.all([entry.photo_path, entry.audio_path].filter(Boolean).map((p) => deleteFromR2(p).catch(() => {})));
    setBusy(false);
    onChanged();
  };

  const verifyAndAdd = async () => {
    if (entry.expense_id) return;
    setBusy(true);
    setVerifyErr('');
    const { data, error: err } = await supabase
      .from('expenses')
      .insert({
        expense_date: entry.entry_date || todayIso(),
        category: 'site_expenses',
        amount: entry.amount,
        currency: 'AED',
        description: entry.description || `Petty cash – ${entry.user_name}`,
        payee: entry.user_name,
      })
      .select('id')
      .maybeSingle();
    if (err || !data) {
      setBusy(false);
      setVerifyErr(T.errVerify);
      return;
    }
    // Project-linked spend also lands in project_expenses so it counts in
    // that project's breakdown as well as the main Expenses total.
    if (entry.project_id) {
      await supabase.from('project_expenses').insert({
        project_id: entry.project_id,
        expense_date: entry.entry_date || todayIso(),
        category: 'site_expenses',
        amount: entry.amount,
        currency: 'AED',
        payee: entry.user_name,
        notes: entry.description || `Petty cash – ${entry.user_name}`,
        items: [],
      });
    }
    await supabase.from('petty_cash_entries').update({ expense_id: data.id, reviewed: true }).eq('id', entry.id);
    setBusy(false);
    onChanged();
  };

  const projectName = (id: string | null) => projects.find((p) => p.id === id)?.name || '';

  return (
    <div className={`rounded-2xl border p-4 ${isIn ? 'border-emerald-400/25 bg-emerald-500/[0.07]' : 'border-rose-400/25 bg-rose-500/[0.07]'}`}>
      <div className="flex items-center gap-3">
        {isIn ? <ArrowDownCircle size={32} className="text-emerald-300" /> : <ArrowUpCircle size={32} className="text-rose-300" />}
        <div className="min-w-0 flex-1">
          <p className={`text-2xl font-extrabold tabular-nums ${isIn ? 'text-emerald-300' : 'text-rose-300'}`} dir="ltr">
            {isIn ? '+' : '−'} {formatCurrency(entry.amount)}
          </p>
          <p className="text-xs text-slate-400" dir="ltr">
            {isAdmin && entry.user_name ? `${entry.user_name} • ` : ''}{formatDay(entry.entry_date)} • {formatWhen(entry.created_at)}
          </p>
        </div>
        {entry.reviewed && <CheckCircle2 size={22} className="text-sky-300" aria-label={T.reviewed} />}
      </div>

      {entry.description && <p className="mt-2 text-base text-slate-200">{entry.description}</p>}
      {!isAdmin && entry.project_id && projectName(entry.project_id) && (
        <p className="mt-1 text-sm font-semibold text-sky-300">{T.projectLabel}: {projectName(entry.project_id)}</p>
      )}

      {photoUrl && (
        <a href={photoUrl} target="_blank" rel="noreferrer" className="mt-3 block">
          <img src={photoUrl} alt="" className="max-h-56 w-full rounded-xl object-cover" />
        </a>
      )}
      {audioUrl && (
        <div className="mt-3">
          <AudioProofPlayer url={audioUrl} mime={entry.audio_mime} name={entry.audio_name} />
        </div>
      )}

      {!isAdmin && entry.admin_note && (
        <p className="mt-3 rounded-xl bg-white/[0.06] p-3 text-sm text-slate-200">{T.note}: {entry.admin_note}</p>
      )}

      {isAdmin && (
        <div className="mt-3 space-y-2">
          {verifyErr && <p className="text-sm text-red-400">{verifyErr}</p>}
          {!isIn && (
            <div className="space-y-2">
              <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3">
                <p className="mb-2 text-base font-semibold text-slate-200">{T.projectLabel}</p>
                <ProjectSelect
                  options={projects}
                  value={entry.project_id ?? ''}
                  loading={projectsLoading}
                  labels={projLabels(T)}
                  onChange={(id) => void update({ project_id: id || null })}
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {entry.expense_id ? (
                  <span className="inline-flex items-center gap-2 rounded-xl bg-emerald-500/15 px-3 py-2.5 text-sm font-bold text-emerald-300">
                    <BadgeCheck size={18} /> {T.addedToExpenses}
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void verifyAndAdd()}
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-500/20 px-3 py-2.5 text-base font-bold text-emerald-200 disabled:opacity-50"
                  >
                    {busy ? <Loader2 size={16} className="animate-spin" /> : <BadgeCheck size={18} />}
                    {busy ? T.verifying : T.verifyAdd}
                  </button>
                )}
              </div>
            </div>
          )}
          <div className="flex gap-2">
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={T.note}
              className="min-w-0 flex-1 rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2 text-sm text-slate-100"
            />
            <button
              type="button"
              disabled={busy || note === entry.admin_note}
              onClick={() => void update({ admin_note: note })}
              className="rounded-xl bg-white/10 px-3 text-sm font-semibold text-slate-100 disabled:opacity-40"
            >
              {T.saveNote}
            </button>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void update({ reviewed: !entry.reviewed })}
              className="inline-flex items-center gap-2 rounded-xl bg-sky-500/20 px-3 py-2 text-sm font-semibold text-sky-200"
            >
              <CheckCircle2 size={16} /> {entry.reviewed ? T.reviewed : T.markSeen}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void remove()}
              className="inline-flex items-center gap-2 rounded-xl bg-red-500/15 px-3 py-2 text-sm font-semibold text-red-300"
            >
              <Trash2 size={16} /> {T.remove}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Mila / Kharcha / Give Cash ka form (bara, readable)                 */
/* ------------------------------------------------------------------ */
function EntryModal({
  kind, T, people, pickPerson, projects, projectsLoading, onClose, onSaved,
}: {
  kind: 'in' | 'out';
  T: typeof TEXT.en;
  people: Person[];
  pickPerson: boolean;
  projects: ProjectOption[];
  projectsLoading: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { user } = useAuth();
  const isOut = kind === 'out';
  const [personId, setPersonId] = useState('');
  const [entryDate, setEntryDate] = useState(todayIso());
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [projectId, setProjectId] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState('');
  const [audio, setAudio] = useState<File | null>(null);
  const [audioMime, setAudioMime] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!photo) { setPhotoPreview(''); return; }
    const url = URL.createObjectURL(photo);
    setPhotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const pickPhoto = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setError('');
    setPhoto(await compressImage(file));
  };

  const save = async () => {
    if (!user) return;
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) { setError(T.errAmount); return; }
    if (pickPerson && !personId) { setError(T.errPerson); return; }

    const target = pickPerson ? people.find((p) => p.id === personId) : null;

    setSaving(true);
    setError('');
    let photoPath = '';
    let audioPath = '';
    try {
      if (photo) photoPath = await uploadToR2('voice', target ? target.id : user.id, photo);
      if (audio) audioPath = await uploadToR2('voice', target ? target.id : user.id, audio);

      const { error: err } = await supabase.from('petty_cash_entries').insert({
        user_id: target ? target.id : user.id,
        user_name: target ? (target.display_name || '—') : (user.display_name || user.username),
        kind,
        amount: value,
        entry_date: entryDate || todayIso(),
        description,
        project_id: projectId || null,
        photo_path: photoPath,
        audio_path: audioPath,
        audio_name: audio?.name ?? '',
        audio_mime: audioMime || audio?.type || '',
      });
      if (err) throw err;
      onSaved();
    } catch {
      // Agar save fail ho to upload ki hui files saaf kar do.
      await Promise.all([photoPath, audioPath].filter(Boolean).map((p) => deleteFromR2(p).catch(() => {})));
      setError(T.errSave);
      setSaving(false);
    }
  };

  const color = isOut
    ? 'from-rose-500 to-orange-600'
    : 'from-emerald-500 to-green-700';

  return (
    <Modal
      open
      onClose={saving ? () => {} : onClose}
      title={pickPerson ? T.giveCash : isOut ? T.spent : T.received}
      size="sm"
      footer={
        <div className="flex w-full gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="flex-1 rounded-2xl border border-white/10 bg-white/[0.06] py-4 text-xl font-bold text-slate-200 disabled:opacity-50"
          >
            <X size={20} className="me-1 inline" /> {T.cancel}
          </button>
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving}
            className={`flex-[2] rounded-2xl bg-gradient-to-br ${color} py-4 text-xl font-extrabold text-white disabled:opacity-60`}
          >
            {saving ? <><Loader2 size={20} className="me-1 inline animate-spin" /> {T.saving}</> : T.save}
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        {/* Admin: person picker + confirm for Give Cash */}
        {pickPerson && (
          <div>
            <p className="mb-2 text-lg font-semibold text-slate-200">{T.giveCashTo}</p>
            <select
              value={personId}
              onChange={(e) => { setPersonId(e.target.value); setError(''); }}
              className="w-full rounded-2xl border border-white/10 bg-white/[0.06] px-4 py-3.5 text-lg font-semibold text-slate-100"
            >
              <option value="" className="text-black">—</option>
              {people.map((p) => (
                <option key={p.id} value={p.id} className="text-black">{p.display_name || p.id}</option>
              ))}
            </select>
            {personId && (
              <p className="mt-2 rounded-xl bg-emerald-500/10 px-4 py-2.5 text-base font-semibold text-emerald-200">
                {T.giveCashConfirm.replace('{name}', people.find((p) => p.id === personId)?.display_name || '')}
              </p>
            )}
          </div>
        )}

        {/* Amount */}
        <div>
          <p className="mb-2 text-lg font-semibold text-slate-200">{T.amount}</p>
          <input
            type="number"
            inputMode="decimal"
            min="0"
            value={amount}
            onChange={(e) => { setAmount(e.target.value); setError(''); }}
            placeholder="0"
            dir="ltr"
            className="w-full rounded-2xl border border-white/10 bg-white/[0.06] px-4 py-4 text-center text-4xl font-extrabold tabular-nums text-slate-100"
          />
          <div className="mt-2 grid grid-cols-4 gap-2">
            {QUICK_AMOUNTS.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setAmount(String(n))}
                className="rounded-xl border border-white/10 bg-white/[0.06] py-2.5 text-lg font-bold text-slate-100 active:scale-95"
              >
                {n}
              </button>
            ))}
          </div>
        </div>

        {/* Date */}
        <div>
          <p className="mb-2 text-lg font-semibold text-slate-200">{T.date}</p>
          <input
            type="date"
            value={entryDate}
            max={todayIso()}
            onChange={(e) => setEntryDate(e.target.value)}
            dir="ltr"
            className="w-full rounded-2xl border border-white/10 bg-white/[0.06] px-4 py-3.5 text-lg font-semibold text-slate-100"
          />
        </div>

        {/* Description */}
        <div>
          <p className="mb-2 text-lg font-semibold text-slate-200">{T.description}</p>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            className="w-full rounded-2xl border border-white/10 bg-white/[0.06] px-4 py-3 text-lg text-slate-100"
          />
        </div>

        {/* Project: large touch-friendly picker with thumbnails */}
        <div>
          <p className="mb-2 text-lg font-semibold text-slate-200">{isOut ? T.project : T.projectLabel}</p>
          <ProjectSelect
            options={projects}
            value={projectId}
            loading={projectsLoading}
            labels={projLabels(T)}
            onChange={setProjectId}
          />
        </div>

        {/* Photo */}
        <div>
          <p className="mb-2 text-lg font-semibold text-slate-200">{isOut ? T.photoBill : T.photoOptional}</p>
          {photoPreview && <img src={photoPreview} alt="" className="mb-2 max-h-48 w-full rounded-xl object-cover" />}
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex w-full items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-amber-400/50 bg-amber-400/10 py-5 text-lg font-bold text-amber-200 active:scale-[0.99]"
          >
            <Camera size={30} /> {photo ? T.retake : T.takePhoto}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => { void pickPhoto(e.target.files); e.target.value = ''; }}
          />
        </div>

        {/* Voice */}
        <div>
          <p className="mb-2 text-lg font-semibold text-slate-200">{isOut ? T.voiceSpent : T.voiceOptional}</p>
          <VoiceRecorder
            file={audio}
            onRecorded={(f, mime) => { setAudio(f); setAudioMime(mime); setError(''); }}
            onClear={() => { setAudio(null); setAudioMime(''); }}
          />
        </div>

        {error && <p className="text-center text-lg font-semibold text-amber-300">{error}</p>}
      </div>
    </Modal>
  );
}
