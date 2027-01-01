import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BadgeCheck,
  CalendarCheck,
  Car,
  ClipboardList,
  FileText,
  IdCard,
  Mail,
  Package,
  Pencil,
  Phone,
  ShieldCheck,
  UserRound,
  Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { supabase, type Employee } from '@/lib/supabase';
import { useAuth, type PortalUser } from '@/lib/auth';
import { canAccessPage } from '@/lib/permissions';
import { resolveStoredUrl } from '@/lib/r2';
import { formatDate } from '@/lib/format';
import { useI18n } from '@/i18n';
import ProfileEditModal from '@/components/profile/ProfileEditModal';
import type { Page } from '@/components/Layout';

type EmployeeProfile = Pick<Employee, 'id' | 'phone' | 'email' | 'profile_picture' | 'joining_date' | 'status'>;

type HomeCard = {
  key: string;
  label: string;
  value: string;
  detail: string;
  icon: LucideIcon;
  tone: string;
  onClick: () => void;
};

const ACCESS_PAGES: Page[] = [
  'attendance',
  'projects',
  'payments',
  'inventory',
  'supervisor-bills',
  'shared-bills',
  'transport',
  'vehicle-log',
  'voice-proofs',
  'documents',
  'voucher-vault',
  'expenses',
];

const cardTones = [
  { icon: 'text-cyan-300', tile: 'from-cyan-400/25 to-cyan-700/25', edge: 'hover:border-cyan-300/40' },
  { icon: 'text-emerald-300', tile: 'from-emerald-400/25 to-emerald-700/25', edge: 'hover:border-emerald-300/40' },
  { icon: 'text-amber-300', tile: 'from-amber-400/25 to-amber-700/25', edge: 'hover:border-amber-300/40' },
  { icon: 'text-rose-300', tile: 'from-rose-400/25 to-rose-700/25', edge: 'hover:border-rose-300/40' },
  { icon: 'text-sky-300', tile: 'from-sky-400/25 to-sky-700/25', edge: 'hover:border-sky-300/40' },
  { icon: 'text-orange-300', tile: 'from-orange-400/25 to-orange-700/25', edge: 'hover:border-orange-300/40' },
];

function HomeMetricCard({ card }: { card: HomeCard }) {
  return (
    <button
      type="button"
      onClick={card.onClick}
      className={`group relative min-h-[154px] overflow-hidden rounded-[26px] border border-white/10 bg-white/[0.055] p-4 text-start shadow-sm transition-all duration-200 hover:-translate-y-1 hover:bg-white/[0.09] active:translate-y-0 motion-reduce:transition-none ${card.tone}`}
    >
      <span className="absolute end-4 top-4 grid h-8 w-8 place-items-center rounded-full border border-white/10 bg-white/[0.04] text-slate-400 transition-all duration-200 group-hover:border-white/25 group-hover:text-white group-hover:shadow-[0_0_14px_rgba(255,255,255,0.12)]">
        <ArrowUpRight size={16} />
      </span>
      <span className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/10 bg-gradient-to-br shadow-sm">
        <card.icon size={19} className={card.tone.split(' ')[0]} />
      </span>
      <p className="mt-5 truncate text-3xl font-extrabold tracking-tight text-white">{card.value}</p>
      <p className="mt-1 truncate text-sm font-semibold text-slate-200">{card.label}</p>
      <p className="mt-1 truncate text-xs text-slate-400">{card.detail}</p>
    </button>
  );
}

function ProfileInfoRow({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: string }) {
  return (
    <div className="flex min-w-0 items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.035] px-3 py-2.5">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-white/[0.07] text-slate-300">
        <Icon size={15} />
      </span>
      <span className="min-w-0">
        <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">{label}</span>
        <span className="mt-0.5 block truncate text-sm font-semibold text-slate-100">{value}</span>
      </span>
    </div>
  );
}

function initialOf(user: PortalUser): string {
  return (user.display_name || user.username || '?').trim().charAt(0).toUpperCase();
}

