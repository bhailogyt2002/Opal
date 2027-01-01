import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  MessageSquare,
  Pencil,
  Plus,
  Trash2,
  Truck,
  Upload,
  UserRound,
  X,
} from 'lucide-react';
import {
  supabase,
  type Project,
  type ProjectDelayLog,
  type DelayDirection,
  type VoiceProofSubject,
  type VoiceProofProjectOption,
  type VoiceProofEmployeeOption,
} from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/i18n';
import { deleteFromR2, resolveStoredUrls, uploadToR2 } from '@/lib/r2';
import { formatDateTime12, fromAmPmParts, toAmPmParts, type AmPmParts } from '@/lib/datetime';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import DateTimeField from '@/components/ui/DateTimeField';
import { Field, Input, Select, Textarea } from '@/components/ui/FormField';
import EmptyState from '@/components/ui/EmptyState';
import MediaPreview, { usePreviewUrls } from '@/components/ui/MediaPreview';
import AudioProofPlayer from '@/components/ui/AudioProofPlayer';
import VoiceRecorder from '@/components/ui/VoiceRecorder';

const ACCEPTED_AUDIO = '.opus,.ogg,.m4a,.mp3,.wav,.webm,audio/*';
const ACCEPTED_IMAGES = 'image/*';
const AUDIO_EXT = /\.(opus|ogg|m4a|mp3|wav|webm|aac|mp4)$/i;

type FormState = {
  direction: DelayDirection;
  subject: VoiceProofSubject;
  project_id: string;
  employee_id: string;
  supplier_name: string;
  message: AmPmParts;
  promised: AmPmParts;
  hasPromised: boolean;
  note: string;
};

const emptyForm = (): FormState => ({
  direction: 'sent',
  subject: 'supplier',
  project_id: '',
  employee_id: '',
  supplier_name: '',
  message: toAmPmParts(null),
  promised: toAmPmParts(null),
  hasPromised: false,
  note: '',
});

function extensionOf(path: string): string {
  const match = /\.([a-z0-9]+)(?:\?.*)?$/i.exec(path);
  return match ? match[1].toLowerCase() : '';
}

type Props = {
  /** Locks the log to one project (Project / Contract details tab). */
  project?: Project;
  /** Locks the log to one employee (Employee profile tab). */
  employee?: { id: string; name: string };
  /** Renders the heading and the All / Employees / Suppliers filters. */
  standalone?: boolean;
  projects?: VoiceProofProjectOption[];
  employees?: VoiceProofEmployeeOption[];
  showProjectPicker?: boolean;
  showEmployeePicker?: boolean;
  showSubjectFilter?: boolean;
};

