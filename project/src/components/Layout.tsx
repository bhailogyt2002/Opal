import { useState, useEffect } from 'react';
import {
  LayoutDashboard,
  Users,
  CalendarCheck,
  Building2,
  Receipt,
  Package,
  Wallet,
  Menu,
  X,
  LogOut,
  KeyRound,
  Settings as SettingsIcon,
  Globe,
  Share2,
  Inbox,
  FileUp,
  ClipboardCheck,
  Truck,
  Car,
  Lock,
  FileSignature,
  Pencil,
  MoreHorizontal,
  ChevronRight,
  Sun,
  Moon,
  Palette,
  Check,
  UserCog,
  AudioLines,
  Search,
  Activity,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { canAccessPage } from '@/lib/permissions';
import { useI18n, type TranslationKey } from '@/i18n';
import { CompactLanguageSwitcher } from '@/components/ui/LanguageSwitcher';
import { getLogoUrl } from '@/lib/branding';
import { resolveStoredUrl } from '@/lib/r2';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/FormField';
import DocumentExpiryBell from '@/components/notifications/DocumentExpiryBell';
import ProfileEditModal from '@/components/profile/ProfileEditModal';
import { useUiTheme, type UiTheme } from '@/lib/uiTheme';

export type Page =
  | 'dashboard'
  | 'employees'
  | 'attendance'
  | 'projects'
  | 'payments'
  | 'inventory'
  | 'expenses'
  | 'quotes'
  | 'website'
  | 'social-media'
  | 'settings'
  | 'supervisor-bills'
  | 'shared-bills'
  | 'bill-inbox'
  | 'transport'
  | 'vehicle-log'
  | 'voice-proofs'
  | 'petty-cash'
  | 'documents'
  | 'voucher-vault'
  | 'portal-users'
  | 'activity-log';

type NavItem = {
  id: Page;
  labelKey?: TranslationKey;
  label?: string;
  icon: typeof LayoutDashboard;
  accent: string;
  supervisorOnly?: boolean;
  adminOnly?: boolean;
};

const allNavItems: NavItem[] = [
  { id: 'dashboard', labelKey: 'nav.dashboard', icon: LayoutDashboard, accent: 'from-sky-400 to-blue-600 shadow-blue-500/40' },
  { id: 'employees', labelKey: 'nav.employees', icon: Users, accent: 'from-emerald-400 to-emerald-600 shadow-emerald-500/40' },
  { id: 'attendance', labelKey: 'nav.attendance', icon: CalendarCheck, accent: 'from-cyan-400 to-cyan-600 shadow-cyan-500/40' },
  { id: 'projects', labelKey: 'nav.projects', icon: Building2, accent: 'from-blue-400 to-blue-700 shadow-blue-600/40' },
  { id: 'payments', labelKey: 'nav.payments', icon: Receipt, accent: 'from-rose-400 to-rose-600 shadow-rose-500/40' },
  { id: 'inventory', labelKey: 'nav.inventory', icon: Package, accent: 'from-orange-400 to-orange-600 shadow-orange-500/40' },
  { id: 'supervisor-bills', labelKey: 'nav.submitBills', icon: FileUp, accent: 'from-teal-400 to-teal-600 shadow-teal-500/40', supervisorOnly: true },
  { id: 'shared-bills', labelKey: 'nav.sharedBills', icon: Share2, accent: 'from-cyan-400 to-teal-600 shadow-cyan-500/40', supervisorOnly: true },
  { id: 'transport', labelKey: 'nav.transport', icon: Truck, accent: 'from-yellow-400 to-amber-500 shadow-yellow-500/40' },
  { id: 'vehicle-log', labelKey: 'nav.myVehicle', icon: Car, accent: 'from-red-400 to-red-600 shadow-red-500/40' },
  { id: 'voice-proofs', labelKey: 'nav.voiceProofs', icon: AudioLines, accent: 'from-pink-400 to-rose-600 shadow-pink-500/40' },
  { id: 'petty-cash', labelKey: 'nav.pettyCash', icon: Wallet, accent: 'from-sky-400 to-blue-700 shadow-sky-500/40' },
  { id: 'documents', labelKey: 'nav.documents', icon: Lock, accent: 'from-slate-400 to-slate-600 shadow-slate-500/40' },
  { id: 'voucher-vault', labelKey: 'nav.voucherVault', icon: FileSignature, accent: 'from-lime-400 to-green-600 shadow-lime-500/40' },
  { id: 'expenses', labelKey: 'nav.expenses', icon: Wallet, accent: 'from-green-400 to-emerald-700 shadow-green-500/40' },
  { id: 'bill-inbox', labelKey: 'nav.billApprovals', icon: ClipboardCheck, accent: 'from-teal-400 to-emerald-600 shadow-teal-600/40' },
  { id: 'quotes', labelKey: 'nav.quoteRequests', icon: Inbox, accent: 'from-sky-400 to-sky-700 shadow-sky-600/40' },
  { id: 'website', labelKey: 'nav.websiteCms', icon: Globe, accent: 'from-sky-300 to-cyan-600 shadow-sky-500/40' },
  { id: 'social-media', labelKey: 'nav.socialMedia', icon: Share2, accent: 'from-pink-400 to-fuchsia-600 shadow-pink-600/40' },
  { id: 'portal-users', labelKey: 'nav.portalUsers', icon: UserCog, accent: 'from-red-400 to-rose-700 shadow-red-600/40' },
  { id: 'activity-log', label: 'Activity Log', icon: Activity, accent: 'from-amber-400 to-orange-600 shadow-amber-500/40', adminOnly: true },
  { id: 'settings', labelKey: 'nav.settings', icon: SettingsIcon, accent: 'from-zinc-400 to-zinc-600 shadow-zinc-500/40' },
];

type Props = {
  current: Page;
  onNavigate: (p: Page) => void;
  onExitPortal: () => void;
  children: React.ReactNode;
};

const THEME_OPTIONS: { id: UiTheme; label: string; shortLabel: string }[] = [
  { id: 'classic', label: 'Classic', shortLabel: 'Classic' },
  { id: 'clay', label: '3D Clay', shortLabel: '3D Clay' },
  { id: 'ocean-glass', label: 'Ocean Glass', shortLabel: 'Glass' },
];

function ThemeSwitcher({ className = '' }: { className?: string }) {
  const { uiTheme, setUiTheme } = useUiTheme();

  return (
    <div
      role="group"
      aria-label="Theme"
      className={`inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 p-1 backdrop-blur-sm ${className}`}
    >
      {THEME_OPTIONS.map((opt) => {
        const active = uiTheme === opt.id;
        const activeStyle =
          opt.id === 'ocean-glass'
            ? 'bg-gradient-to-b from-cyan-400 to-sky-600 text-white shadow-lg shadow-cyan-500/35'
            : 'bg-gradient-to-b from-amber-400 to-amber-600 text-white shadow-lg shadow-amber-500/30';
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => setUiTheme(opt.id)}
            aria-pressed={active}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-all active:scale-[0.96] ${
              active
                ? activeStyle
                : 'text-slate-400 hover:text-white hover:bg-white/10'
            }`}
          >
            {active ? <Check size={12} /> : <Palette size={12} />}
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

function MiniThemeSwitcher() {
  const { uiTheme, setUiTheme } = useUiTheme();
  return (
    <div
      role="group"
      aria-label="Theme"
      className="inline-flex shrink-0 items-center rounded-full border border-white/10 bg-white/5 p-0.5 backdrop-blur-sm"
    >
      {THEME_OPTIONS.map((opt) => {
        const active = uiTheme === opt.id;
        const activeStyle =
          opt.id === 'ocean-glass'
            ? 'bg-gradient-to-b from-cyan-400 to-sky-600 text-white shadow shadow-cyan-500/40'
            : 'bg-gradient-to-b from-amber-400 to-amber-600 text-white shadow shadow-amber-500/40';
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => setUiTheme(opt.id)}
            aria-pressed={active}
            aria-label={opt.label}
            className={`whitespace-nowrap rounded-full px-2 py-[3px] text-[10px] font-semibold leading-none transition-
all active:scale-[0.96] ${
              active
                ? activeStyle
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {opt.shortLabel}
          </button>
        );
      })}
    </div>
  );
}