export default function NonAdminDashboard({ onNavigate }: { onNavigate: (page: string) => void }) {
  const { user } = useAuth();
  const { t } = useI18n();
  const [employee, setEmployee] = useState<EmployeeProfile | null>(null);
  const [attendanceStatus, setAttendanceStatus] = useState<string | null>(null);
  const [billCount, setBillCount] = useState(0);
  const [sharedBillCount, setSharedBillCount] = useState(0);
  const [vehicleCount, setVehicleCount] = useState(0);
  const [vehicleHistory, setVehicleHistory] = useState(0);
  const [activeProjects, setActiveProjects] = useState(0);
  const [inventoryItems, setInventoryItems] = useState(0);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const today = new Date().toISOString().slice(0, 10);
    const employeeQuery = user.employee_id
      ? supabase.from('employees').select('id, phone, email, profile_picture, joining_date, status').eq('id', user.employee_id).maybeSingle()
      : Promise.resolve({ data: null });

    Promise.all([
      employeeQuery,
      user.employee_id
        ? supabase.from('attendance').select('status').eq('employee_id', user.employee_id).eq('date', today).maybeSingle()
        : Promise.resolve({ data: null }),
      supabase.from('supervisor_bills').select('id').eq('submitted_by', user.display_name || user.username),
      supabase.from('supervisor_bills').select('id').eq('submitted_by', user.display_name || user.username).eq('is_shared', true),
      supabase.from('vehicle_assignments').select('id, returned_at').eq('driver_id', user.id),
      supabase.from('projects').select('id').eq('status', 'active'),
      supabase.from('inventory').select('id'),
    ]).then(([employeeRes, attendanceRes, billsRes, sharedRes, vehicleRes, projectsRes, inventoryRes]) => {
      if (!active) return;
      setEmployee((employeeRes.data as EmployeeProfile | null) ?? null);
      setAttendanceStatus((attendanceRes.data as { status?: string } | null)?.status ?? null);
      setBillCount(billsRes.data?.length ?? 0);
      setSharedBillCount(sharedRes.data?.length ?? 0);
      const assignments = (vehicleRes.data ?? []) as { returned_at: string | null }[];
      setVehicleCount(assignments.filter((row) => !row.returned_at).length);
      setVehicleHistory(assignments.length);
      setActiveProjects(projectsRes.data?.length ?? 0);
      setInventoryItems(inventoryRes.data?.length ?? 0);
      setLoading(false);
    }).catch(() => {
      if (active) setLoading(false);
    });

    return () => { active = false; };
  }, [user]);

  useEffect(() => {
    if (!user) return;
    const path = user.avatar_path || employee?.profile_picture;
    if (!path) { setAvatarUrl(null); return; }
    let active = true;
    resolveStoredUrl(path, 'documents')
      .then((url) => { if (active) setAvatarUrl(url); })
      .catch(() => { if (active) setAvatarUrl(null); });
    return () => { active = false; };
  }, [user, employee?.profile_picture]);

  const accessPages = useMemo(
    () => ACCESS_PAGES.filter((page) => user && canAccessPage(user, page)),
    [user],
  );

  const roleLabel = user?.role === 'admin' ? t('role.admin') : t('role.supervisor');
  const displayName = user?.display_name || user?.username || '—';
  const firstDestination = accessPages[0] ?? 'dashboard';
  const employeeStatus = employee?.status === 'active' ? t('portalHome.active') : employee?.status || t('portalHome.notLinked');

  const cards = useMemo<HomeCard[]>(() => {
    if (!user) return [];
    const result: HomeCard[] = [
      {
        key: 'access', label: t('portalHome.pages'), value: String(accessPages.length), detail: t('portalHome.openWorkspace'), icon: ClipboardList,
        tone: `${cardTones[0].icon} ${cardTones[0].edge} bg-gradient-to-br ${cardTones[0].tile}`,
        onClick: () => onNavigate(firstDestination),
      },
      {
        key: 'profile', label: t('portalHome.profileReady'), value: employee ? t('portalHome.ready') : t('portalHome.basic'), detail: t('portalHome.profileDetail'), icon: UserRound,
        tone: `${cardTones[1].icon} ${cardTones[1].edge} bg-gradient-to-br ${cardTones[1].tile}`,
        onClick: () => setProfileOpen(true),
      },
    ];
    const add = (card: Omit<HomeCard, 'tone'>, index: number) => {
      const tone = cardTones[index % cardTones.length];
      result.push({ ...card, tone: `${tone.icon} ${tone.edge} bg-gradient-to-br ${tone.tile}` });
    };

    if (canAccessPage(user, 'attendance')) add({ key: 'attendance', label: t('portalHome.attendance'), value: attendanceStatus ? t('portalHome.recorded') : '—', detail: t('portalHome.today'), icon: CalendarCheck, onClick: () => onNavigate('attendance') }, 2);
    if (canAccessPage(user, 'supervisor-bills')) add({ key: 'bills', label: t('portalHome.bills'), value: String(billCount), detail: t('portalHome.submitted'), icon: FileText, onClick: () => onNavigate('supervisor-bills') }, 3);
    if (canAccessPage(user, 'shared-bills')) add({ key: 'shared', label: t('portalHome.sharedBills'), value: String(sharedBillCount), detail: t('portalHome.approved'), icon: Users, onClick: () => onNavigate('shared-bills') }, 4);
    if (canAccessPage(user, 'vehicle-log')) add({ key: 'vehicle', label: t('portalHome.vehicle'), value: String(vehicleCount), detail: t('portalHome.vehicleHistory', { count: String(vehicleHistory) }), icon: Car, onClick: () => onNavigate('vehicle-log') }, 5);
    if (canAccessPage(user, 'projects')) add({ key: 'projects', label: t('portalHome.projects'), value: String(activeProjects), detail: t('portalHome.active'), icon: Users, onClick: () => onNavigate('projects') }, 0);
    if (canAccessPage(user, 'inventory')) add({ key: 'inventory', label: t('portalHome.inventory'), value: String(inventoryItems), detail: t('portalHome.available'), icon: Package, onClick: () => onNavigate('inventory') }, 1);
    return result;
  }, [accessPages.length, attendanceStatus, billCount, employee, firstDestination, inventoryItems, onNavigate, sharedBillCount, t, user, vehicleCount, vehicleHistory, activeProjects]);

  if (!user) return null;

  return (
    <div className="w-full min-w-0 space-y-5 md:space-y-6">
      <section className="glass-strong relative overflow-hidden rounded-[30px] border border-white/10 p-4 sm:p-6 md:p-7">
        <div className="clay-only absolute -end-12 -top-16 h-44 w-44 rounded-full bg-white/35 blur-3xl" aria-hidden="true" />
        <div className="clay-only absolute -bottom-20 start-1/3 h-40 w-40 rounded-full bg-cyan-300/20 blur-3xl" aria-hidden="true" />
        <div className="relative flex flex-col gap-5 md:flex-row md:items-start">
          <div className="flex min-w-0 flex-1 items-center gap-4 sm:gap-5">
            <div className="relative shrink-0">
              {avatarUrl ? (
                <img src={avatarUrl} alt={displayName} className="h-24 w-24 rounded-[26px] object-cover ring-2 ring-cyan-300/40 shadow-[0_0_24px_rgba(34,211,238,0.18)] sm:h-32 sm:w-32" />
              ) : (
                <div className="grid h-24 w-24 place-items-center rounded-[26px] bg-gradient-to-br from-cyan-300 to-teal-600 text-4xl font-extrabold text-white ring-2 ring-cyan-300/40 shadow-[0_0_24px_rgba(34,211,238,0.18)] sm:h-32 sm:w-32 sm:text-5xl">
                  {initialOf(user)}
                </div>
              )}
              <span className="absolute -bottom-2 -end-2 grid h-8 w-8 place-items-center rounded-xl border border-white/20 bg-emerald-500 text-white shadow-lg" title={t('portalHome.active')}>
                <BadgeCheck size={16} />
              </span>
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-cyan-300">{t('portalHome.welcome')}</p>
              <h1 className="mt-1 truncate text-2xl font-extrabold tracking-tight text-white sm:text-3xl">{displayName}</h1>
              <p className="mt-1 inline-flex max-w-full items-center gap-1.5 truncate rounded-full border border-amber-300/25 bg-amber-400/10 px-2.5 py-1 text-xs font-bold text-amber-200">
                <ShieldCheck size={13} /> {roleLabel}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setProfileOpen(true)}
            className="inline-flex shrink-0 items-center justify-center gap-2 self-stretch rounded-2xl border border-white/10 bg-white/[0.06] px-4 py-2.5 text-sm font-semibold text-slate-200 transition-all hover:border-amber-300/40 hover:bg-amber-400/10 hover:text-white active:scale-[0.98] md:self-start"
          >
            <Pencil size={15} /> {t('portalHome.editProfile')}
          </button>
        </div>

        <div className="relative mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <ProfileInfoRow icon={IdCard} label={t('portalHome.accountId')} value={user.username} />
          <ProfileInfoRow icon={Phone} label={t('portalHome.phone')} value={employee?.phone || t('portalHome.notAdded')} />
          <ProfileInfoRow icon={Mail} label={t('portalHome.email')} value={employee?.email || t('portalHome.notAdded')} />
        </div>

        <div className="relative mt-3 grid grid-cols-3 gap-2">
          <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-2.5 py-2.5 text-center">
            <p className="truncate text-[10px] font-bold uppercase tracking-wider text-slate-500">{t('portalHome.employeeId')}</p>
            <p className="mt-1 truncate text-xs font-extrabold text-slate-100">{employee?.id ? employee.id.slice(0, 8).toUpperCase() : '—'}</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-2.5 py-2.5 text-center">
            <p className="truncate text-[10px] font-bold uppercase tracking-wider text-slate-500">{t('portalHome.access')}</p>
            <p className="mt-1 truncate text-xs font-extrabold text-slate-100">{accessPages.length} {t('portalHome.sections')}</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-2.5 py-2.5 text-center">
            <p className="truncate text-[10px] font-bold uppercase tracking-wider text-slate-500">{t('portalHome.status')}</p>
            <p className="mt-1 truncate text-xs font-extrabold text-emerald-300">{employeeStatus}</p>
          </div>
        </div>
      </section>

      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-300">{t('portalHome.overview')}</p>
          <h2 className="mt-1 text-xl font-extrabold text-white sm:text-2xl">{t('portalHome.workspace')}</h2>
        </div>
        {loading && <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/20 border-t-cyan-300" />}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:gap-4">
        {cards.map((card) => <HomeMetricCard key={card.key} card={card} />)}
      </div>

      <ProfileEditModal open={profileOpen} onClose={() => setProfileOpen(false)} />
    </div>
  );
}