export default function VoiceProofLog({
  project,
  employee,
  standalone = false,
  projects = [],
  employees = [],
  showProjectPicker = false,
  showEmployeePicker = false,
  showSubjectFilter = false,
}: Props) {
  const { user } = useAuth();
  const { t } = useI18n();
  const canManage = user?.role === 'admin';

  const [rows, setRows] = useState<ProjectDelayLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [audioUrls, setAudioUrls] = useState<Record<string, string>>({});
  const [imageUrls, setImageUrls] = useState<Record<string, string>>({});
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ProjectDelayLog | null>(null);
  const [removing, setRemoving] = useState<ProjectDelayLog | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [search, setSearch] = useState('');
  const [subjectFilter, setSubjectFilter] = useState<'all' | VoiceProofSubject>('all');
  const preview = usePreviewUrls();

  const projectNames = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of projects) map[p.id] = p.name;
    return map;
  }, [projects]);

  const employeeNames = useMemo(() => {
    const map: Record<string, string> = {};
    for (const e of employees) map[e.id] = e.name;
    return map;
  }, [employees]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    let query = supabase.from('project_delay_logs').select('*').order('logged_at', { ascending: false });
    if (project) query = query.eq('project_id', project.id);
    if (employee) query = query.eq('employee_id', employee.id);

    const { data, error: qerr } = await query;
    if (qerr) {
      setError(t('vp.errLoad'));
      setRows([]);
    } else {
      setRows((data ?? []) as ProjectDelayLog[]);
    }
    setLoading(false);
  }, [project, employee, t]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    let active = true;
    const audio = rows.map((r) => r.audio_path).filter(Boolean);
    const images = rows.flatMap((r) => r.image_paths).filter(Boolean);
    if (audio.length === 0 && images.length === 0) {
      setAudioUrls({});
      setImageUrls({});
      return;
    }
    Promise.all([
      audio.length > 0 ? resolveStoredUrls(audio, 'documents') : Promise.resolve({}),
      images.length > 0 ? resolveStoredUrls(images, 'documents') : Promise.resolve({}),
    ])
      .then(([audioMap, imageMap]) => {
        if (!active) return;
        setAudioUrls(audioMap);
        setImageUrls(imageMap);
      })
      .catch((err) => { console.error('Voice proof log: could not sign file URLs', err); });
    return () => { active = false; };
  }, [rows]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((row) => {
      if (subjectFilter !== 'all' && row.subject !== subjectFilter) return false;
      if (!q) return true;
      const projectName = row.project_id ? projectNames[row.project_id] ?? '' : '';
      const employeeName = row.employee_id ? employeeNames[row.employee_id] ?? '' : '';
      return [row.supplier_name, row.note, projectName, employeeName, row.created_by_name]
        .some((value) => (value ?? '').toLowerCase().includes(q));
    });
  }, [rows, search, subjectFilter, projectNames, employeeNames]);

  const counts = useMemo(() => ({
    sent: rows.filter((r) => r.direction === 'sent').length,
    received: rows.filter((r) => r.direction === 'received').length,
  }), [rows]);

  const openImage = (paths: string[], index: number) => {
    const items = paths
      .map((p) => imageUrls[p])
      .filter(Boolean)
      .map((url) => ({ url, type: 'image' as const, name: 'Proof' }));
    preview.openPreview(items, index);
  };

  const confirmDelete = async () => {
    if (!removing || !user) return;
    setDeleting(true);
    setActionError('');
    const { data, error: rpcError } = await supabase.rpc('fn_delay_log_delete', {
      p_admin_id: user.id,
      p_id: removing.id,
    });
    setDeleting(false);
    if (rpcError || !(data as { success?: boolean } | null)?.success) {
      setActionError(t('vp.errDelete'));
      setRemoving(null);
      return;
    }
    const paths = [removing.audio_path, ...removing.image_paths].filter(Boolean);
    await Promise.all(paths.map((p) => deleteFromR2(p).catch(() => {})));
    setRemoving(null);
    void load();
  };

  const defaultProjectId = project?.id ?? '';
  const defaultEmployeeId = employee?.id ?? '';

  if (loading) {
    return <div className="flex justify-center py-16"><div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" /></div>;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className={standalone ? 'text-2xl font-bold text-slate-100' : 'text-sm font-semibold text-slate-200'}>
            {t('vp.title')}
          </h2>
          <p className={standalone ? 'text-sm text-slate-400 mt-1' : 'text-xs text-slate-400 mt-0.5'}>
            {standalone ? t('vp.subtitle') : t('vp.subtitleShort')}
          </p>
        </div>
        <Button size="sm" icon={<Plus size={14} />} onClick={() => { setEditing(null); setActionError(''); setOpen(true); }}>
          {t('vp.add')}
        </Button>
      </div>

      {standalone && (
        <div className="space-y-3">
          <div className="relative">
            <MessageSquare size={16} className="absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('vp.searchPlaceholder')}
              className="ps-9"
            />
          </div>
          {showSubjectFilter && (
            <div className="flex flex-wrap gap-1.5">
              {([
                { id: 'all' as const, label: t('vp.filterAll') },
                { id: 'employee' as const, label: t('vp.filterEmployees') },
                { id: 'supplier' as const, label: t('vp.filterSuppliers') },
              ]).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSubjectFilter(opt.id)}
                  className={`min-h-[44px] rounded-xl px-4 text-xs font-semibold transition-colors ${
                    subjectFilter === opt.id
                      ? 'bg-amber-500 text-white shadow-sm'
                      : 'border border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {rows.length > 0 && (
        <div className="flex flex-wrap gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/30 bg-sky-500/15 px-3 py-1.5 font-semibold text-sky-300">
            <ArrowUpRight size={13} /> {t('vp.sent')} · {counts.sent}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1.5 font-semibold text-emerald-300">
            <ArrowDownLeft size={13} /> {t('vp.received')} · {counts.received}
          </span>
        </div>
      )}

      {error && <p className="text-sm text-red-400">{error}</p>}
      {actionError && <p className="text-sm text-red-400">{actionError}</p>}

      {visible.length === 0 ? (
        <EmptyState
          icon={MessageSquare}
          title={rows.length === 0 ? t('vp.empty') : t('vp.noMatch')}
          message={rows.length === 0 ? t('vp.emptyMsg') : t('vp.noMatchMsg')}
        />
      ) : (
        <div className="relative space-y-3">
          <span aria-hidden className="absolute inset-y-2 start-[15px] w-px bg-white/10" />
          {visible.map((row) => {
            const sent = row.direction === 'sent';
            const audioUrl = row.audio_path ? audioUrls[row.audio_path] : '';
            const subjectLabel = row.subject === 'employee'
              ? (row.employee_id ? employeeNames[row.employee_id] : '') || t('vp.employee')
              : row.supplier_name || t('vp.supplier');
            const projectLabel = row.project_id ? projectNames[row.project_id] : '';
            return (
              <div key={row.id} className="relative ps-9">
                <span
                  aria-hidden
                  className={`absolute start-0 top-5 grid h-8 w-8 place-items-center rounded-full border ${
                    sent
                      ? 'border-sky-400/40 bg-sky-500/20 text-sky-300'
                      : 'border-emerald-400/40 bg-emerald-500/20 text-emerald-300'
                  }`}
                >
                  {sent ? <ArrowUpRight size={15} /> : <ArrowDownLeft size={15} />}
                </span>

                <div
                  className={`glass bg-white/[0.055] rounded-2xl border shadow-sm p-4 space-y-3 ${
                    sent ? 'border-sky-400/25' : 'border-emerald-400/25'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${
                            sent
                              ? 'border-sky-400/30 bg-sky-500/15 text-sky-300'
                              : 'border-emerald-400/30 bg-emerald-500/15 text-emerald-300'
                          }`}
                        >
                          {sent ? <ArrowUpRight size={13} /> : <ArrowDownLeft size={13} />}
                          {sent ? t('vp.sentBadge') : t('vp.receivedBadge')}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${
                            row.subject === 'employee'
                              ? 'border-amber-400/30 bg-amber-500/15 text-amber-300'
                              : 'border-slate-400/25 bg-white/[0.06] text-slate-300'
                          }`}
                        >
                          {row.subject === 'employee' ? <UserRound size={13} /> : <Truck size={13} />}
                          {row.subject === 'employee' ? t('vp.employeeBadge') : t('vp.supplierBadge')}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-slate-100">{subjectLabel}</p>
                      {standalone && projectLabel && (
                        <p className="text-xs text-slate-400">{t('vp.project')}: {projectLabel}</p>
                      )}
                    </div>

                    {canManage && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => { setActionError(''); setEditing(row); setOpen(true); }}
                          title={t('vp.edit')}
                          className="grid h-11 w-11 place-items-center rounded-xl border border-white/10 bg-white/[0.04] text-slate-300 transition-colors hover:bg-white/10 hover:text-white active:scale-95 motion-reduce:transition-none"
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={() => { setActionError(''); setRemoving(row); }}
                          title={t('vp.delete')}
                          className="grid h-11 w-11 place-items-center rounded-xl border border-white/10 bg-white/[0.04] text-red-400 transition-colors hover:bg-red-500/15 active:scale-95 motion-reduce:transition-none"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
                    <span className="inline-flex items-center gap-1.5">
                      <MessageSquare size={13} /> {t('vp.messageAt')}:{' '}
                      <span className="text-slate-200">{formatDateTime12(row.message_at)}</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <CalendarClock size={13} /> {t('vp.promisedAt')}:{' '}
                      <span className="text-slate-200">{formatDateTime12(row.promised_at)}</span>
                    </span>
                  </div>

                  {row.note && <p className="whitespace-pre-wrap text-sm text-slate-200">{row.note}</p>}

                  {audioUrl && (
                    <AudioProofPlayer
                      url={audioUrl}
                      mime={row.audio_mime}
                      name={row.audio_name || t('vp.voiceNote')}
                      fallbackExt={extensionOf(row.audio_path)}
                    />
                  )}
                  {row.audio_path && !audioUrl && (
                    <p className="text-xs text-slate-400">{t('vp.audioLoading')}</p>
                  )}

                  {row.image_paths.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {row.image_paths.map((path, index) => (
                        <button
                          key={path}
                          type="button"
                          onClick={() => openImage(row.image_paths, index)}
                          className="h-16 w-16 overflow-hidden rounded-lg border border-white/10 bg-white/[0.04] transition-transform active:scale-95 motion-reduce:transition-none"
                        >
                          {imageUrls[path] ? <img src={imageUrls[path]} alt="" className="h-full w-full object-cover" /> : null}
                        </button>
                      ))}
                    </div>
                  )}

                  <p className="border-t border-white/10 pt-2 text-[11px] text-slate-500">
                    {t('vp.loggedAt')}: {formatDateTime12(row.logged_at)}
                    {row.created_by_name ? ` · ${row.created_by_name}` : ''}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {open && user && (
        <VoiceProofModal
          projectId={defaultProjectId}
          employeeId={defaultEmployeeId}
          projects={projects}
          employees={employees}
          showProjectPicker={showProjectPicker}
          showEmployeePicker={showEmployeePicker}
          adminId={user.id}
          authorName={user.display_name || user.username}
          editing={editing}
          onClose={() => { setOpen(false); setEditing(null); }}
          onSaved={() => { setOpen(false); setEditing(null); void load(); }}
        />
      )}

      {removing && (
        <Modal open onClose={() => setRemoving(null)} title={t('vp.delete')}
          footer={
            <>
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={() => setRemoving(null)}>{t('vp.cancel')}</Button>
                <Button variant="danger" onClick={confirmDelete} loading={deleting}>{t('vp.delete')}</Button>
              </div>
            </>
          }
        >
          <div className="space-y-4">
            <p className="text-sm text-slate-300">{t('vp.confirmDelete')}</p>
            <p className="text-xs text-slate-400">{t('vp.confirmDeleteHint')}</p>
          </div>
        </Modal>
      )}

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

function VoiceProofModal({
  projectId,
  employeeId,
  projects,
  employees,
  showProjectPicker,
  showEmployeePicker,
  adminId,
  authorName,
  editing,
  onClose,
  onSaved,
}: {
  projectId: string;
  employeeId: string;
  projects: VoiceProofProjectOption[];
  employees: VoiceProofEmployeeOption[];
  showProjectPicker: boolean;
  showEmployeePicker: boolean;
  adminId: string;
  authorName: string;
  editing: ProjectDelayLog | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const [form, setForm] = useState<FormState>(() => (editing ? {
    direction: editing.direction,
    subject: editing.subject,
    project_id: editing.project_id ?? '',
    employee_id: editing.employee_id ?? '',
    supplier_name: editing.supplier_name,
    message: toAmPmParts(editing.message_at),
    promised: toAmPmParts(editing.promised_at),
    hasPromised: Boolean(editing.promised_at),
    note: editing.note,
  } : {
    ...emptyForm(),
    project_id: projectId,
    employee_id: employeeId,
    subject: employeeId && !projectId ? 'employee' : 'supplier',
  }));
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioMime, setAudioMime] = useState('');
  const [removeExistingAudio, setRemoveExistingAudio] = useState(false);
  const [imageFiles, setImageFiles] = useState<File[]>([]);
  const [removedImages, setRemovedImages] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  const keptImages = (editing?.image_paths ?? []).filter((p) => !removedImages.includes(p));

  const save = async () => {
    setError('');
    const messageAt = fromAmPmParts(form.message);
    if (!messageAt) { setError(t('vp.errMessageAt')); return; }
    const promisedAt = form.hasPromised ? fromAmPmParts(form.promised) : null;
    if (form.hasPromised && !promisedAt) { setError(t('vp.errPromisedAt')); return; }
    if (form.subject === 'supplier' && !form.supplier_name.trim()) { setError(t('vp.errSupplier')); return; }
    if (form.subject === 'employee' && !form.employee_id) { setError(t('vp.errEmployee')); return; }
    if (!form.project_id && !form.employee_id) { setError(t('vp.errSubject')); return; }

    setSaving(true);
    let audioPath = removeExistingAudio ? '' : (editing?.audio_path ?? '');
    let audioName = removeExistingAudio ? '' : (editing?.audio_name ?? '');
    let audioMimeValue = removeExistingAudio ? '' : (editing?.audio_mime ?? '');
    const uploadedImages: string[] = [];
    let uploadedAudio = '';

    try {
      if (audioFile) {
        uploadedAudio = await uploadToR2('voice', form.project_id || form.employee_id, audioFile);
        audioPath = uploadedAudio;
        audioName = audioFile.name;
        audioMimeValue = audioMime || audioFile.type || '';
      }

      for (const file of imageFiles) {
        uploadedImages.push(await uploadToR2('voice', form.project_id || form.employee_id, file));
      }

      const imagePaths = [...keptImages, ...uploadedImages];
      const employeeId = form.subject === 'employee' ? (form.employee_id || null) : null;
      const supplierName = form.subject === 'supplier' ? form.supplier_name.trim() : '';

      if (editing) {
        const { data, error: rpcError } = await supabase.rpc('fn_delay_log_update', {
          p_admin_id: adminId,
          p_id: editing.id,
          p_direction: form.direction,
          p_supplier_name: supplierName,
          p_message_at: messageAt,
          p_promised_at: promisedAt,
          p_note: form.note.trim(),
          p_audio_path: audioPath,
          p_audio_name: audioName,
          p_audio_mime: audioMimeValue,
          p_image_paths: imagePaths,
          p_employee_id: employeeId,
          p_subject: form.subject,
        });
        const payload = data as { success?: boolean; reason?: string } | null;
        if (rpcError || !payload?.success) {
          const reason = payload?.reason;
          throw new Error(
            reason === 'not_admin' ? t('vp.errAdmin')
              : reason === 'not_found' ? t('vp.errNotFound')
                : reason === 'invalid_direction' ? t('vp.errDirection')
                  : reason === 'invalid_subject' ? t('vp.errSubject')
                    : rpcError?.message || t('vp.errSave'),
          );
        }
      } else {
        const { error: insertError } = await supabase.from('project_delay_logs').insert({
          project_id: form.project_id || null,
          direction: form.direction,
          subject: form.subject,
          employee_id: employeeId,
          supplier_name: supplierName,
          message_at: messageAt,
          promised_at: promisedAt,
          note: form.note.trim(),
          audio_path: audioPath,
          audio_name: audioName,
          audio_mime: audioMimeValue,
          image_paths: imagePaths,
          created_by_id: adminId,
          created_by_name: authorName,
        });
        if (insertError) throw new Error(insertError.message);
      }

      if (editing) {
        const dropped = [
          ...(removeExistingAudio && editing.audio_path ? [editing.audio_path] : []),
          ...removedImages,
          ...(uploadedAudio && editing.audio_path ? [editing.audio_path] : []),
        ];
        await Promise.all(dropped.map((p) => deleteFromR2(p).catch(() => {})));
      }

      onSaved();
    } catch (err) {
      if (uploadedAudio) await deleteFromR2(uploadedAudio).catch(() => {});
      await Promise.all(uploadedImages.map((p) => deleteFromR2(p).catch(() => {})));
      setError(err instanceof Error ? err.message : t('vp.errSave'));
    } finally {
      setSaving(false);
    }
  };

  const subjectLocked = !showProjectPicker && !showEmployeePicker;

  return (
    <Modal open onClose={onClose} title={editing ? t('vp.edit') : t('vp.add')} size="lg"
      footer={
        <>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>{t('vp.cancel')}</Button>
            <Button onClick={save} loading={saving}>{editing ? t('vp.save') : t('vp.add')}</Button>
          </div>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2 rounded-2xl border border-white/10 bg-white/[0.04] p-1.5">
          {(['sent', 'received'] as DelayDirection[]).map((dir) => {
            const active = form.direction === dir;
            const sent = dir === 'sent';
            return (
              <button
                key={dir}
                type="button"
                onClick={() => setForm({ ...form, direction: dir })}
                className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-3 text-xs font-bold transition-all ${
                  active
                    ? sent ? 'bg-sky-500 text-white shadow-sm' : 'bg-emerald-500 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {sent ? <ArrowUpRight size={14} /> : <ArrowDownLeft size={14} />}
                {sent ? t('vp.sent') : t('vp.received')}
              </button>
            );
          })}
        </div>

        {!subjectLocked && (
          <div className="grid grid-cols-2 gap-2 rounded-2xl border border-white/10 bg-white/[0.04] p-1.5">
            {(['supplier', 'employee'] as VoiceProofSubject[]).map((sub) => {
              const active = form.subject === sub;
              return (
                <button
                  key={sub}
                  type="button"
                  onClick={() => setForm({ ...form, subject: sub })}
                  className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-3 text-xs font-bold transition-all ${
                    active ? 'bg-amber-500 text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {sub === 'employee' ? <UserRound size={14} /> : <Truck size={14} />}
                  {sub === 'employee' ? t('vp.employee') : t('vp.supplier')}
                </button>
              );
            })}
          </div>
        )}

        {showProjectPicker && (
          <Field label={t('vp.project')}>
            <Select value={form.project_id} onChange={(e) => setForm({ ...form, project_id: e.target.value })}>
              <option value="">{t('vp.noProject')}</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          </Field>
        )}

        {showEmployeePicker && (
          <Field label={t('vp.employee')}>
            <Select
              value={form.employee_id}
              onChange={(e) => setForm({ ...form, employee_id: e.target.value, subject: e.target.value ? 'employee' : form.subject })}
            >
              <option value="">{t('vp.noEmployee')}</option>
              {employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </Select>
          </Field>
        )}

        {form.subject === 'supplier' && (
          <Field label={t('vp.supplierName')}>
            <Input
              value={form.supplier_name}
              onChange={(e) => setForm({ ...form, supplier_name: e.target.value })}
              placeholder={t('vp.supplierPlaceholder')}
            />
          </Field>
        )}

        <DateTimeField label={t('vp.messageAt')} value={form.message} onChange={(v) => setForm({ ...form, message: v })} />

        <div className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3">
          <label className="flex min-h-[44px] items-center gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={form.hasPromised}
              onChange={(e) => setForm({ ...form, hasPromised: e.target.checked })}
              className="h-5 w-5 accent-amber-500"
            />
            <span className="text-xs font-semibold text-slate-300">{t('vp.hasPromised')}</span>
          </label>
          {form.hasPromised && (
            <DateTimeField label={t('vp.promisedAt')} value={form.promised} onChange={(v) => setForm({ ...form, promised: v })} />
          )}
        </div>

        <Field label={t('vp.note')}>
          <Textarea rows={3} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
        </Field>

        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{t('vp.voiceNote')}</p>
          {editing?.audio_path && !removeExistingAudio && !audioFile && (
            <p className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-slate-300">
              <span className="truncate">{editing.audio_name || t('vp.voiceNote')}</span>
              <button
                type="button"
                onClick={() => setRemoveExistingAudio(true)}
                className="inline-flex flex-shrink-0 items-center gap-1 font-semibold text-red-300"
              >
                <X size={13} /> {t('vp.removeAudio')}
              </button>
            </p>
          )}
          <VoiceRecorder
            file={audioFile}
            onRecorded={(file, mime) => { setAudioFile(file); setAudioMime(mime); setRemoveExistingAudio(false); }}
            onClear={() => { setAudioFile(null); setAudioMime(''); }}
          />
          <button
            type="button"
            onClick={() => audioInputRef.current?.click()}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-dashed border-white/15 bg-white/[0.03] px-4 text-xs font-semibold text-slate-300 transition-colors hover:border-amber-400/50 hover:text-white active:scale-[0.99] motion-reduce:transition-none"
          >
            <Upload size={15} /> {t('vp.uploadAudio')}
          </button>
          <input
            ref={audioInputRef}
            type="file"
            accept={ACCEPTED_AUDIO}
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) { setAudioFile(file); setAudioMime(file.type || ''); setRemoveExistingAudio(false); }
              e.target.value = '';
            }}
          />
          <p className="text-[11px] text-slate-500">{t('vp.audioHint')}</p>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{t('vp.screenshots')}</p>
          {keptImages.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {keptImages.map((path) => (
                <span key={path} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1.5 text-[11px] text-slate-300">
                  {extensionOf(path).toUpperCase() || 'IMG'}
                  <button type="button" onClick={() => setRemovedImages((prev) => [...prev, path])} className="text-red-300">
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          )}
          {imageFiles.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {imageFiles.map((file, index) => (
                <span key={`${file.name}-${index}`} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1.5 text-[11px] text-slate-300">
                  <span className="max-w-[120px] truncate">{file.name}</span>
                  <button
                    type="button"
                    onClick={() => setImageFiles((prev) => prev.filter((_, i) => i !== index))}
                    className="text-red-300"
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          )}
          <button
            type="button"
            onClick={() => imageInputRef.current?.click()}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-dashed border-white/15 bg-white/[0.03] px-4 text-xs font-semibold text-slate-300 transition-colors hover:border-amber-400/50 hover:text-white active:scale-[0.99] motion-reduce:transition-none"
          >
            <Upload size={15} /> {t('vp.addScreenshots')}
          </button>
          <input
            ref={imageInputRef}
            type="file"
            accept={ACCEPTED_IMAGES}
            multiple
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []).filter((f) => !AUDIO_EXT.test(f.name));
              if (files.length > 0) setImageFiles((prev) => [...prev, ...files]);
              e.target.value = '';
            }}
          />
        </div>

        {error && (
          <p className="flex items-start gap-1.5 text-sm text-red-400">
            <AlertCircle size={15} className="mt-0.5 flex-shrink-0" /> {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