export default function Layout({ current, onNavigate, onExitPortal, children }: Props) {
  const { user, logout, changePassword } = useAuth();
  const { t } = useI18n();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [mobileSearch, setMobileSearch] = useState('');
  const [pwModalOpen, setPwModalOpen] = useState(false);
  const [pwForm, setPwForm] = useState({ old: '', new: '', confirm: '' });
  const [pwError, setPwError] = useState('');
  const [pwLoading, setPwLoading] = useState(false);
  const [pwSuccess, setPwSuccess] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [logoUrl, setLogoUrl] = useState('/assets/Mono_White_BG.jpeg');
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem('theme');
    return saved === 'light' ? 'light' : 'dark';
  });

  useEffect(() => {
    document.documentElement.classList.toggle('light-mode', theme === 'light');
    document.documentElement.classList.add('overflow-x-hidden');
    localStorage.setItem('theme', theme);
  }, [theme]);

  useEffect(() => {
    let mounted = true;
    const path = user?.avatar_path;
    if (!path) { setAvatarUrl(null); return; }
    resolveStoredUrl(path, 'documents')
      .then((url) => { if (mounted) setAvatarUrl(url); })
      .catch(() => { if (mounted) setAvatarUrl(null); });
    return () => { mounted = false; };
  }, [user?.avatar_path]);

  useEffect(() => {
    let mounted = true;
    getLogoUrl().then((url) => { if (mounted) setLogoUrl(url); }).catch(() => {});
    return () => { mounted = false; };
  }, [current]);

  const getNavLabel = (item: NavItem) => item.label ?? (item.labelKey ? t(item.labelKey) : item.id);

  const navItems = allNavItems.filter((item) => {
    if (item.adminOnly) return user?.role === 'admin';
    if (item.supervisorOnly) return user?.role === 'supervisor';
    return canAccessPage(user, item.id);
  });

  const MOBILE_PRIMARY: Page[] = ['dashboard', 'employees', 'attendance', 'inventory', 'vehicle-log'];
  const primary = MOBILE_PRIMARY.filter((id) => navItems.some((n) => n.id === id));
  const fallback = navItems.filter((n) => !primary.includes(n.id));
  const tabLimit = user?.role === 'supervisor' ? 3 : 4;
  const mobileTabIds = [...primary, ...fallback.map((n) => n.id)].slice(0, tabLimit);
  const mobileTabs = mobileTabIds
    .map((id) => navItems.find((n) => n.id === id))
    .filter((n): n is NavItem => Boolean(n));

  const filteredMobileNavItems = navItems.filter((item) =>
    getNavLabel(item).toLowerCase().includes(mobileSearch.trim().toLowerCase())
  );

  const handlePwSubmit = async () => {
    setPwError('');
    setPwSuccess(false);
    if (pwForm.new.length < 6) { setPwError('New password must be at least 6 characters.'); return; }
    if (pwForm.new !== pwForm.confirm) { setPwError('Passwords do not match.'); return; }
    setPwLoading(true);
    const ok = await changePassword(pwForm.old, pwForm.new);
    setPwLoading(false);
    if (ok) {
      setPwSuccess(true);
      setPwForm({ old: '', new: '', confirm: '' });
      setTimeout(() => { setPwModalOpen(false); setPwSuccess(false); }, 2000);
    } else {
      setPwError('Current password is incorrect.');
    }
  };

  const themeToggleBtn = (
    <button
      type="button"
      onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
      className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-all"
      aria-label="Toggle theme"
      title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
    >
      {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  );

  const sidebar = (
    <aside className="sidebar flex h-full w-64 flex-col border-e border-white/10 bg-ink-900/80 backdrop-blur-2xl safe-top-inset">
      <div className="flex items-center gap-3 px-6 py-5 border-b border-white/10">
        <button onClick={() => { onNavigate('dashboard'); setMobileOpen(false); }} className="flex items-center gap-3 text-start" aria-label="Go to Dashboard">
          <img src={logoUrl} alt="Aura Stone Technical Services LLC logo" className="w-10 h-10 rounded-xl object-cover ring-1 ring-white/15 shadow-lg shadow-amber-500/20" />
          <div>
            <h1 className="text-white font-bold text-base leading-tight tracking-wide">AURASTONE</h1>
            <p className="text-slate-400 text-xs">{t('portal.subtitle')}</p>
          </div>
        </button>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {navItems.map((item) => {
          const active = current === item.id;
          return (
            <button
              key={item.id}
              onClick={() => {
                onNavigate(item.id);
                setMobileOpen(false);
                setMoreOpen(false);
              }}
              className={`group relative w-full flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium leading-none transition-all duration-200 ${
                active
                  ? 'bg-amber-500/15 text-white ring-1 ring-amber-400/30'
                  : 'text-slate-300 hover:text-white hover:bg-white/10 hover:translate-x-0.5'
              }`}
            >
              {active && (
                <span className="absolute inset-y-1 -start-1 w-1 rounded-full bg-amber-300 shadow-[0_0_12px_2px_rgba(251,191,36,0.65)]" />
              )}
              <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-gradient-to-br shadow-sm ring-1 ring-white/25 transition-all duration-200 group-hover:scale-110 group-hover:shadow-[0_0_10px_1px_rgba(255,255,255,0.35)] ${item.accent}`}>
                <item.icon size={13} className="text-white drop-shadow-sm" />
              </span>
              <span className="truncate">{getNavLabel(item)}</span>
            </button>
          );
        })}
      </nav>

      <div className="px-3 py-3 border-t border-white/10 space-y-1">
        <button onClick={onExitPortal} className="w-full flex items-center gap-3 px-3.5 py-2 rounded-xl text-sm font-medium text-slate-300 hover:text-white hover:bg-white/10 transition-all">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-slate-400 to-slate-600 shadow-md shadow-slate-500/30 ring-1 ring-white/25">
            <Globe size={14} className="text-white" />
          </span>
          {t('nav.backToWebsite')}
        </button>
        <button
          onClick={() => { setProfileOpen(true); setMobileOpen(false); }}
          title="Edit profile"
          className="group w-full flex items-center gap-2.5 px-2.5 py-2.5 rounded-xl glass bg-white/[0.04] border border-white/10 hover:bg-white/[0.09] hover:border-white/20 transition-all text-start"
        >
          {avatarUrl ? (
            <img src={avatarUrl} alt={user?.display_name || 'Profile'} className="w-9 h-9 rounded-xl object-cover ring-1 ring-white/15 flex-shrink-0" />
          ) : (
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center text-white font-bold text-sm flex-shrink-0 ring-1 ring-white/15">
              {(user?.display_name || user?.username || '?').charAt(0).toUpperCase()}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-white truncate">{user?.display_name || user?.username}</p>
            <p className="text-[11px] text-slate-400">{user?.role === 'admin' ? t('role.admin') : t('role.supervisor')}</p>
          </div>
          <Pencil size={13} className="text-slate-400 group-hover:text-amber-300 transition-colors flex-shrink-0" />
        </button>
        <button onClick={() => { logout(); onExitPortal(); }} className="sidebar-signout w-full flex items-center gap-3 px-3.5 py-2 rounded-xl text-sm font-medium text-slate-400 hover:text-red-300 hover:bg-red-500/10 transition-all">
          <LogOut size={16} /> {t('nav.signOut')}
        </button>
      </div>
    </aside>
  );

  return (
    <div className="min-h-screen portal-canvas flex overflow-x-hidden max-w-full">
      <div className="hidden lg:block sticky top-0 h-screen flex-shrink-0">{sidebar}</div>

      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-40">
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
          <div className="absolute left-0 top-0 h-full animate-[slideInEnd_0.3s_cubic-bezier(0.22,1,0.36,1)]">{sidebar}
</div>
        </div>
      )}

      <div className="flex-1 min-w-0 max-w-full flex flex-col overflow-x-hidden">
        {/* Desktop top bar */}
        <div className="hidden lg:flex dark-chrome sticky top-0 z-30 items-center justify-between gap-3 bg-ink-900/70 backdrop-blur-xl border-b border-white/10 px-6 lg:px-8 h-16">
          <div className="min-w-0">
            <ThemeSwitcher />
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <CompactLanguageSwitcher />
            {themeToggleBtn}
            <DocumentExpiryBell />
          </div>
        </div>

        {/* Tablet top bar */}
        <div className="hidden md:flex lg:hidden dark-chrome sticky top-0 z-30 items-center justify-between gap-2 bg-ink-900/85 backdrop-blur-xl border-b border-white/10 pb-3 safe-top-bar">
          <button onClick={() => setMobileOpen(true)} className="text-white p-1 shrink-0" aria-label="Open menu">
            {mobileOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
          <button onClick={() => { onNavigate('dashboard'); setMobileOpen(false); }} className="flex items-center gap-2 min-w-0" aria-label="Go to Dashboard">
            <img src={logoUrl} alt="Aura Stone Technical Services LLC logo" className="w-7 h-7 rounded-lg object-cover shrink-0" />
            <span className="text-white font-bold text-sm tracking-wide truncate">AURASTONE</span>
          </button>
          <div className="flex items-center gap-1 shrink-0">
            <ThemeSwitcher />
            <DocumentExpiryBell variant="dark" />
            <CompactLanguageSwitcher />
            {themeToggleBtn}
          </div>
        </div>

        {/* Compact phone top bar */}
        <div className="md:hidden dark-chrome sticky top-0 z-30 bg-ink-900/85 backdrop-blur-xl border-b border-white/10 pb-2.5 safe-top-bar">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <button onClick={() => { onNavigate('dashboard'); setMobileOpen(false); }} className="flex items-center gap-1.5 min-w-0" aria-label="Go to Dashboard">
              <img src={logoUrl} alt="Aura Stone Technical Services LLC logo" className="w-8 h-8 rounded-lg object-cover ring-1 ring-white/15 shrink-0" />
              <div className="min-w-0 hidden xs:block">
                <p className="text-white font-bold text-sm tracking-wide leading-tight whitespace-nowrap">AURASTONE</p>
                <p className="text-[10px] text-slate-400 leading-tight truncate">{t('portal.subtitle')}</p>
              </div>
              <MiniThemeSwitcher />
            </button>
            <div className="flex items-center gap-1 shrink-0">
              <CompactLanguageSwitcher />
              <DocumentExpiryBell variant="dark" />
              {themeToggleBtn}
            </div>
          </div>
        </div>

        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full overflow-x-hidden safe-main-bottom">
          <div key={current} className="animate-fadeUp min-w-0 max-w-full">{children}</div>
        </main>
      </div>

      {/* Mobile bottom tab bar — phones only */}
      <nav className="mobile-tabbar dark-chrome md:hidden fixed inset-x-0 bottom-0 z-40 rounded-t-[20px]">
        <div className={mobileTabs.length === 3 ? 'grid grid-cols-4' : 'grid grid-cols-5'}>
          {mobileTabs.map((item) => {
            const active = current === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onNavigate(item.id)}
                className={`relative flex min-h-[56px] flex-col items-center justify-center gap-1 px-1 py-2 text-[10px] font-semibold transition-colors duration-200 ${
                  active ? 'text-amber-300' : 'text-slate-400 active:text-white'
                }`}
              >
                {active && (
                  <span className="absolute top-0 w-8 h-0.5 rounded-full bg-amber-300 shadow-[0_0_10px_2px_rgba(251,191,36,0.6)]" />
                )}
                <item.icon size={22} className={active ? 'drop-shadow-[0_0_8px_rgba(251,191,36,0.45)]' : ''} />
                <span className="truncate max-w-full">{getNavLabel(item)}</span>
              </button>
            );
          })}
          <button
            onClick={() => { setMobileSearch(''); setMoreOpen(true); }}
            className={`flex min-h-[56px] flex-col items-center justify-center gap-1 px-1 py-2 text-[10px] font-semibold transition-colors duration-200 ${
              moreOpen ? 'text-amber-300' : 'text-slate-400 active:text-white'
            }`}
          >
            <MoreHorizontal size={22} />
            <span className="truncate max-w-full">{t('nav.more')}</span>
          </button>
        </div>
      </nav>

      {/* More sheet: full portal page list matching desktop sidebar + quick search */}
      {moreOpen && (
        <div className="md:hidden fixed inset-0 z-50">
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm animate-fadeIn" onClick={() => setMoreOpen(false)} />
          <div className="absolute inset-x-0 bottom-0 rounded-t-3xl glass-strong border-t border-white/15 px-5 pt-4 safe-sheet-pad animate-[sheetUp_0.3s_cubic-bezier(0.22,1,0.36,1)] max-h-[82vh] flex flex-col">
            <div className="flex justify-center mb-3 shrink-0">
              <span className="w-10 h-1 rounded-full bg-white/25" />
            </div>

            <div className="flex items-center gap-3 mb-3 pb-3 border-b border-white/10 shrink-0">
              {avatarUrl ? (
                <img src={avatarUrl} alt={user?.display_name || 'Profile'} className="w-11 h-11 rounded-xl object-cover ring-1 ring-white/15" />
              ) : (
                <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center text-white font-bold ring-1 ring-white/15">
                  {(user?.display_name || user?.username || '?').charAt(0).toUpperCase()}
                </div>
              )}
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-white truncate">{user?.display_name || user?.username}</p>
                <p className="text-xs text-slate-400">{user?.role === 'admin' ? t('role.admin') : t('role.supervisor')}</p>
              </div>
              <button onClick={() => { setProfileOpen(true); setMoreOpen(false); }} className="p-2 rounded-xl glass bg-white/[0.05] border border-white/10 text-slate-300" aria-label="Edit profile">
                <Pencil size={15} />
              </button>
            </div>

            {/* Quick page search bar */}
            <div className="relative mb-3 shrink-0">
              <Search size={15} className="absolute start-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-
none" />
              <input
                type="text"
                value={mobileSearch}
                onChange={(e) => setMobileSearch(e.target.value)}
                placeholder="Search pages..."
                className="w-full rounded-xl border border-white/15 bg-white/[0.07] ps-9 pe-8 py-2.5 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-400/50"
              />
              {mobileSearch && (
                <button
                  type="button"
                  onClick={() => setMobileSearch('')}
                  className="absolute end-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-1"
                  aria-label="Clear search"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {/* Scrollable PC-matched navigation list */}
            <div className="flex-1 overflow-y-auto space-y-1.5 pe-0.5 pb-2">
              {filteredMobileNavItems.map((item) => {
                const active = current === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      onNavigate(item.id);
                      setMoreOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
                      active
                        ? 'bg-amber-500/15 text-white ring-1 ring-amber-400/35'
                        : 'text-slate-200 hover:bg-white/[0.07] border border-transparent'
                    }`}
                  >
                    <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br shadow-sm ring-1 ring-white/25 ${item.accent}`}>
                      <item.icon size={15} className="text-white drop-shadow-sm" />
                    </span>
                    <span className="truncate">{getNavLabel(item)}</span>
                    <ChevronRight size={16} className="ms-auto text-slate-500 shrink-0" />
                  </button>
                );
              })}

              {filteredMobileNavItems.length === 0 && (
                <p className="text-center text-xs text-slate-400 py-4">No matching pages</p>
              )}

              <div className="pt-2 mt-2 border-t border-white/10 space-y-1">
                {user?.role === 'admin' && (
                  <button onClick={() => { setPwModalOpen(true); setMoreOpen(false); }} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-slate-200 hover:bg-white/[0.07]">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-amber-400 to-amber-600 shadow-sm ring-1 ring-white/25">
                      <KeyRound size={15} className="text-white" />
                    </span>
                    {t('nav.changePassword')}
                  </button>
                )}
                <button onClick={() => { onExitPortal(); setMoreOpen(false); }} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-slate-200 hover:bg-white/[0.07]">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-slate-400 to-slate-600 shadow-sm ring-1 ring-white/25">
                    <Globe size={15} className="text-white" />
                  </span>
                  {t('nav.backToWebsite')}
                </button>
                <button onClick={() => { logout(); onExitPortal(); }} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-red-300 hover:bg-red-500/10">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-rose-500 to-red-700 shadow-sm ring-1 ring-white/25">
                    <LogOut size={15} className="text-white" />
                  </span>
                  {t('nav.signOut')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ProfileEditModal
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
      />

      <Modal open={pwModalOpen} onClose={() => { setPwModalOpen(false); setPwError(''); setPwSuccess(false); }} title="Change Password"
        footer={
          <>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setPwModalOpen(false)}>Cancel</Button>
              <Button onClick={handlePwSubmit} loading={pwLoading}>Update Password</Button>
            </div>
          </>
        }
      >
        <div className="space-y-4">
          {pwSuccess && (
            <div className="p-3 rounded-xl bg-emerald-500/10 text-emerald-300 text-sm font-medium">
              Password changed successfully!
            </div>
          )}
          <Field label="Current Password">
            <Input type="password" value={pwForm.old} onChange={(e) => setPwForm({ ...pwForm, old: e.target.value })} placeholder="Enter current password" />
          </Field>
          <Field label="New Password">
            <Input type="password" value={pwForm.new} onChange={(e) => setPwForm({ ...pwForm, new: e.target.value })} placeholder="At least 6 characters" />
          </Field>
          <Field label="Confirm New Password">
            <Input type="password" value={pwForm.confirm} onChange={(e) => setPwForm({ ...pwForm, confirm: e.target.value })} placeholder="Re-enter new password" />
          </Field>
          {pwError && <p className="text-sm text-red-400">{pwError}</p>}
        </div>
      </Modal>
    </div>
  );
}              