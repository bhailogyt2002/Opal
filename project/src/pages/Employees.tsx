import { useEffect, useState, useCallback } from 'react';
import { Users, Plus, Search, Pencil, Trash2, FileText, Upload, Eye, Phone, Mail, Calendar, CalendarClock, UserCircle, Check, Loader2, MessageCircle, Info, AudioLines } from 'lucide-react';
import { supabase, type Employee, type EmployeeDocument, type EmployeeDocumentType } from '@/lib/supabase';
import { formatCurrency, formatDate, todayStr } from '@/lib/format';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import { Field, Input, Select, Textarea } from '@/components/ui/FormField';
import DateField from '@/components/ui/DateField';
import EmptyState from '@/components/ui/EmptyState';
import { workStateOn, type WorkState } from '@/lib/employeeAvailability';
import { removeStoredFile, resolveStoredUrls, uploadToR2 } from '@/lib/r2';
import { buildWhatsAppUrl } from '@/lib/whatsapp';
import VoiceProofLog from '@/components/projects/VoiceProofLog';
import { useI18n } from '@/i18n';
import ExpiryDatePicker from '@/components/ui/ExpiryDatePicker';
import { scanDocumentExpiry } from '@/lib/expiryScan';

const statusChip = (active: boolean) =>
  `flex-1 min-w-fit px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all duration-200 border ${
    active
      ? 'bg-amber-500 text-white border-amber-400 shadow-md shadow-amber-500/30'
      : 'bg-white/[0.04] text-slate-400 border-white/10 active:bg-white/10'
  }`;

type DocWithUrl = EmployeeDocument & { url?: string };

