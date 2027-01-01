import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle, Check, KeyRound, Pencil, Plus, Power, Search, Trash2, Upload, UserPlus, Users2, X,
} from 'lucide-react';
import { supabase, type PortalUserRecord, type Employee } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { uploadToR2, deleteFromR2, resolveStoredUrl } from '@/lib/r2';
import { useI18n, type TranslationKey } from '@/i18n';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import { Field, Input, Select } from '@/components/ui/FormField';
import EmptyState from '@/components/ui/EmptyState';
import type { Page } from '@/components/Layout';

type PermissionOption = { id: Page; key: TranslationKey };

const PERMISSION_OPTIONS: PermissionOption[] = [
  { id: 'dashboard', key: 'nav.dashboard' },
  { id: 'employees', key: 'nav.employees' },
  { id: 'attendance', key: 'nav.attendance' },
  { id: 'projects', key: 'nav.projects' },
  { id: 'payments', key: 'nav.payments' },
  { id: 'inventory', key: 'nav.inventory' },
  { id: 'transport', key: 'nav.transport' },
  { id: 'vehicle-log', key: 'nav.myVehicle' },
  { id: 'voice-proofs', key: 'nav.voiceProofs' },
  { id: 'documents', key: 'nav.documents' },
  { id: 'voucher-vault', key: 'nav.voucherVault' },
  { id: 'expenses', key: 'nav.expenses' },
  { id: 'supervisor-bills', key: 'nav.submitBills' },
  { id: 'bill-inbox', key: 'nav.billApprovals' },
  { id: 'quotes', key: 'nav.quoteRequests' },
  { id: 'website', key: 'nav.websiteCms' },
  { id: 'social-media', key: 'nav.socialMedia' },
  { id: 'settings', key: 'nav.settings' },
];

type FormState = {
  id: string | null;
  username: string;
  display_name: string;
  password: string;
  role: 'admin' | 'supervisor';
  permissions: string[];
  avatar_path: string;
  employee_id: string;
  is_active: boolean;
};

const blankForm = (): FormState => ({
  id: null, username: '', display_name: '', password: '', role: 'supervisor',
  permissions: ['attendance'], avatar_path: '', employee_id: '', is_active: true,
});

function Avatar({ path, name }: { path: string; name: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    if (!path) { setUrl(null); return; }
    resolveStoredUrl(path, 'documents')
      .then((u) => { if (active) setUrl(u); })
      .catch(() => { if (active) setUrl(null); });
    return () => { active = false; };
  }, [path]);

  if (url) return <img src={url} alt={name} className="w-11 h-11 rounded-xl object-cover ring-1 ring-white/15 flex-shrink-0" />;
  return (
    <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center text-white font-bold ring-1 ring-white/15 flex-shrink-0">
      {(name || '?').charAt(0).toUpperCase()}
    </div>
  );
}

