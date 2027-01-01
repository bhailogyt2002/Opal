import { useEffect, useState, useCallback } from 'react';
import { Building2, Plus, Pencil, Trash2, MapPin, User, Calendar, Upload, X, Image as ImageIcon, Video, CheckCircle2, Clock, Eye, Share2, AlertCircle } from 'lucide-react';
import { supabase, type Project } from '@/lib/supabase';
import { formatCurrency, formatDate, todayStr } from '@/lib/format';
import { removeStoredFile, resolveStoredUrls, uploadToR2 } from '@/lib/r2';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import { Field, Input, Select, Textarea } from '@/components/ui/FormField';
import EmptyState from '@/components/ui/EmptyState';
import DateField from '@/components/ui/DateField';
import ProjectDetail from '@/pages/ProjectDetail';
import MediaPreview, { usePreviewUrls, type PreviewItem } from '@/components/ui/MediaPreview';
import { useI18n } from '@/i18n';

export default function Projects() {
  const { t } = useI18n();
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'completed'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Project | null>(null);
  const [saving, setSaving] = useState(false);
  const [galleryProject, setGalleryProject] = useState<Project | null>(null);
  const [uploadStatus, setUploadStatus] = useState('');
  const uploading = uploadStatus !== '';
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});
  const [videoUrls, setVideoUrls] = useState<Record<string, string>>({});
  const [tab, setTab] = useState<'photos' | 'videos'>('photos');
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);
  const [thumbnailUrls, setThumbnailUrls] = useState<Record<string, string>>({});
  const [loadError, setLoadError] = useState('');
  const { previewItems, previewIndex, setPreviewIndex, previewOpen, openPreview, closePreview } = usePreviewUrls();

  const [form, setForm] = useState({
    name: '', location: '', client_name: '', status: 'active' as 'active' | 'completed',
    start_date: todayStr(), end_date: '', description: '', budget: '', currency: 'AED',
  });
  const [saveError, setSaveError] = useState('');

  const loadProjects = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.from('projects').select('*').order('created_at', { ascending: false });
    if (error) {
      setLoadError(`Failed to load projects: ${error.message}`);
      setProjects([]);
      setLoading(false);
      return;
    }
    setLoadError('');
    setProjects(data || []);
    setLoading(false);

    const rows = data || [];
    const photoPaths = Array.from(new Set(rows.flatMap((p) => p.photos || [])));
    const videoPaths = Array.from(new Set(rows.flatMap((p) => p.videos || [])));
    const thumbPaths = Array.from(new Set(rows.map((p) => p.thumbnail).filter((v): v is string => Boolean(v))));

    const empty: Record<string, string> = {};
    const [pUrlMap, vUrlMap, thumbBaseMap] = await Promise.all([
      photoPaths.length ? resolveStoredUrls(photoPaths, 'project-photos') : Promise.resolve(empty),
      videoPaths.length ? resolveStoredUrls(videoPaths, 'project-videos') : Promise.resolve(empty),
      thumbPaths.length ? resolveStoredUrls(thumbPaths, 'documents') : Promise.resolve(empty),
    ]);
    const thumbMap: Record<string, string> = {};
    for (const p of rows) {
      if (p.thumbnail && thumbBaseMap[p.thumbnail]) thumbMap[p.id] = thumbBaseMap[p.thumbnail];
    }
    setPhotoUrls(pUrlMap);
    setVideoUrls(vUrlMap);
    setThumbnailUrls(thumbMap);
  }, []);

  useEffect(() => { loadProjects(); }, [loadProjects]);

  const openAdd = () => {
    setEditing(null);
    setSaveError('');
    setForm({ name: '', location: '', client_name: '', status: 'active', start_date: todayStr(), end_date: '', description: '', budget: '', currency: 'AED' });
    setModalOpen(true);
  };

  const openEdit = (p: Project) => {
    setEditing(p);
    setSaveError('');
    setForm({
      name: p.name, location: p.location, client_name: p.client_name, status: p.status,
      start_date: p.start_date || todayStr(), end_date: p.end_date || '', description: p.description,
      budget: String(p.budget), currency: p.currency,
    });
    setModalOpen(true);
  };

  const save = async () => {
    if (!form.name.trim()) return;
    setSaving(true);
    const payload = {
      name: form.name.trim(), location: form.location, client_name: form.client_name,
      status: form.status, start_date: form.start_date || null, end_date: form.end_date || null,
      description: form.description, budget: Number(form.budget) || 0, currency: form.currency,
    };
    if (editing) {
      const { error: uerr } = await supabase.from('projects').update(payload).eq('id', editing.id);
      if (uerr) { setSaveError(`Update failed: ${uerr.message}`); setSaving(false); return; }
    } else {
      const { error: ierr } = await supabase.from('projects').insert(payload);
      if (ierr) { setSaveError(`Add failed: ${ierr.message}`); setSaving(false); return; }
    }
    setSaving(false);
    setModalOpen(false);
    loadProjects();
  };

  const remove = async (id: string, photos: string[], videos: string[]) => {
    if (!confirm('Delete this project and all its media?')) return;
    await Promise.all([
      ...photos.map((path) => removeStoredFile(path, 'project-photos')),
      ...videos.map((path) => removeStoredFile(path, 'project-videos')),
    ]);
    await supabase.from('projects').delete().eq('id', id);
    loadProjects();
  };

  const uploadPhotos = async (files: File[]) => {
    if (!galleryProject || files.length === 0) return;
    const added: string[] = [];
    const failures: string[] = [];
    for (const [i, file] of files.entries()) {
      setUploadStatus(`Uploading photo ${i + 1} of ${files.length}...`);
      try {
        added.push(await uploadToR2('projects', galleryProject.id, file));
      } catch (err) {
        failures.push(`${file.name}: ${err instanceof Error ? err.message : 'upload failed'}`);
      }
    }
    if (added.length > 0) {
      const photos = [...(galleryProject.photos || []), ...added];
      const { error: dbErr } = await supabase.from('projects').update({ photos }).eq('id', galleryProject.id);
      if (dbErr) { setUploadStatus(''); alert(`Save failed: ${dbErr.message}`); return; }
      setGalleryProject({ ...galleryProject, photos });
    }
    setUploadStatus('');
    if (failures.length > 0) alert(`Some photos could not be uploaded:\n${failures.join('\n')}`);
    await loadProjects();
  };

  const deletePhoto = async (path: string) => {
    if (!galleryProject) return;
    await removeStoredFile(path, 'project-photos');
    const newPhotos = (galleryProject.photos || []).filter((p) => p !== path);
    await supabase.from('projects').update({ photos: newPhotos }).eq('id', galleryProject.id);
    loadProjects();
    setGalleryProject({ ...galleryProject, photos: newPhotos });
  };

  const uploadVideos = async (files: File[]) => {
    if (!galleryProject || files.length === 0) return;
    const added: string[] = [];
    const failures: string[] = [];
    for (const [i, file] of files.entries()) {
      setUploadStatus(`Preparing video ${i + 1} of ${files.length}...`);
      try {
        const key = await uploadToR2('projects', galleryProject.id, file, (fraction) => {
          setUploadStatus(`Uploading video ${i + 1} of ${files.length}: ${Math.round(fraction * 100)}%`);
        });
        added.push(key);
      } catch (err) {
        failures.push(`${file.name}: ${err instanceof Error ? err.message : 'upload failed'}`);
      }
    }
    if (added.length > 0) {
      const videos = [...(galleryProject.videos || []), ...added];
      const { error: dbErr } = await supabase.from('projects').update({ videos }).eq('id', galleryProject.id);
      if (dbErr) { setUploadStatus(''); alert(`Save failed: ${dbErr.message}`); return; }
      setGalleryProject({ ...galleryProject, videos });
    }
    setUploadStatus('');
    if (failures.length > 0) alert(`Some videos could not be uploaded:\n${failures.join('\n')}`);
    await loadProjects();
  };

  const deleteVideo = async (path: string) => {
    if (!galleryProject) return;
    await removeStoredFile(path, 'project-videos');
    const newVideos = (galleryProject.videos || []).filter((v) => v !== path);
    await supabase.from('projects').update({ videos: newVideos }).eq('id', galleryProject.id);
    loadProjects();
    setGalleryProject({ ...galleryProject, videos: newVideos });
  };

  const filtered = projects.filter((p) => statusFilter === 'all' || p.status === statusFilter);

  const shareUrl = async (url: string) => {
    const shareData: ShareData = { title: 'Project media', text: 'Check out this project media', url };
    if (navigator.share) { try { await navigator.share(shareData); } catch { /* cancelled */ } }
    else if (navigator.clipboard) { await navigator.clipboard.writeText(url); alert('Link copied to clipboard!'); }
    else { window.open(`https://wa.me/?text=${encodeURIComponent(url)}`, '_blank'); }
  };

  if (selectedProject) {
    return <ProjectDetail project={selectedProject} onBack={() => { setSelectedProject(null); loadProjects(); }} onProjectUpdate={loadProjects} />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-100">{t('proj.title')}</h1>
          <p className="text-slate-400 text-sm mt-1">{t('proj.subtitle')}</p>
        </div>
        <div className="flex gap-2">
          <div className="flex rounded-xl bg-white/[0.06] p-1">
            {(['all', 'active', 'completed'] as const).map((s) => (
              <button key={s} onClick={() => setStatusFilter(s)} className={`px-3 py-1.5 text-xs font-medium rounded-lg capitalize transition-all ${statusFilter === s ? 'bg-white/[0.055] text-slate-100 shadow-sm' : 'text-slate-400'}`}>
                {s === 'all' ? t('proj.all') : s === 'active' ? t('proj.active') : t('proj.completed')}
              </button>
            ))}
          </div>
          <Button icon={<Plus size={16} />} onClick={openAdd}>{t('proj.addProject')}</Button>
        </div>
      </div>

      {loadError && (
        <div className="flex items-center gap-2 p-3 rounded-xl bg-red-500/10 text-red-400 text-sm">
          <AlertCircle size={16} className="flex-shrink-0" /> {loadError}
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-20"><div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" /></div>
      ) : filtered.length === 0 ? (
        <EmptyState icon={Building2} title={t('proj.noProjects')} message={t('proj.noProjectsMsg')} />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filtered.map((p) => {
            const coverUrl = thumbnailUrls[p.id] || ((p.photos || [])[0] ? photoUrls[(p.photos || [])[0]] : null);
            return (
              <div key={p.id} className="glass bg-white/[0.055] rounded-2xl shadow-sm border border-white/10 overflow-hidden hover:shadow-md transition-shadow">
                <div className="relative h-44 bg-white/[0.06] cursor-pointer" onClick={() => { if (coverUrl) { const items: PreviewItem[] = []; if (thumbnailUrls[p.id]) items.push({ url: thumbnailUrls[p.id], type: 'image', name: p.name }); for (const path of (p.photos || [])) { if (photoUrls[path]) items.push({ url: photoUrls[path], type: 'image' }); } openPreview(items, 0); } else { setSelectedProject(p); } }}>
                  {coverUrl ? (
                    <img src={coverUrl} alt={p.name} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <ImageIcon size={32} className="text-slate-400" />
                    </div>
                  )}
                  <span className={`absolute top-3 right-3 px-2.5 py-1 text-xs font-medium rounded-full flex items-center gap-1 ${p.status === 'active' ? 'bg-emerald-500 text-white' : 'bg-slate-700 text-white'}`}>
                    {p.status === 'active' ? <Clock size={11} /> : <CheckCircle2 size={11} />}
                    {p.status === 'active' ? t('proj.active') : t('proj.completed')}
                  </span>
                  {(p.videos || []).length > 0 && (
                    <span className="absolute top-3 left-3 px-2.5 py-1 text-xs font-medium rounded-full bg-black/70 text-white flex items-center gap-1">
                      <Video size={11} /> {(p.videos || []).length}
                    </span>
                  )}
                </div>
                <div className="p-5">
                  <h3 className="font-bold text-slate-100 text-lg cursor-pointer hover:text-amber-300 transition-colors" onClick={() => setSelectedProject(p)}>{p.name}</h3>
                  <div className="mt-2 space-y-1.5 text-sm text-slate-400">
                    <div className="flex items-center gap-2"><MapPin size={14} className="text-slate-400" /> {p.location || t('proj.locationNotSet')}</div>
                    <div className="flex items-center gap-2"><User size={14} className="text-slate-400" /> {p.client_name || t('proj.noClient')}</div>
                    <div className="flex items-center gap-2"><Calendar size={14} className="text-slate-400" /> {formatDate(p.start_date)} {p.end_date && `→ ${formatDate(p.end_date)}`}</div>
                  </div>
                  {p.budget > 0 && <p className="text-sm font-semibold text-slate-200 mt-2">{formatCurrency(p.budget, p.currency)}</p>}
                  <div className="flex items-center gap-2 mt-4 pt-4 border-t border-white/10">
                    <Button size="sm" variant="primary" onClick={() => setSelectedProject(p)}>
                      {t('proj.viewDetails')}
                    </Button>
                    <Button size="sm" variant="secondary" icon={<ImageIcon size={14} />} onClick={() => { setGalleryProject(p); setTab('photos'); }}>
                      {t('proj.media')} ({(p.photos || []).length + (p.videos || []).length})
                    </Button>
                    <Button size="sm" variant="ghost" icon={<Pencil size={14} />} onClick={() => openEdit(p)}>{t('proj.edit')}</Button>
                    <button onClick={() => remove(p.id, p.photos || [], p.videos || [])} className="ml-auto p-2 rounded-lg text-red-400 hover:bg-red-500/15 transition-colors">
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? t('proj.editProject') : t('proj.addProject')} size="lg"
        footer={
          <>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
              <Button onClick={save} loading={saving}>{editing ? 'Update' : 'Add Project'}</Button>
            </div>
          </>
        }
      >
        <div className="space-y-4">
          {saveError && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-red-500/10 text-red-400 text-sm">
              <AlertCircle size={16} /> {saveError}
            </div>
          )}
          <Field label={t('proj.projectName')}><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={t('proj.projectNamePlaceholder')} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('proj.location')}><Input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder={t('proj.locationPlaceholder')} /></Field>
            <Field label={t('proj.clientName')}><Input value={form.client_name} onChange={(e) => setForm({ ...form, client_name: e.target.value })} placeholder={t('proj.clientNamePlaceholder')} /></Field>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Field label={t('proj.status')}>
              <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as 'active' | 'completed' })}>
                <option value="active">{t('proj.active')}</option>
                <option value="completed">{t('proj.completed')}</option>
              </Select>
            </Field>
            <Field label={t('proj.startDate')}><DateField value={form.start_date} onChange={(v) => setForm({ ...form, start_date: v })} /></Field>
            <Field label={t('proj.endDate')}><DateField value={form.end_date} onChange={(v) => setForm({ ...form, end_date: v })} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Budget"><Input type="number" value={form.budget} onChange={(e) => setForm({ ...form, budget: e.target.value })} placeholder="0" /></Field>
            <Field label="Currency">
              <Select value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
                <option value="AED">AED</option>
              </Select>
            </Field>
          </div>
          <Field label="Description"><Textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Project description..." /></Field>
        </div>
      </Modal>

      <Modal
        open={!!galleryProject}
        onClose={() => setGalleryProject(null)}
        title={`Media - ${galleryProject?.name || ''}`}
        size="xl"
        footer={
          <div className="flex justify-end">
            <Button variant="secondary" onClick={() => setGalleryProject(null)}>{t('ui.close')}</Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="flex rounded-xl bg-white/[0.06] p-1 w-fit">
            <button onClick={() => setTab('photos')} className={`px-4 py-1.5 text-xs font-medium rounded-lg flex items-center gap-1.5 transition-all ${tab === 'photos' ? 'bg-white/[0.055] text-slate-100 shadow-sm' : 'text-slate-400'}`}>
              <ImageIcon size={13} /> Photos ({(galleryProject?.photos || []).length})
            </button>
            <button onClick={() => setTab('videos')} className={`px-4 py-1.5 text-xs font-medium rounded-lg flex items-center gap-1.5 transition-all ${tab === 'videos' ? 'bg-white/[0.055] text-slate-100 shadow-sm' : 'text-slate-400'}`}>
              <Video size={13} /> Videos ({(galleryProject?.videos || []).length})
            </button>
          </div>

          {tab === 'photos' ? (
            <>
              <label className="flex flex-col items-center justify-center gap-2 p-6 rounded-xl border-2 border-dashed border-white/10 hover:border-amber-400 hover:bg-amber-400/15 cursor-pointer transition-all">
                <Upload size={22} className="text-slate-400" />
                <span className="text-sm font-medium text-slate-400">Select one or more photos</span>
                <input type="file" className="hidden" accept="image/*" multiple onChange={(e) => { const files = Array.from(e.target.files ?? []); if (files.length > 0) uploadPhotos(files); e.target.value = ''; }} />
              </label>
              {uploading && <p className="text-xs text-amber-300 text-center">{uploadStatus}</p>}
              {(galleryProject?.photos || []).length === 0 ? (
                <p className="text-sm text-slate-400 text-center py-4">No photos yet. Upload images of the project site and ongoing work.</p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {(galleryProject?.photos || []).map((path, i) => (
                    <div key={path} className="relative group rounded-xl overflow-hidden">
                      <img src={photoUrls[path]} alt="Project" className="w-full h-32 object-cover cursor-pointer hover:opacity-90 transition-opacity" onClick={() => {
                        const items: PreviewItem[] = (galleryProject?.photos || []).filter(p => photoUrls[p]).map(p => ({ url: photoUrls[p], type: 'image' as const }));
                        openPreview(items, i);
                      }} />
                      <div className="absolute bottom-2 left-2 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button onClick={(ev) => { ev.stopPropagation(); const items: PreviewItem[] = (galleryProject?.photos || []).filter(p => photoUrls[p]).map(p => ({ url: photoUrls[p], type: 'image' as const })); openPreview(items, i); }} className="p-1.5 rounded-lg bg-black/60 text-white hover:bg-black/80" title="View"><Eye size={14} /></button>
                        <button onClick={(ev) => { ev.stopPropagation(); shareUrl(photoUrls[path]); }} className="p-1.5 rounded-lg bg-black/60 text-white hover:bg-black/80" title="Share"><Share2 size={14} /></button>
                      </div>
                      <button onClick={() => deletePhoto(path)} className="absolute top-2 right-2 p-1.5 rounded-lg bg-red-500 text-white opacity-0 group-hover:opacity-100 transition-opacity">
                        <X size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <>
              <label className="flex flex-col items-center justify-center gap-2 p-6 rounded-xl border-2 border-dashed border-white/10 hover:border-amber-400 hover:bg-amber-400/15 cursor-pointer transition-all">
                <Upload size={22} className="text-slate-400" />
                <span className="text-sm font-medium text-slate-400">Select one or more videos</span>
                <span className="text-xs text-slate-400">Uploaded at original quality, up to 5 GB each</span>
                <input type="file" className="hidden" accept="video/*,video/quicktime,.mov,.mp4,.m4v" multiple onChange={(e) => { const files = Array.from(e.target.files ?? []); if (files.length > 0) uploadVideos(files); e.target.value = ''; }} />
              </label>
              {uploading && <p className="text-xs text-amber-300 text-center">{uploadStatus}</p>}
              {(galleryProject?.videos || []).length === 0 ? (
                <p className="text-sm text-slate-400 text-center py-4">No videos yet. Upload videos of site progress and updates.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(galleryProject?.videos || []).map((path, i) => (
                    <div key={path} className="relative group rounded-xl overflow-hidden bg-slate-900/80">
                      <video src={videoUrls[path]} controls preload="metadata" className="w-full aspect-video object-contain bg-black" />
                      <div className="absolute top-2 left-2 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button onClick={() => { const items: PreviewItem[] = (galleryProject?.videos || []).filter(p => videoUrls[p]).map(p => ({ url: videoUrls[p], type: 'video' as const })); openPreview(items, i); }} className="p-1.5 rounded-lg bg-black/60 text-white hover:bg-black/80" title="Full screen"><Eye size={14} /></button>
                        <button onClick={() => shareUrl(videoUrls[path])} className="p-1.5 rounded-lg bg-black/60 text-white hover:bg-black/80" title="Share"><Share2 size={14} /></button>
                      </div>
                      <button onClick={() => deleteVideo(path)} className="absolute top-2 right-2 p-1.5 rounded-lg bg-red-500 text-white opacity-0 group-hover:opacity-100 transition-opacity z-10">
                        <X size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </Modal>

      <MediaPreview items={previewItems} index={previewIndex} setIndex={setPreviewIndex} open={previewOpen} onClose={closePreview} />
    </div>
  );
}
