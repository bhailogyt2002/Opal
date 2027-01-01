import { useEffect, useState, useCallback } from 'react';
import { Upload, Trash2, KeyRound, Building2, Image as ImageIcon, FileImage, AlertCircle, ShieldCheck, Users2, Lock, Eye, EyeOff, CheckCircle2, UserCog } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth, type PortalUser } from '@/lib/auth';
import { uploadToR2, getR2DownloadUrl, deleteFromR2 } from '@/lib/r2';
import { getBranding } from '@/lib/branding';
import Button from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/FormField';
import DocumentSecurityCard from '@/components/settings/DocumentSecurityCard';
import DocumentHeadersCard from '@/components/settings/DocumentHeadersCard';
import type { Page } from '@/components/Layout';

type PasswordTab = 'admin' | 'supervisor' | null;

function Toast({ message, type, onClose }: { message: string; type: 'success' | 'error'; onClose: () => void }) {
  useEffect(() => {
    const t = setTimeout(onClose, 4000);
    return () => clearTimeout(t);
  }, [onClose]);
  const isSuccess = type === 'success';
  return (
    <div className="fixed top-4 right-4 z-[60] animate-[fadeIn_0.2s_ease-out]">
      <div className={`flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg ${isSuccess ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'}`}>
        {isSuccess ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
        <span className="text-sm font-medium">{message}</span>
      </div>
    </div>
  );
}

export default function Settings({ user, onNavigate }: { user: PortalUser; onNavigate?: (page: Page) => void }) {
  const { changePassword, adminResetPasswordVerified } = useAuth();
  const [logoPath, setLogoPath] = useState<string | null>(null);
  const [letterheadPath, setLetterheadPath] = useState<string | null>(null);
  const [logoUrl, setLogoUrl] = useState<string>('/assets/Mono_White_BG.jpeg');
  const [letterheadUrl, setLetterheadUrl] = useState<string>('/Letterhead.jpg');
  const [loading, setLoading] = useState(true);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingLetterhead, setUploadingLetterhead] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  // Password tab state
  const [pwTab, setPwTab] = useState<PasswordTab>(null);

  // Admin password change form
  const [adminCurrent, setAdminCurrent] = useState('');
  const [adminNew, setAdminNew] = useState('');
  const [adminConfirm, setAdminConfirm] = useState('');
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminError, setAdminError] = useState('');
  const [showAdminPw, setShowAdminPw] = useState(false);

  // Supervisor password change form
  const [superAdminVerify, setSuperAdminVerify] = useState('');
  const [superNew, setSuperNew] = useState('');
  const [superConfirm, setSuperConfirm] = useState('');
  const [superLoading, setSuperLoading] = useState(false);
  const [superError, setSuperError] = useState('');
  const [showSuperPw, setShowSuperPw] = useState(false);

  const showToast = (message: string, type: 'success' | 'error') => setToast({ message, type });

  const load = useCallback(async () => {
    setLoading(true);
    const branding = await getBranding(true);
    setLogoPath(branding.logoPath);
    setLetterheadPath(branding.letterheadPath);
    try {
      const url = branding.logoPath ? await getR2DownloadUrl(branding.logoPath) : '/assets/Mono_White_BG.jpeg';
      setLogoUrl(url);
    } catch { setLogoUrl('/assets/Mono_White_BG.jpeg'); }
    try {
      const url = branding.letterheadPath ? await getR2DownloadUrl(branding.letterheadPath) : '/Letterhead.jpg';
      setLetterheadUrl(url);
    } catch { setLetterheadUrl('/Letterhead.jpg'); }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const persistBranding = async (next: { logoPath: string | null; letterheadPath: string | null }) => {
    const { error } = await supabase
      .from('branding_settings')
      .update({
        logo_path: next.logoPath,
        letterhead_path: next.letterheadPath,
        updated_at: new Date().toISOString(),
        updated_by: user.id,
      })
      .eq('id', 1);
    if (error) throw error;
  };

  const uploadLogo = async (file: File) => {
    setUploadingLogo(true);
    setError('');
    setSuccess('');
    try {
      if (logoPath) await deleteFromR2(logoPath).catch(() => {});
      const key = await uploadToR2('branding', 'logo', file);
      await persistBranding({ logoPath: key, letterheadPath });
      setLogoPath(key);
      await load();
      setSuccess('Logo updated successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Logo upload failed.');
    } finally {
      setUploadingLogo(false);
    }
  };

  const removeLogo = async () => {
    setError('');
    setSuccess('');
    try {
      if (logoPath) await deleteFromR2(logoPath).catch(() => {});
      await persistBranding({ logoPath: null, letterheadPath });
      setLogoPath(null);
      setLogoUrl('/assets/Mono_White_BG.jpeg');
      setSuccess('Logo reverted to default.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Removal failed.');
    }
  };

  const uploadLetterhead = async (file: File) => {
    setUploadingLetterhead(true);
    setError('');
    setSuccess('');
    try {
      if (letterheadPath) await deleteFromR2(letterheadPath).catch(() => {});
      const key = await uploadToR2('branding', 'letterhead', file);
      await persistBranding({ logoPath, letterheadPath: key });
      setLetterheadPath(key);
      await load();
      setSuccess('Letterhead updated successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Letterhead upload failed.');
    } finally {
      setUploadingLetterhead(false);
    }
  };

  const removeLetterhead = async () => {
    setError('');
    setSuccess('');
    try {
      if (letterheadPath) await deleteFromR2(letterheadPath).catch(() => {});
      await persistBranding({ logoPath, letterheadPath: null });
      setLetterheadPath(null);
      setLetterheadUrl('/Letterhead.jpg');
      setSuccess('Letterhead reverted to default.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Removal failed.');
    }
  };

  // Admin password change — validates current password against the database
  const submitAdminPassword = async () => {
    setAdminError('');
    if (!adminCurrent.trim() || !adminNew.trim() || !adminConfirm.trim()) {
      setAdminError('All fields are required.');
      return;
    }
    if (adminNew.length < 6) {
      setAdminError('New password must be at least 6 characters.');
      return;
    }
    if (adminNew !== adminConfirm) {
      setAdminError('New password and confirmation do not match.');
      return;
    }
    if (adminNew === adminCurrent) {
      setAdminError('New password must be different from the current password.');
      return;
    }
    setAdminLoading(true);
    const ok = await changePassword(adminCurrent, adminNew);
    setAdminLoading(false);
    if (ok) {
      setAdminCurrent('');
      setAdminNew('');
      setAdminConfirm('');
      showToast('Admin password has been updated successfully.', 'success');
      setPwTab(null);
    } else {
      setAdminError('Current admin password is incorrect. Please verify and try again.');
    }
  };

  // Supervisor password change — requires admin's current password for verification
  const submitSupervisorPassword = async () => {
    setSuperError('');
    if (!superAdminVerify.trim() || !superNew.trim() || !superConfirm.trim()) {
      setSuperError('All fields are required.');
      return;
    }
    if (superNew.length < 6) {
      setSuperError('New supervisor password must be at least 6 characters.');
      return;
    }
    if (superNew !== superConfirm) {
      setSuperError('New password and confirmation do not match.');
      return;
    }
    setSuperLoading(true);
    const ok = await adminResetPasswordVerified(superAdminVerify, 'supervisor', superNew);
    setSuperLoading(false);
    if (ok) {
      setSuperAdminVerify('');
      setSuperNew('');
      setSuperConfirm('');
      showToast('Supervisor password has been updated successfully.', 'success');
      setPwTab(null);
    } else {
      setSuperError('Current admin password is incorrect. Please verify and try again.');
    }
  };

  if (loading) {
    return <div className="flex justify-center py-20"><div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" /></div>;
  }

  return (
    <div className="space-y-6 pb-16 md:pb-0">
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      <div>
        <h1 className="text-2xl font-bold text-slate-100">System Settings</h1>
        <p className="text-slate-400 text-sm mt-1">Manage branding, documents, and account credentials</p>
      </div>

      {error && (
        <div className="flex items-center gap-2 p-3 rounded-xl bg-red-500/10 text-red-400 text-sm">
          <AlertCircle size={16} />{error}
        </div>
      )}
      {success && (
        <div className="p-3 rounded-xl bg-emerald-500/10 text-emerald-300 text-sm font-medium">{success}</div>
      )}

      {/* Branding Section */}
      <div className="glass bg-white/[0.055] rounded-2xl shadow-sm border border-white/10 p-4 md:p-6">
        <div className="flex items-center gap-2 mb-5">
          <div className="w-9 h-9 rounded-xl bg-amber-500/20 flex items-center justify-center">
            <Building2 size={18} className="text-amber-300" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-100">Company Branding</h2>
            <p className="text-xs text-slate-400">Logo and letterhead apply across all generated documents</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 md:gap-6">
          {/* Logo */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
              <ImageIcon size={16} className="text-slate-400" /> Company Logo
            </div>
            <div className="flex items-center gap-3 md:gap-4">
              <div className="w-16 h-16 md:w-20 md:h-20 rounded-2xl overflow-hidden border border-white/10 bg-white/[0.03] flex-shrink-0">
                <img src={logoUrl} alt="Company logo" className="w-full h-full object-cover" />
              </div>
              <div className="flex flex-col gap-2 min-w-0">
                <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-500 text-white text-sm font-medium hover:bg-amber-600 active:bg-amber-700 cursor-pointer transition-colors">
                  <Upload size={14} />
                  {uploadingLogo ? 'Uploading...' : 'Upload Logo'}
                  <input type="file" className="hidden" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadLogo(f); e.target.value = ''; }} />
                </label>
                {logoPath && (
                  <button onClick={removeLogo} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-red-400 text-xs font-medium hover:bg-red-500/15 transition-colors">
                    <Trash2 size={13} /> Remove
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Letterhead */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
              <FileImage size={16} className="text-slate-400" /> Letterhead Template
            </div>
            <div className="flex items-center gap-4">
              <div className="w-20 h-28 rounded-2xl overflow-hidden border border-white/10 bg-white/[0.03] flex-shrink-0">
                <img src={letterheadUrl} alt="Letterhead" className="w-full h-full object-cover" />
              </div>
              <div className="flex flex-col gap-2">
                <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-500 text-white text-sm font-medium hover:bg-amber-600 cursor-pointer transition-colors">
                  <Upload size={14} />
                  {uploadingLetterhead ? 'Uploading...' : 'Upload Letterhead'}
                  <input type="file" className="hidden" accept="image/jpeg,image/png" onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadLetterhead(f); e.target.value = ''; }} />
                </label>
                {letterheadPath && (
                  <button onClick={removeLetterhead} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-red-400 text-xs font-medium hover:bg-red-500/15 transition-colors">
                    <Trash2 size={13} /> Remove
                  </button>
                )}
              </div>
            </div>
            <p className="text-xs text-slate-400">Use a full A4 portrait JPEG (210×297mm). Header, footer, and branding graphics on this image appear on every generated PDF.</p>
          </div>
        </div>
      </div>

      {/* Document Headers */}
      <DocumentHeadersCard />

      {/* Change Password Section */}
      <DocumentSecurityCard />

      <div className="glass bg-white/[0.055] rounded-2xl shadow-sm border border-white/10 overflow-hidden">
        <div className="px-4 md:px-6 py-5 border-b border-white/10 flex items-center gap-2">
          <div className="w-9 h-9 rounded-xl bg-amber-500/20 flex items-center justify-center">
            <KeyRound size={18} className="text-amber-300" />
          </div>
          <div className="flex-1">
            <h2 className="text-lg font-bold text-slate-100">Change Password</h2>
            <p className="text-xs text-slate-400">Update credentials for the Admin or Supervisor account</p>
          </div>
          <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/10 text-amber-300 text-xs font-semibold">
            <Lock size={12} /> Admin only
          </span>
        </div>

        <div className="px-4 md:px-6 py-5">
          {/* When no tab is selected, show the two option cards */}
          {pwTab === null && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {/* Admin Password Card */}
              <button
                onClick={() => { setPwTab('admin'); setAdminError(''); }}
                className="group text-left p-5 rounded-2xl border-2 border-white/10 hover:border-amber-300 hover:bg-amber-400/15 transition-all duration-200"
              >
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-11 h-11 rounded-xl bg-amber-500/20 flex items-center justify-center group-hover:bg-amber-500/30 transition-colors">
                    <ShieldCheck size={22} className="text-amber-300" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-100">Admin Password</h3>
                    <p className="text-xs text-slate-400">Change your own admin password</p>
                  </div>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Requires your current admin password to set a new one.
                </p>
              </button>

              {/* Supervisor Password Card */}
              <button
                onClick={() => { setPwTab('supervisor'); setSuperError(''); }}
                className="group text-left p-5 rounded-2xl border-2 border-white/10 hover:border-blue-300 hover:bg-blue-400/15 transition-all duration-200"
              >
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-11 h-11 rounded-xl bg-blue-500/20 flex items-center justify-center group-hover:bg-blue-500/30 transition-colors">
                    <UserCog size={22} className="text-blue-300" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-100">Supervisor Password</h3>
                    <p className="text-xs text-slate-400">Reset the supervisor's password</p>
                  </div>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Requires your current admin password for verification.
                </p>
              </button>

              {/* Users / Portals Card */}
              <button
                onClick={() => onNavigate?.('portal-users')}
                className="group text-left p-5 rounded-2xl border-2 border-white/10 hover:border-emerald-300 hover:bg-emerald-400/15 transition-all duration-200"
              >
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-11 h-11 rounded-xl bg-emerald-500/20 flex items-center justify-center group-hover:bg-emerald-500/30 transition-colors">
                    <Users2 size={22} className="text-emerald-300" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-100">Users / Portals</h3>
                    <p className="text-xs text-slate-400">Create and manage logins</p>
                  </div>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Add a user, set their role, photo and the pages they can open.
                </p>
              </button>
            </div>
          )}

          {/* Admin Password Change Form */}
          {pwTab === 'admin' && (
            <div className="max-w-md space-y-4 animate-[fadeIn_0.15s_ease-out]">
              <div className="flex items-center gap-2 pb-3 border-b border-white/10">
                <div className="w-8 h-8 rounded-lg bg-amber-500/20 flex items-center justify-center">
                  <ShieldCheck size={16} className="text-amber-300" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-100">Change Admin Password</h3>
                  <p className="text-xs text-slate-400">You are changing the password for @{user.username}</p>
                </div>
              </div>

              <Field label="Current Admin Password">
                <div className="relative">
                  <Input
                    type={showAdminPw ? 'text' : 'password'}
                    value={adminCurrent}
                    onChange={(e) => setAdminCurrent(e.target.value)}
                    placeholder="Enter your current password"
                    autoComplete="current-password"
                  />
                  <button type="button" onClick={() => setShowAdminPw((s) => !s)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200">
                    {showAdminPw ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </Field>

              <Field label="New Admin Password">
                <Input
                  type={showAdminPw ? 'text' : 'password'}
                  value={adminNew}
                  onChange={(e) => setAdminNew(e.target.value)}
                  placeholder="At least 6 characters"
                  autoComplete="new-password"
                />
              </Field>

              <Field label="Confirm New Password">
                <Input
                  type={showAdminPw ? 'text' : 'password'}
                  value={adminConfirm}
                  onChange={(e) => setAdminConfirm(e.target.value)}
                  placeholder="Re-enter the new password"
                  autoComplete="new-password"
                />
              </Field>

              {adminError && (
                <div className="flex items-center gap-2 p-3 rounded-xl bg-red-500/10 text-red-400 text-sm">
                  <AlertCircle size={16} />{adminError}
                </div>
              )}

              <div className="flex items-center gap-3 pt-1 flex-wrap">
                <Button onClick={submitAdminPassword} loading={adminLoading} icon={<KeyRound size={15} />} className="flex-1 sm:flex-none justify-center">
                  Update Admin Password
                </Button>
                <Button variant="ghost" onClick={() => { setAdminCurrent(''); setAdminNew(''); setAdminConfirm(''); setAdminError(''); }}>
                  Clear
                </Button>
                <Button variant="ghost" onClick={() => setPwTab(null)}>
                  Back
                </Button>
              </div>
            </div>
          )}

          {/* Supervisor Password Change Form */}
          {pwTab === 'supervisor' && (
            <div className="max-w-md space-y-4 animate-[fadeIn_0.15s_ease-out]">
              <div className="flex items-center gap-2 pb-3 border-b border-white/10">
                <div className="w-8 h-8 rounded-lg bg-blue-500/20 flex items-center justify-center">
                  <UserCog size={16} className="text-blue-300" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-100">Change Supervisor Password</h3>
                  <p className="text-xs text-slate-400">You are resetting the password for @supervisor</p>
                </div>
              </div>

              <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-500/10 text-amber-300 text-xs">
                <ShieldCheck size={14} className="mt-0.5 flex-shrink-0" />
                <span>Enter your current admin password to authorize this change. The supervisor's current password is not required.</span>
              </div>

              <Field label="Current Admin Password">
                <div className="relative">
                  <Input
                    type={showSuperPw ? 'text' : 'password'}
                    value={superAdminVerify}
                    onChange={(e) => setSuperAdminVerify(e.target.value)}
                    placeholder="Enter your admin password to verify"
                    autoComplete="current-password"
                  />
                  <button type="button" onClick={() => setShowSuperPw((s) => !s)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200">
                    {showSuperPw ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </Field>

              <Field label="New Supervisor Password">
                <Input
                  type={showSuperPw ? 'text' : 'password'}
                  value={superNew}
                  onChange={(e) => setSuperNew(e.target.value)}
                  placeholder="At least 6 characters"
                  autoComplete="new-password"
                />
              </Field>

              <Field label="Confirm New Supervisor Password">
                <Input
                  type={showSuperPw ? 'text' : 'password'}
                  value={superConfirm}
                  onChange={(e) => setSuperConfirm(e.target.value)}
                  placeholder="Re-enter the new password"
                  autoComplete="new-password"
                />
              </Field>

              {superError && (
                <div className="flex items-center gap-2 p-3 rounded-xl bg-red-500/10 text-red-400 text-sm">
                  <AlertCircle size={16} />{superError}
                </div>
              )}

              <div className="flex items-center gap-3 pt-1 flex-wrap">
                <Button onClick={submitSupervisorPassword} loading={superLoading} icon={<KeyRound size={15} />} className="flex-1 sm:flex-none justify-center">
                  Update Supervisor Password
                </Button>
                <Button variant="ghost" onClick={() => { setSuperAdminVerify(''); setSuperNew(''); setSuperConfirm(''); setSuperError(''); }}>
                  Clear
                </Button>
                <Button variant="ghost" onClick={() => setPwTab(null)}>
                  Back
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Access control notice for non-admin users */}
      {user.role !== 'admin' && (
        <div className="glass bg-white/[0.055] rounded-2xl shadow-sm border border-white/10 p-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/[0.06] flex items-center justify-center">
              <Lock size={20} className="text-slate-400" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-200">Access Restricted</h2>
              <p className="text-xs text-slate-400 mt-0.5">Only the Administrator can view and change passwords. Please contact your administrator if you need a password reset.</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