export default function PortalUsers() {
  const { user } = useAuth();
  const { t } = useI18n();
  const [users, setUsers] = useState<PortalUserRecord[]>([]);
  const [employees, setEmployees] = useState<Pick<Employee, 'id' | 'name' | 'role'>[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState<FormState | null>(null);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [resetUser, setResetUser] = useState<PortalUserRecord | null>(null);
  const [resetPw, setResetPw] = useState('');
  const [resetError, setResetError] = useState('');
  const [resetting, setResetting] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setLoadError('');
    const { data, error } = await supabase.rpc('fn_list_portal_users', { p_admin_id: user.id });
    if (error) {
      setLoadError(t('users.errSave'));
      setUsers([]);
    } else {
      setUsers((data ?? []) as PortalUserRecord[]);
    }
    setLoading(false);
  }, [user, t]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    let active = true;
    (async () => {
      const { data, error } = await supabase.from('employees').select('id, name, role').order('name');
      if (error) { console.error('Could not load employees for linking', error.message); return; }
      if (active) setEmployees((data ?? []) as Pick<Employee, 'id' | 'name' | 'role'>[]);
    })();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(id);
  }, [toast]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) => u.display_name.toLowerCase().includes(q) || u.username.toLowerCase().includes(q));
  }, [users, search]);

  const openCreate = () => { setFormError(''); setForm(blankForm()); };

  const openEdit = (u: PortalUserRecord) => {
    setFormError('');
    setForm({
      id: u.id, username: u.username, display_name: u.display_name, password: '', role: u.role,
      permissions: Array.isArray(u.permissions) ? u.permissions : [],
      avatar_path: u.avatar_path || '', employee_id: u.employee_id || '', is_active: u.is_active,
    });
  };

  const patch = (p: Partial<FormState>) => setForm((f) => (f ? { ...f, ...p } : f));

  const togglePermission = (id: Page) => {
    setForm((f) => {
      if (!f) return f;
      const has = f.permissions.includes(id);
      return { ...f, permissions: has ? f.permissions.filter((p) => p !== id) : [...f.permissions, id] };
    });
  };

  const uploadAvatar = async (file: File) => {
    if (!form) return;
    setUploading(true);
    setFormError('');
    try {
      const owner = form.id ?? `new-${Date.now()}`;
      const previous = form.avatar_path;
      const key = await uploadToR2('avatars', owner, file);
      if (previous && previous !== key) await deleteFromR2(previous).catch(() => {});
      patch({ avatar_path: key });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Upload failed. Please try again.');
    } finally {
      setUploading(false);
    }
  };

  const save = async () => {
    if (!form || !user) return;
    setFormError('');
    if (!form.display_name.trim()) { setFormError(t('users.errName')); return; }
    if (!form.id && !form.username.trim()) { setFormError(t('users.errUsername')); return; }
    if (!form.id && form.password.length < 6) { setFormError(t('users.errPassword')); return; }

    setSaving(true);
    const { error } = form.id
      ? await supabase.rpc('fn_update_portal_user', {
        p_admin_id: user.id,
        p_user_id: form.id,
        p_display_name: form.display_name.trim(),
        p_role: form.role,
        p_permissions: form.permissions,
        p_is_active: form.is_active,
        p_avatar_path: form.avatar_path,
        p_employee_id: form.role === 'supervisor' ? (form.employee_id || null) : null,
      })
      : await supabase.rpc('fn_create_portal_user', {
        p_admin_id: user.id,
        p_username: form.username.trim(),
        p_password: form.password,
        p_display_name: form.display_name.trim(),
        p_role: form.role,
        p_permissions: form.permissions,
        p_avatar_path: form.avatar_path,
        p_employee_id: form.role === 'supervisor' ? (form.employee_id || null) : null,
      });
    setSaving(false);

    if (error) {
      const msg = error.message.toLowerCase();
      setFormError(msg.includes('exists') || msg.includes('duplicate') ? t('users.errTaken') : t('users.errSave'));
      return;
    }
    setForm(null);
    setToast({ message: t('users.saved'), type: 'success' });
    load();
  };

  const toggleActive = async (u: PortalUserRecord) => {
    if (!user) return;
    const { error } = await supabase.rpc('fn_update_portal_user', {
      p_admin_id: user.id,
      p_user_id: u.id,
      p_display_name: u.display_name,
      p_role: u.role,
      p_permissions: u.permissions ?? [],
      p_is_active: !u.is_active,
      p_avatar_path: u.avatar_path || '',
      p_employee_id: u.employee_id,
    });
    if (error) { setToast({ message: t('users.errSave'), type: 'error' }); return; }
    setToast({ message: t('users.saved'), type: 'success' });
    load();
  };

  const removeUser = async (u: PortalUserRecord) => {
    if (!user || !confirm(t('users.confirmDelete'))) return;
    const { error } = await supabase.rpc('fn_delete_portal_user', { p_admin_id: user.id, p_user_id: u.id });
    if (error) { setToast({ message: t('users.errDelete'), type: 'error' }); return; }
    setToast({ message: t('users.deleted'), type: 'success' });
    load();
  };

  const submitReset = async () => {
    if (!user || !resetUser) return;
    setResetError('');
    if (resetPw.length < 6) { setResetError(t('users.errPassword')); return; }
    setResetting(true);
    const { error } = await supabase.rpc('fn_set_portal_user_password', {
      p_admin_id: user.id, p_user_id: resetUser.id, p_new_password: resetPw,
    });
    setResetting(false);
    if (error) { setResetError(t('users.errReset')); return; }
    setResetUser(null);
    setResetPw('');
    setToast({ message: t('users.passwordReset'), type: 'success' });
  };

  return (
    <div className="space-y-6">
      {toast && (
        <div className="fixed top-4 right-4 z-[60] animate-[fadeIn_0.2s_ease-out]">
          <div className={`flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg ${toast.type === 'success' ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'}`}>
            {toast.type === 'success' ? <Check size={18} /> : <AlertCircle size={18} />}
            <span className="text-sm font-medium">{toast.message}</span>
          </div>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-100">{t('users.title')}</h1>
          <p className="text-slate-400 text-sm mt-1">{t('users.subtitle')}</p>
        </div>
        <Button icon={<Plus size={16} />} onClick={openCreate}>{t('users.addUser')}</Button>
      </div>

      <div className="relative">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <Input placeholder={t('users.searchPlaceholder')} value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
      </div>

      {loadError && <p className="text-sm text-red-400">{loadError}</p>}

      {loading ? (
        <div className="flex justify-center py-20"><div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" /></div>
      ) : filtered.length === 0 ? (
        <EmptyState icon={Users2} title={t('users.noUsers')} message={t('users.noUsersMsg')} />
      ) : (
        <div className="space-y-3">
          {filtered.map((u) => (
            <div key={u.id} className="glass bg-white/[0.055] rounded-2xl shadow-sm border border-white/10 p-4 sm:p-5">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <Avatar path={u.avatar_path} name={u.display_name || u.username} />
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm font-semibold text-slate-100 truncate">
                      {u.display_name || u.username}
                      {u.id === user?.id && <span className="ms-2 text-xs font-normal text-amber-300">({t('users.you')})</span>}
                    </p>
                    <p className="text-xs text-slate-400">@{u.username} · {u.role === 'admin' ? t('role.admin') : t('role.supervisor')}</p>
                    <p className="text-xs text-slate-400">
                      {u.role === 'admin'
                        ? t('users.selectAll')
                        : u.permissions.length === 0
                          ? t('users.clearAll')
                          : u.permissions
                            .map((p) => PERMISSION_OPTIONS.find((o) => o.id === p))
                            .filter((o): o is PermissionOption => Boolean(o))
                            .map((o) => t(o.key))
                            .join(', ')}
                    </p>
                  </div>
                </div>
                <span className={`px-2.5 py-1 text-xs font-medium rounded-full border self-start ${u.is_active ? 'bg-emerald-500/10 text-emerald-300 border-emerald-400/30' : 'bg-slate-500/10 text-slate-400 border-white/10'}`}>
                  {u.is_active ? t('users.active') : t('users.disabled')}
                </span>
              </div>

              <div className="mt-3 pt-3 border-t border-white/10 flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" icon={<Pencil size={14} />} onClick={() => openEdit(u)}>{t('users.edit')}</Button>
                <Button size="sm" variant="secondary" icon={<KeyRound size={14} />} onClick={() => { setResetPw(''); setResetError(''); setResetUser(u); }}>{t('users.resetPassword')}</Button>
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<Power size={14} />}
                  onClick={() => toggleActive(u)}
                  disabled={u.id === user?.id}
                >
                  {u.is_active ? t('users.disable') : t('users.enable')}
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  icon={<Trash2 size={14} />}
                  onClick={() => removeUser(u)}
                  disabled={u.id === user?.id}
                >
                  {t('exp.delete')}
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {form && (
        <Modal open onClose={() => setForm(null)} title={form.id ? t('users.editUser') : t('users.newUser')} size="lg"
          footer={
            <>
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={() => setForm(null)}>{t('exp.cancel')}</Button>
                <Button icon={<UserPlus size={16} />} onClick={save} loading={saving} disabled={uploading}>{t('exp.update')}</Button>
              </div>
            </>
          }
        >
          <div className="space-y-4">
            {formError && (
              <div className="flex items-center gap-2 p-3 rounded-xl bg-red-500/10 text-red-400 text-sm">
                <AlertCircle size={16} /> {formError}
              </div>
            )}

            <div className="flex items-center gap-4">
              <Avatar path={form.avatar_path} name={form.display_name || form.username} />
              <div className="flex flex-col gap-2">
                <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-500 text-white text-sm font-medium hover:bg-amber-600 cursor-pointer transition-colors">
                  <Upload size={14} />
                  {uploading ? t('exp.uploading') : t('users.uploadPhoto')}
                  <input
                    type="file"
                    className="hidden"
                    accept="image/*"
                    disabled={uploading}
                    onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadAvatar(f); e.target.value = ''; }}
                  />
                </label>
                {form.avatar_path && (
                  <button
                    type="button"
                    onClick={() => patch({ avatar_path: '' })}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-red-400 text-xs font-medium hover:bg-red-500/15 transition-colors"
                  >
                    <X size={13} /> {t('exp.delete')}
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label={t('users.fullName')}>
                <Input value={form.display_name} onChange={(e) => patch({ display_name: e.target.value })} placeholder={t('users.fullName')} />
              </Field>
              <Field label={t('users.username')}>
                <Input
                  value={form.username}
                  disabled={Boolean(form.id)}
                  onChange={(e) => patch({ username: e.target.value })}
                  placeholder={t('users.username')}
                />
              </Field>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {!form.id && (
                <Field label={t('users.password')}>
                  <Input type="password" value={form.password} onChange={(e) => patch({ password: e.target.value })} placeholder={t('users.password')} />
                </Field>
              )}
              <Field label={t('users.role')}>
                <Select value={form.role} onChange={(e) => patch({ role: e.target.value as 'admin' | 'supervisor' })}>
                  <option value="supervisor">{t('role.supervisor')}</option>
                  <option value="admin">{t('role.admin')}</option>
                </Select>
              </Field>
            </div>

            {form.role === 'supervisor' && (
              <Field label={t('users.linkedEmployee')}>
                <Select value={form.employee_id} onChange={(e) => patch({ employee_id: e.target.value })}>
                  <option value="">{t('users.linkedEmployeeNone')}</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name}{emp.role ? ` — ${emp.role}` : ''}
                    </option>
                  ))}
                </Select>
                <p className="mt-1.5 text-xs text-slate-400">{t('users.linkedEmployeeHint')}</p>
              </Field>
            )}

            <div className="pt-3 border-t border-white/10">
              <div className="flex items-center justify-between gap-3 mb-1">
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">{t('users.permissions')}</p>                <div className="flex gap-3">
                  <button type="button" onClick={() => patch({ permissions: PERMISSION_OPTIONS.map((o) => o.id) })} className="text-xs font-medium text-amber-300 hover:text-amber-200">
                    {t('users.selectAll')}
                  </button>
                  <button type="button" onClick={() => patch({ permissions: [] })} className="text-xs font-medium text-slate-400 hover:text-slate-200">
                    {t('users.clearAll')}
                  </button>
                </div>
              </div>
              <p className="text-xs text-slate-400 mb-3">{t('users.permHint')}</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {PERMISSION_OPTIONS.map((opt) => {
                  const checked = form.permissions.includes(opt.id);
                  return (
                    <label
                      key={opt.id}
                      className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl border cursor-pointer transition-colors ${checked ? 'bg-amber-500/10 border-amber-400/40' : 'border-white/10 hover:bg-white/[0.05]'}`}
                    >
                      <input
                        type="checkbox"
                        className="accent-amber-500 w-4 h-4"
                        checked={checked}
                        onChange={() => togglePermission(opt.id)}
                      />
                      <span className={`text-sm ${checked ? 'text-amber-100 font-medium' : 'text-slate-300'}`}>{t(opt.key)}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <label className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl border border-white/10 cursor-pointer">
              <input
                type="checkbox"
                className="accent-emerald-500 w-4 h-4"
                checked={form.is_active}
                disabled={form.id === user?.id}
                onChange={(e) => patch({ is_active: e.target.checked })}
              />
              <span className="text-sm text-slate-300">{t('users.active')}</span>
            </label>
          </div>
        </Modal>
      )}

      {resetUser && (
        <Modal open onClose={() => setResetUser(null)} title={t('users.resetPassword')}
          footer={
            <>
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={() => setResetUser(null)}>{t('exp.cancel')}</Button>
                <Button icon={<KeyRound size={15} />} onClick={submitReset} loading={resetting}>{t('exp.update')}</Button>
              </div>
            </>
          }
        >
          <div className="space-y-4">
            <p className="text-sm text-slate-400">{resetUser.display_name || resetUser.username}</p>
            <Field label={t('users.newPassword')}>
              <Input type="password" value={resetPw} onChange={(e) => setResetPw(e.target.value)} placeholder={t('users.newPassword')} />
            </Field>
            {resetError && <p className="text-sm text-red-400">{resetError}</p>}
          </div>
        </Modal>
      )}
    </div>
  );
}