const STATUS_META: Record<WorkState, { labelKey: 'dash.active' | 'emp.onLeave' | 'dash.inactive'; badge: string; dot: string }> = {
  active: { labelKey: 'dash.active', badge: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25', dot: 'bg-emerald-400' },
  on_leave: { labelKey: 'emp.onLeave', badge: 'bg-amber-500/10 text-amber-300 border-amber-500/25', dot: 'bg-amber-400' },
  inactive: { labelKey: 'dash.inactive', badge: 'bg-white/[0.06] text-slate-400 border-white/10', dot: 'bg-slate-400' },
};

const attributeBox = 'rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 min-w-0';
const emptyForm = () => ({
  name: '', role: '', pay_type: 'daily', rate: '', phone: '', whatsapp_number: '', email: '', joining_date: todayStr(),
  overtime_rate: '', notes: '', profile_picture: '', status: 'active' as 'active' | 'inactive',
  inactive_date: '', leave_start_date: '', rejoin_date: '',
});

export default function Employees() {
  const { t } = useI18n();
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Employee | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [docsModalEmp, setDocsModalEmp] = useState<Employee | null>(null);
  const [proofsEmp, setProofsEmp] = useState<Employee | null>(null);
  const [docs, setDocs] = useState<DocWithUrl[]>([]);
  const [uploading, setUploading] = useState(false);
  const [docsLoading, setDocsLoading] = useState(false);
  const [docExpiries, setDocExpiries] = useState<Partial<Record<EmployeeDocumentType, string>>>({});
  const [savedFlash, setSavedFlash] = useState<string | null>(null);
  const [scanning, setScanning] = useState<{ docId: string; docType: EmployeeDocumentType } | null>(null);
  const [editingDocId, setEditingDocId] = useState<string | null>(null);

  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | WorkState>('all');
  const today = todayStr();

  const loadEmployees = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase.from('employees').select('*').order('created_at', { ascending: false });
    setEmployees(data || []);
    setLoading(false);

    const paths = (data || []).map((emp) => emp.profile_picture).filter(Boolean);
    if (paths.length === 0) return;
    const urlMap = await resolveStoredUrls(paths, 'documents');
    setPhotoUrls(urlMap);
  }, []);

  useEffect(() => { loadEmployees(); }, [loadEmployees]);

  const openAdd = () => {
    setEditing(null);
    setFormError('');
    setForm(emptyForm());
    setModalOpen(true);
  };

  const openEdit = (emp: Employee) => {
    setEditing(emp);
    setForm({
      name: emp.name, role: emp.role, pay_type: emp.pay_type, rate: String(emp.rate),
      phone: emp.phone, whatsapp_number: emp.whatsapp_number || '', email: emp.email, joining_date: emp.joining_date,
      overtime_rate: String(emp.overtime_rate), notes: emp.notes, profile_picture: emp.profile_picture || '',
      status: emp.status === 'inactive' ? 'inactive' : 'active',
      inactive_date: emp.inactive_date || '', leave_start_date: emp.leave_start_date || '', rejoin_date: emp.rejoin_date || '',
    });
    setFormError('');
    setModalOpen(true);
  };

  const uploadProfilePic = async (file: File) => {
    if (!editing) return;
    setUploadingPhoto(true);
    try {
      const filePath = await uploadToR2('employees', editing.id, file);
      const { error } = await supabase.from('employees').update({ profile_picture: filePath }).eq('id', editing.id);
      if (error) throw new Error(error.message);
      setForm({ ...form, profile_picture: filePath });
      loadEmployees();
    } catch (err) {
      alert(`Photo upload failed: ${err instanceof Error ? err.message : 'unknown error'}`);
    } finally {
      setUploadingPhoto(false);
    }
  };

  const removeProfilePic = async () => {
    if (!editing || !form.profile_picture) return;
    await removeStoredFile(form.profile_picture, 'documents');
    await supabase.from('employees').update({ profile_picture: '' }).eq('id', editing.id);
    setForm({ ...form, profile_picture: '' });
    loadEmployees();
  };

  const save = async () => {
    if (!form.name.trim()) return;
    if (form.rejoin_date && !form.leave_start_date) { setFormError('Set a leave start date before the return date.'); return; }
    if (form.leave_start_date && form.rejoin_date && form.rejoin_date <= form.leave_start_date) { setFormError('The return date must be after the leave start date.'); return; }
    setFormError('');
    setSaving(true);
    const payload = {
      name: form.name.trim(), role: form.role.trim(), pay_type: form.pay_type,
      rate: Number(form.rate) || 0, phone: form.phone, email: form.email,
      joining_date: form.joining_date, overtime_rate: Number(form.overtime_rate) || 0,
      notes: form.notes, profile_picture: form.profile_picture, status: form.status,
      whatsapp_number: form.whatsapp_number.trim() || null,
      inactive_date: form.inactive_date || null,
      leave_start_date: form.leave_start_date || null,
      rejoin_date: form.rejoin_date || null,
    };
    const { error } = editing
      ? await supabase.from('employees').update(payload).eq('id', editing.id)
      : await supabase.from('employees').insert(payload);
    setSaving(false);
    if (error) { setFormError('Could not save the employee. Please try again.'); return; }
    setModalOpen(false);
    loadEmployees();
  };

  const remove = async (id: string) => {
    if (!confirm('Delete this employee and all related records?')) return;
    await supabase.from('employees').delete().eq('id', id);
    loadEmployees();
  };

  const openDocs = async (emp: Employee) => {
    setDocsModalEmp(emp);
    setDocsLoading(true);
    const { data } = await supabase.from('employee_documents').select('*').eq('employee_id', emp.id).order('uploaded_at', { ascending: false });
    const docsWithUrls = (data || []).map((d: EmployeeDocument) => {
      const { data: pub } = supabase.storage.from('documents').getPublicUrl(d.file_path);
      return { ...d, url: pub.publicUrl };
    });
    setDocs(docsWithUrls);
    setDocsLoading(false);
  };

  const uploadDoc = async (file: File, docType: EmployeeDocumentType) => {
    if (!docsModalEmp) return;
    setUploading(true);
    const filePath = `${docsModalEmp.id}/${docType}/${Date.now()}-${file.name}`;
    const manualExpiry = docExpiries[docType] || null;
    await supabase.storage.from('documents').upload(filePath, file);
    const { data: inserted } = await supabase.from('employee_documents').insert({
      employee_id: docsModalEmp.id, doc_type: docType, file_name: file.name, file_path: filePath,
      expiry_date: manualExpiry,
    }).select().single();
    setUploading(false);
    setDocExpiries((prev) => ({ ...prev, [docType]: '' }));
    await openDocs(docsModalEmp);

    if (manualExpiry || !inserted) return;

    setScanning({ docId: inserted.id, docType });
    const result = await scanDocumentExpiry(filePath, 'documents');
    setScanning(null);
    if (!result.expiryDate) return;

    await supabase.from('employee_documents').update({ expiry_date: result.expiryDate }).eq('id', inserted.id);
    await openDocs(docsModalEmp);
    window.dispatchEvent(new CustomEvent('document-expiry-updated'));
  };

  const saveDocExpiry = async (doc: DocWithUrl, value: string) => {
    if (!docsModalEmp) return;
    const { error } = await supabase.from('employee_documents').update({ expiry_date: value || null }).eq('id', doc.id);
    if (error) return;
    setSavedFlash(doc.id);
    window.setTimeout(() => setSavedFlash((cur) => (cur === doc.id ? null : cur)), 1800);
    window.dispatchEvent(new CustomEvent('document-expiry-updated'));
  };

  const deleteDoc = async (doc: DocWithUrl) => {
    if (!confirm('Delete this document?')) return;
    if (editingDocId === doc.id) setEditingDocId(null);
    await supabase.storage.from('documents').remove([doc.file_path]);
    await supabase.from('employee_documents').delete().eq('id', doc.id);
    if (docsModalEmp) openDocs(docsModalEmp);
  };

  const closeDocs = () => {
    setDocsModalEmp(null);
    setDocs([]);
    setDocExpiries({});
    setSavedFlash(null);
    setScanning(null);
    setEditingDocId(null);
  };

  const filtered = employees.filter((e) => {
    const matchesSearch = e.name.toLowerCase().includes(search.toLowerCase()) || e.role.toLowerCase().includes(search.toLowerCase());
    const state = workStateOn(e, today);
    const matchesStatus = statusFilter === 'all' ? state !== 'inactive' : state === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const docTypeOptions: EmployeeDocumentType[] = ['visa', 'emirates_id', 'passport', 'labour_card', 'contract', 'other'];
  const docTypeLabels: Record<EmployeeDocumentType, string> = {    visa: t('doc.visa'),
    emirates_id: t('doc.emiratesId'),
    passport: t('doc.passport'),
    labour_card: t('doc.labourCard'),
    contract: t('doc.contract'),
    other: t('doc.other'),
    id: t('doc.id'),
  };

  return (
    <div className="space-y-6 pb-16 md:pb-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-100">{t('emp.title')}</h1>
          <p className="text-slate-400 text-sm mt-1">{t('emp.subtitle')}</p>
        </div>
        <div className="hidden sm:block">
          <Button icon={<Plus size={16} />} onClick={openAdd}>{t('emp.addEmployee')}</Button>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center gap-3 max-w-2xl">
        <div className="relative flex-1 max-w-sm">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input placeholder={t('emp.searchPlaceholder')} value={search} onChange={(e) => setSearch(e.target.value)} className="h-11 md:h-auto pl-9 rounded-full" />
        </div>
        <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as 'all' | WorkState)} className="hidden sm:block sm:w-44">
          <option value="all">{t('emp.allExceptInactive')}</option>
          <option value="active">{t('dash.active')}</option>
          <option value="on_leave">{t('emp.onLeave')}</option>
          <option value="inactive">{t('dash.inactive')}</option>
        </Select>
      </div>

      {/* Mobile filter chips (Stitch design) */}
      <div className="sm:hidden flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
        {([
          { v: 'all' as const, label: t('emp.allExceptInactive') },
          { v: 'active' as const, label: t('dash.active') },
          { v: 'on_leave' as const, label: t('emp.onLeave') },
          { v: 'inactive' as const, label: t('dash.inactive') },
        ]).map((opt) => (
          <button key={opt.v} onClick={() => setStatusFilter(opt.v)} className={statusChip(statusFilter === opt.v)}>
            {opt.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex justify-center py-20"><div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" /></div>
      ) : filtered.length === 0 ? (
        <EmptyState icon={Users} title={t('emp.noEmployees')} message={t('emp.noEmployeesMsg')} />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 md:gap-4">
          {filtered.map((emp) => {
            const photoUrl = emp.profile_picture ? photoUrls[emp.profile_picture] : null;
            const empStatus = workStateOn(emp, today);
            const statusMeta = STATUS_META[empStatus];
            const waHref = emp.whatsapp_number
              ? buildWhatsAppUrl(emp.whatsapp_number, `Hello ${emp.name}, `)
              : null;
            const payUnit = emp.pay_type === 'daily' ? t('emp.day') : t('emp.month');
            return (
              <div key={emp.id} className="glass bg-white/[0.055] rounded-2xl shadow-sm border border-white/10 p-4 md:p-5 hover:shadow-md transition-shadow">
                {/* Header: avatar, name, role, pay type, status */}
                <div className="flex items-start justify-between mb-4">
                  <div className="flex items-center gap-3 min-w-0">
                    {photoUrl ? (
                      <img src={photoUrl} alt={emp.name} className="w-12 h-12 rounded-xl object-cover flex-shrink-0 border border-white/10" />
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-blue-500 to-cyan-500 flex items-center justify-center text-white font-bold text-lg flex-shrink-0">
                        {emp.name.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <h3 className="font-bold text-slate-100 truncate">{emp.name}</h3>
                      <p className="text-sm text-slate-400 truncate">{emp.role || t('emp.noRole')}</p>
                      <span className={`inline-flex items-center gap-1.5 mt-1.5 px-2 py-0.5 text-xs font-medium rounded-full border ${statusMeta.badge}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dot}`} />
                        {t(statusMeta.labelKey)}
                      </span>
                    </div>
                  </div>
                  <span className={`px-2.5 py-1 text-xs font-medium rounded-full flex-shrink-0 ${emp.pay_type === 'daily' ? 'bg-amber-500/10 text-amber-300' : 'bg-blue-500/10 text-blue-300'}`}>
                    {emp.pay_type === 'daily' ? t('emp.daily') : t('emp.monthly')}
                  </span>
                </div>

                {/* Rates: rate + overtime rate in bordered attribute boxes */}
                <div className="grid grid-cols-2 gap-2 mb-3">
                  <div className={attributeBox}>
                    <p className="text-xs text-slate-400 truncate">{t('emp.rate')}</p>
                    <p className="text-base font-bold text-slate-100 mt-0.5 truncate">
                      {formatCurrency(emp.rate)}
                      <span className="text-xs font-medium text-slate-400">/{payUnit}</span>
                    </p>
                  </div>
                  <div className={attributeBox}>
                    <p className="text-xs text-slate-400 truncate">{t('emp.otRate')}</p>
                    <p className="text-base font-bold text-amber-300 mt-0.5 truncate">
                      {formatCurrency(emp.overtime_rate)}
                      <span className="text-xs font-medium text-slate-400">/{t('emp.hr')}</span>
                    </p>
                  </div>
                </div>

                {/* Contact + joining details in bordered attribute boxes */}
                <div className="space-y-2 mb-3">
                  <div className={attributeBox}>
                    <p className="text-xs text-slate-400">{t('emp.joined')}</p>
                    <p className="text-sm font-semibold text-slate-100 mt-0.5 flex items-center gap-1.5">
                      <Calendar size={13} className="text-slate-400 flex-shrink-0" />
                      {formatDate(emp.joining_date)}
                    </p>
                  </div>

                  {(emp.phone || emp.email) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {emp.phone && (
                        <a href={`tel:${emp.phone}`} className={`${attributeBox} block hover:border-white/25 transition-colors`}>
                          <p className="text-xs text-slate-400">{t('emp.phone')}</p>
                          <p className="text-sm font-medium text-slate-200 mt-0.5 truncate flex items-center gap-1.5" dir="ltr">
                            <Phone size={13} className="text-slate-400 flex-shrink-0" />
                            {emp.phone}
                          </p>
                        </a>
                      )}
                      {emp.email && (
                        <a href={`mailto:${emp.email}`} className={`${attributeBox} block hover:border-white/25 transition-colors`}>
                          <p className="text-xs text-slate-400">Email</p>
                          <p className="text-sm font-medium text-slate-200 mt-0.5 truncate flex items-center gap-1.5" dir="ltr">
                            <Mail size={13} className="text-slate-400 flex-shrink-0" />
                            {emp.email}
                          </p>
                        </a>
                      )}
                    </div>
                  )}

                  <div className={attributeBox}>
                    <p className="text-xs text-slate-400">{t('wa.number')}</p>
                    {waHref ? (
                      <a
                        href={waHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/25 hover:bg-emerald-500/25 transition-colors"
                      >
                        <MessageCircle size={13} /> {t('wa.openInWhatsApp')}
                      </a>
                    ) : (
                      <p className="text-sm italic text-slate-400 mt-0.5">{t('wa.noNumber')}</p>
                    )}
                  </div>

                  {emp.leave_start_date && (
                    <div className={`${attributeBox} border-amber-500/25 bg-amber-500/[0.07]`}>
                      <p className="text-xs text-amber-300">{t('emp.leave')}</p>
                      <p className="text-sm font-medium text-amber-200 mt-0.5 flex items-center gap-1.5">
                        <CalendarClock size={13} className="flex-shrink-0" />
                        {formatDate(emp.leave_start_date)} · {emp.rejoin_date ? `${t('emp.returns')} ${formatDate(emp.rejoin_date)}` : t('emp.untilFurther')}
                      </p>
                    </div>
                  )}

                  {emp.inactive_date && (
                    <div className={attributeBox}>
                      <p className="text-xs text-slate-400">{t('emp.status')}</p>
                      <p className="text-sm font-medium text-slate-300 mt-0.5 flex items-center gap-1.5">
                        <Calendar size={13} className="text-slate-400 flex-shrink-0" />
                        {t('emp.inactiveAfter')} {formatDate(emp.inactive_date)}
                      </p>
                    </div>
                  )}
                </div>

                {emp.notes && (
                  <div className={`${attributeBox} mb-3`}>
                    <p className="text-xs text-slate-400 flex items-center gap-1.5"><Info size={12} /> Notes</p>
                    <p className="text-xs text-slate-300 mt-1 leading-relaxed">{emp.notes}</p>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-white/10">
                  <Button size="sm" variant="secondary" icon={<FileText size={14} />} onClick={() => openDocs(emp)}>{t('emp.docs')}</Button>
                  <Button size="sm" variant="secondary" icon={<AudioLines size={14} />} onClick={() => setProofsEmp(emp)}>{t('vp.title')}</Button>
                  <Button size="sm" variant="ghost" icon={<Pencil size={14} />} onClick={() => openEdit(emp)}>{t('emp.edit')}</Button>
                  <button onClick={() => remove(emp.id)} className="ms-auto p-2 rounded-lg text-red-400 hover:bg-red-500/15 transition-colors">
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? t('emp.editEmployee') : t('emp.addEmployee')}
        footer={
          <>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
              <Button onClick={save} loading={saving}>{editing ? 'Update' : 'Add Employee'}</Button>
            </div>
          </>
        }
      >
        <div className="space-y-4">
          {/* Profile Picture Section */}
          {editing && (
            <div className="flex flex-col items-center gap-3 pb-4 border-b border-white/10">
              {form.profile_picture && photoUrls[form.profile_picture] ? (
                <img src={photoUrls[form.profile_picture]} alt="Profile" className="w-24 h-24 rounded-2xl object-cover" />
              ) : (
                <div className="w-24 h-24 rounded-2xl bg-white/[0.06] flex items-center justify-center">
                  <UserCircle size={40} className="text-slate-400" />
                </div>
              )}
              <div className="flex gap-2">
                <label className="cursor-pointer">
                  <input type="file" className="hidden" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadProfilePic(f); e.target.value = ''; }} />
                  <span className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-xl bg-amber-500/10 text-amber-300 hover:bg-amber-500/25 transition-colors">
                    <Upload size={14} /> {uploadingPhoto ? 'Uploading...' : 'Upload Photo'}
                  </span>
                </label>
                {form.profile_picture && (
                  <button onClick={removeProfilePic} className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-xl bg-red-500/10 text-red-400 hover:bg-red-500/25 transition-colors">
                    <Trash2 size={14} /> Remove
                  </button>
                )}
              </div>
            </div>
          )}
          <Field label="Full Name"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Ahmed Khan" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Role / Trade"><Input value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} placeholder="e.g. Mason" /></Field>
            <Field label="Pay Type">
              <Select value={form.pay_type} onChange={(e) => setForm({ ...form, pay_type: e.target.value })}>
                <option value="daily">Daily</option>
                <option value="monthly">Monthly</option>
              </Select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Rate Amount"><Input type="number" value={form.rate} onChange={(e) => setForm({ ...form, rate: e.target.value })} placeholder="0" /></Field>
            <Field label="Overtime Rate /hr"><Input type="number" value={form.overtime_rate} onChange={(e) => setForm({ ...form, overtime_rate: e.target.value })} placeholder="0" /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Phone"><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="Contact number" /></Field>
            <Field label={t('wa.number')}><Input dir="ltr" inputMode="tel" value={form.whatsapp_number} onChange={(e) => setForm({ ...form, whatsapp_number: e.target.value })} placeholder={t('wa.numberPlaceholder')} /></Field>
          </div>
          <Field label="Email"><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="email@example.com" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Joining Date"><DateField value={form.joining_date} onChange={(v) => setForm({ ...form, joining_date: v })} /></Field>
            <Field label="Inactive After (optional)"><DateField value={form.inactive_date} min={form.joining_date} onChange={(v) => setForm({ ...form, inactive_date: v })} /></Field>
          </div>
          <div className="rounded-xl border border-white/10 p-3 space-y-3">
            <p className="text-sm font-medium text-slate-200">Leave</p>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Leave Start Date"><DateField value={form.leave_start_date} onChange={(v) => setForm({ ...form, leave_start_date: v })} /></Field>
              <Field label="Expected Return Date"><DateField value={form.rejoin_date} min={form.leave_start_date} onChange={(v) => setForm({ ...form, rejoin_date: v })} /></Field>
            </div>
            <p className="text-xs text-slate-400">The employee is hidden from attendance during leave and appears again automatically on the return date.</p>
          </div>
          <Field label="Work Status">
            <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as 'active' | 'inactive' })}>
              <option value="active">Active</option>
              <option value="inactive">Inactive / Left</option>
            </Select>
          </Field>
          <Field label="Notes"><Textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Additional notes..." /></Field>
          {formError && <p className="text-sm text-red-400">{formError}</p>}
        </div>
      </Modal>

      <Modal open={!!proofsEmp} onClose={() => setProofsEmp(null)} title={`${t('vp.title')} - ${proofsEmp?.name || ''}`} size="lg">
        {proofsEmp && <VoiceProofLog employee={{ id: proofsEmp.id, name: proofsEmp.name }} />}
      </Modal>

      <Modal
        open={!!docsModalEmp}
        onClose={closeDocs}
        title={`${t('emp.docs')} - ${docsModalEmp?.name || ''}`}
        size="lg"
        footer={
          <div className="flex justify-end">
            <Button variant="secondary" onClick={closeDocs}>{t('ui.close')}</Button>
          </div>
        }
      >
        <div className="space-y-4">
          {savedFlash && (
            <div className="sticky top-0 z-[70] mx-auto w-fit flex items-center gap-2 px-4 py-2 rounded-full bg-emerald-600 text-white text-sm font-semibold shadow-lg">
              <Check size={16} /> {t('doc.saved')}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {docTypeOptions.map((type) => (
              <div key={type} className="p-3 rounded-xl border-2 border-dashed border-white/10 hover:border-amber-400 transition-colors">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-amber-500/20 flex items-center justify-center flex-shrink-0">
                    <Upload size={17} className="text-amber-300" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-200">{docTypeLabels[type]}</p>
                    <label className="inline-flex items-center gap-1 text-xs font-medium text-amber-300 hover:text-amber-300 cursor-pointer mt-0.5">
                      <Upload size={12} /> {t('doc.upload')}
                      <input type="file" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadDoc(f, type); e.target.value = ''; }} accept="image/*,.pdf" />
                    </label>
                  </div>
                </div>
                <div className="mt-3">
                  <label className="block text-xs font-semibold text-slate-400 mb-1">{t('doc.expiryDate')} <span className="text-slate-400 font-normal">({t('doc.expiryOptional')})</span></label>
                  <ExpiryDatePicker value={docExpiries[type] || ''} onChange={(v) => setDocExpiries((prev) => ({ ...prev, [type]: v }))} clearLabel={t('doc.clear')} />
                </div>
                {scanning?.docType === type && (
                  <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-amber-300">
                    <Loader2 size={12} className="animate-spin" /> {t('doc.scanning')}
                  </p>
                )}
              </div>
            ))}
          </div>
          {uploading && <p className="text-xs text-amber-300 text-center">Uploading...</p>}
          {docsLoading ? (
            <p className="text-sm text-slate-400 text-center py-4">Loading documents...</p>
          ) : docs.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-4">No documents uploaded yet. Use the buttons above to add visa, ID, or contract copies.</p>
          ) : (
            <div className="space-y-2">
              {docs.map((doc) => (
                <div key={doc.id} className="p-3 rounded-xl bg-white/[0.03]">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-lg bg-amber-500/20 flex items-center justify-center flex-shrink-0">
                        <FileText size={16} className="text-amber-300" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-200 truncate">{doc.file_name}</p>
                        <p className="text-xs text-slate-400">{docTypeLabels[doc.doc_type]} · {formatDate(doc.uploaded_at)}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 flex-shrink-0">
                      <a href={doc.url} target="_blank" rel="noopener noreferrer" className="p-2 rounded-lg text-blue-300 hover:bg-blue-500/15 transition-colors">
                        <Eye size={15} />
                      </a>
                      <button onClick={() => deleteDoc(doc)} className="p-2 rounded-lg text-red-400 hover:bg-red-500/15 transition-colors">
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                  <div className="mt-2 flex items-center gap-2 flex-wrap">
                    <span className="text-xs text-slate-400 flex-shrink-0">{t('doc.expiryDate')}</span>
                    {editingDocId === doc.id ? (
                      <div className="flex-1 min-w-[190px]">
                        <ExpiryDatePicker
                          value={doc.expiry_date || ''}
                          onChange={(v) => { saveDocExpiry(doc, v); setEditingDocId(null); }}
                          clearLabel={t('doc.clear')}
                        />
                      </div>
                    ) : scanning?.docId === doc.id ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-300">
                        <Loader2 size={12} className="animate-spin" /> {t('doc.scanning')}
                      </span>
                    ) : doc.expiry_date ? (
                      <>
                        <span className="text-xs font-semibold text-slate-200">{formatDate(doc.expiry_date)}</span>
                        <button
                          type="button"
                          onClick={() => setEditingDocId(doc.id)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-amber-300 hover:text-amber-300 transition-colors"
                        >
                          <Pencil size={12} /> {t('doc.edit')}
                        </button>
                      </>
                    ) : (
                      <>
                        <span className="text-xs italic text-slate-400">{t('doc.notDetected')}</span>
                        <button
                          type="button"
                          onClick={() => setEditingDocId(doc.id)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-amber-300 hover:text-amber-300 transition-colors"
                        >
                          <Pencil size={12} /> {t('doc.setDate')}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>

      {/* Mobile FAB (Stitch design) */}
      <button
        onClick={openAdd}
        aria-label={t('emp.addEmployee')}
        className="sm:hidden fixed bottom-24 end-4 z-40 w-14 h-14 rounded-full bg-gradient-to-b from-amber-400 to-amber-600 text-white shadow-xl shadow-amber-500/40 flex items-center justify-center active:scale-95 transition-transform"
      >
        <Plus size={24} />
      </button>
    </div>
  );
}
