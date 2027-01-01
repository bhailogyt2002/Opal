import { useEffect, useMemo, useState } from 'react';
import {
  Users,
  Building2,
  Receipt,
  Wallet,
  Package,
  CalendarCheck,
  TrendingUp,
  AlertTriangle,
  Truck,
  ClipboardCheck,
  ChevronRight,
  Search,
  Sparkles,
  Bell,
  Layers,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { workStateOn } from '@/lib/employeeAvailability';
import { formatCurrency, formatDate, monthOptions, todayStr } from '@/lib/format';
import PrivacyToggle, { HIDDEN_AMOUNT } from '@/components/ui/PrivacyToggle';
import { useAmountPrivacy } from '@/lib/useAmountPrivacy';
import { useStickyNotesState, StickyNotesStrip, StickyNotesComposer } from '@/components/dashboard/StickyNotes';
import LanguageSwitcher from '@/components/ui/LanguageSwitcher';
import { useI18n } from '@/i18n';

type Tone = 'mint' | 'sky' | 'sand' | 'blush' | 'lilac' | 'teal';

type StatCardProps = {
  label: string;
  value: string;
  subtext?: string;
  icon: typeof Users;
  tone: Tone;
  onClick: () => void;
};

function StatCard({ label, value, subtext, icon: Icon, tone, onClick }: StatCardProps) {
  return (
    <button
      type="button"
      data-tone={tone}
      onClick={onClick}
      className="stat-card group relative w-full min-w-0 overflow-hidden rounded-3xl p-3.5 md:p-5 text-left clay-hover transition-all duration-200 hover:-translate-y-1 active:translate-y-0 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/50 cursor-pointer"
    >
      <div className="clay-only absolute -right-8 -top-8 h-24 w-24 rounded-full bg-white/40 blur-2xl" aria-hidden="true" />
      <div className="relative mb-3 flex items-start justify-between gap-2">
        <span className="icon-tile stat-tile h-9 w-9 md:h-11 md:w-11 shrink-0">
          <Icon size={17} className={`md:hidden stat-icon-${tone}`} />
          <Icon size={20} className={`hidden md:block stat-icon-${tone}`} />
        </span>
        <ChevronRight
          size={17}
          className="hidden md:block shrink-0 text-slate-500 opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-200"
        />
      </div>
      <p className="stat-value relative text-xl md:text-2xl font-extrabold tracking-tight truncate">{value}</p>
      <p className="stat-label relative mt-0.5 text-[11px] md:text-sm font-semibold leading-snug line-clamp-2">{label}</p>
      {subtext && <p className="stat-sub relative mt-1 text-[10px] md:text-xs font-medium leading-snug line-clamp-2">{subtext}</p>}
    </button>
  );
}

type EmployeeCounts = { active: number; inactive: number; total: number };

function EmployeeSummaryCard({ counts, onClick, label }: { counts: EmployeeCounts; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      data-tone="herd"
      onClick={onClick}
      className="stat-card tone-herd group relative col-span-2 w-full min-w-0 overflow-hidden rounded-3xl p-4 md:p-5 text-left clay-hover transition-all duration-200 hover:-translate-y-1 active:translate-y-0 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/50 cursor-pointer"
    >
      <div className="clay-only absolute -right-8 -top-8 h-24 w-24 rounded-full bg-white/45 blur-2xl" aria-hidden="true" />
      <div className="relative mb-3.5 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-3">
          <span className="icon-tile stat-tile h-9 w-9 md:h-11 md:w-11 shrink-0">
            <Users size={18} className="md:hidden stat-icon-herd" />
            <Users size={20} className="hidden md:block stat-icon-herd" />
          </span>
          <p className="stat-value text-xs md:text-sm font-bold truncate">{label}</p>
        </div>
        <ChevronRight
          size={17}
          className="hidden md:block shrink-0 text-slate-500 opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-200"
        />
      </div>
      <div className="relative grid grid-cols-3 gap-2 md:gap-3">
        {[
          { k: 'active', v: counts.active, border: false },
          { k: 'inactive', v: counts.inactive, border: false },
          { k: 'total', v: counts.total, border: true },
        ].map((row) => (
          <div key={row.k} className={row.border ? 'border-s border-white/10 ps-3 min-w-0' : 'min-w-0'}>
            <p className="stat-sub text-[10px] md:text-[11px] font-bold uppercase tracking-wide truncate">{row.k}</p>
            <p className="stat-value text-xl md:text-2xl font-extrabold">{row.v}</p>
          </div>
        ))}
      </div>
    </button>
  );
}

type ModuleCardProps = {
  label: string;
  description: string;
  icon: typeof Users;
  tone: Tone;
  onClick: () => void;
};

function ModuleCard({ label, description, icon: Icon, tone, onClick }: ModuleCardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex w-full min-w-0 items-center gap-4 rounded-3xl glass glass-hover p-4 text-left transition-all duration-200 hover:-translate-y-1 active:translate-y-0 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/50 cursor-pointer"
    >
      <span className="icon-tile stat-tile h-11 w-11 shrink-0">
        <Icon size={20} className={`stat-icon-${tone}`} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="stat-value block font-bold truncate">{label}</span>
        <span className="stat-label mt-0.5 block text-sm leading-snug line-clamp-2">{description}</span>
      </span>
      <ChevronRight size={18} className="stat-sub shrink-0 group-hover:translate-x-0.5 transition-all duration-200" />
    </button>
  );
}

type CrewMember = { id: string; name: string; role: string | null; present: boolean };

function CrewRow({ member, index }: { member: CrewMember; index: number }) {
  const initials = member.name.trim().charAt(0).toUpperCase() || '?';
  return (
    <div className="flex min-w-0 items-center gap-3 rounded-2xl glass-soft px-3 py-2.5">
      <span
        className={`crew-tile tile-${index % 6} flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl font-bold`}
      >
        {initials}
      </span>
      <span className="min-w-0 flex-1">
        <span className="stat-value block truncate text-sm font-bold">{member.name}</span>
        <span className="stat-sub block truncate text-xs">{member.role || '—'}</span>
      </span>
      <span
        className={`shrink-0 rounded-full border border-white/10 px-2.5 py-1 text-[10px] font-bold ${
          member.present ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/5 text-slate-400'
        }`}
      >
        {member.present ? '●' : '○'}
      </span>
    </div>
  );
}

export default function Dashboard({ onNavigate }: { onNavigate: (p: string) => void }) {
  const { t } = useI18n();
  const [stats, setStats] = useState({
    employees: { active: 0, inactive: 0, total: 0 },
    activeProjects: 0,
    monthPayments: 0,
    monthExpenses: 0,
    inventoryItems: 0,
    lowStockItems: 0,
    todayPresent: 0,
    todayTotal: 0,
  });
  const [recentPayments, setRecentPayments] = useState<{ voucher_no: string; client_name: string; amount: number; payment_date: string; currency: string }[]>([]);
  const [recentProjects, setRecentProjects] = useState<{ name: string; status: string; location: string; client_name: string }[]>([]);
  const [crew, setCrew] = useState<CrewMember[]>([]);
  const [trend, setTrend] = useState<{ label: string; income: number; outgoing: number }[]>([]);
  const [loading, setLoading] = useState(true);
  const { visible: showAmounts, toggle: toggleAmounts } = useAmountPrivacy();
  const [query, setQuery] = useState('');
  const stickyNotes = useStickyNotesState();
  const currentMonth = monthOptions(1)[0];

  useEffect(() => {
    (async () => {
      const [empRes, projRes, payRes, expRes, invRes, attRes] = await Promise.all([
        supabase.from('employees').select('id, name, role, status, joining_date, inactive_date, leave_start_date, rejoin_date'),
        supabase.from('projects').select('id, name, status, location, client_name').eq('status', 'active'),
        supabase.from('payments').select('voucher_no, client_name, amount, currency, payment_date'),
        supabase.from('expenses').select('amount, currency, expense_date'),
        supabase.from('inventory').select('id, name, total_qty, dispatched_qty, returned_qty, damaged_qty'),
        supabase.from('attendance').select('id, employee_id, status').eq('date', todayStr()),
      ]);

      const monthStart = `${currentMonth.value}-01`;
      const now = new Date();
      const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().slice(0, 10);

      const payRows = payRes.data || [];
      const expRows = expRes.data || [];

      const monthPay = payRows.filter((p) => p.payment_date >= monthStart && p.payment_date <= monthEnd);
      const monthPayTotal = monthPay.reduce((s, p) => s + Number(p.amount), 0);
      const monthExp = expRows.filter((e) => e.expense_date >= monthStart && e.expense_date <= monthEnd);
      const monthExpTotal = monthExp.reduce((s, e) => s + Number(e.amount), 0);

      const invData = invRes.data || [];
      const lowStock = invData.filter((i) => {
        const available = Number(i.total_qty) - Number(i.dispatched_qty) + Number(i.returned_qty);
        return available <= 0;
      });

      const activeProjects = (projRes.data || []).map((p) => ({ name: p.name, status: p.status, location: p.location, client_name: p.client_name }));

      const empRows = empRes.data || [];
      const today = todayStr();
      const activeEmps = empRows.filter((e) => workStateOn(e, today) !== 'inactive');
      const inactiveCount = empRows.length - activeEmps.length;

      const attRows = attRes.data || [];
      const presentIds = new Set(attRows.filter((a) => a.status === 'present').map((a) => a.employee_id));

      setStats({
        employees: { total: empRows.length, inactive: inactiveCount, active: activeEmps.length },
        activeProjects: activeProjects.length,
        monthPayments: monthPayTotal,
        monthExpenses: monthExpTotal,
        inventoryItems: invData.length,
        lowStockItems: lowStock.length,
        todayPresent: presentIds.size,
        todayTotal: attRows.length,
      });

      setCrew(
        activeEmps.slice(0, 6).map((e) => ({
          id: e.id,
          name: e.name,
          role: e.role,
          present: presentIds.has(e.id),
        }))
      );

      const buckets: { key: string; label: string; income: number; outgoing: number }[] = [];
      for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        buckets.push({
          key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
          label: d.toLocaleString('en', { month: 'short' }),
          income: 0,
          outgoing: 0,
        });
      }
      for (const p of payRows) {
        const b = buckets.find((x) => x.key === String(p.payment_date).slice(0, 7));
        if (b) b.income += Number(p.amount);
      }
      for (const e of expRows) {
        const b = buckets.find((x) => x.key === String(e.expense_date).slice(0, 7));
        if (b) b.outgoing += Number(e.amount);
      }
      setTrend(buckets);

      setRecentProjects(activeProjects.slice(0, 5));

      const paySorted = [...payRows].sort((a, b) => b.payment_date.localeCompare(a.payment_date)).slice(0, 5);
      setRecentPayments(paySorted.map((p) => ({ voucher_no: p.voucher_no, client_name: p.client_name, amount: Number(p.amount), payment_date: p.payment_date, currency: p.currency })));

      setLoading(false);
    })();
  }, [currentMonth.value]);

  const modules = useMemo(
    () => [
      { id: 'employees', label: t('nav.employees'), description: t('dash.subtitle'), icon: Users, tone: 'sky' as Tone },
      { id: 'attendance', label: t('nav.attendance'), description: t('dash.trackAttendance'), icon: CalendarCheck, tone: 'teal' as Tone },
      { id: 'projects', label: t('nav.projects'), description: t('dash.activeProjects'), icon: Building2, tone: 'sand' as Tone },
      { id: 'payments', label: t('nav.payments'), description: t('dash.recentPayments'), icon: Receipt, tone: 'mint' as Tone },
      { id: 'expenses', label: t('nav.expenses'), description: t('dash.expensesMonth'), icon: Wallet, tone: 'blush' as Tone },
      { id: 'inventory', label: t('nav.inventory'), description: t('dash.inventoryItems'), icon: Package, tone: 'lilac' as Tone },
      { id: 'transport', label: t('nav.transport'), description: t('dash.fleetDesc'), icon: Truck, tone: 'sky' as Tone },
      { id: 'bill-inbox', label: t('nav.billApprovals'), description: t('dash.billsDesc'), icon: ClipboardCheck, tone: 'teal' as Tone },
    ],
    [t]
  );

  const filteredModules = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return modules;
    return modules.filter((m) => m.label.toLowerCase().includes(q) || m.description.toLowerCase().includes(q));
  }, [modules, query]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="h-8 w-8 rounded-full border-2 border-white/20 border-t-amber-400 animate-spin" />
      </div>
    );
  }

  const maxTrend = Math.max(1, ...trend.flatMap((b) => [b.income, b.outgoing]));
  const net = stats.monthPayments - stats.monthExpenses;

  return (
    <div className="w-full min-w-0 space-y-5 md:space-y-6">
      {/* Header: title + utility pill + controls */}
      <div className="w-full min-w-0 space-y-3">
        <div className="flex items-start justify-between gap-3 min-w-0">
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-amber-300">
              <Sparkles size={12} /> {t('dash.greeting')}
            </p>
            <h1 className="mt-1 text-2xl md:text-3xl font-extrabold text-white truncate">{t('dash.title')}</h1>
            <p className="mt-1 text-sm text-slate-400 truncate">{t('dash.subtitle')} · {currentMonth.label}</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <PrivacyToggle visible={showAmounts} onToggle={toggleAmounts} />
          </div>
        </div>

        <div className="flex min-w-0 items-center gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-2xl clay-sunken px-3.5 py-2.5">
            <Search size={16} className="shrink-0 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('dash.searchPlaceholder')}
              className="min-w-0 flex-1 bg-transparent text-sm font-medium text-white placeholder:text-slate-500 focus:outline-none"
            />
          </div>
          <span className="icon-tile hidden h-11 w-11 shrink-0 sm:flex text-slate-300">
            <Bell size={18} />
          </span>
          <span className="icon-tile hidden h-11 w-11 shrink-0 sm:flex text-slate-300">
            <Layers size={18} />
          </span>
        </div>
      </div>

      {/* Featured banner with 3D character illustration */}
      <section className="relative w-full min-w-0 overflow-hidden rounded-4xl glass-strong">
        <div className="clay-only absolute inset-0 bg-gradient-to-br from-[#cfdde6] via-[#c3d3dd] to-[#aec4d2]" aria-hidden="true" />
        <div className="clay-only absolute -left-10 -top-12 h-40 w-40 rounded-full bg-white/45 blur-3xl" aria-hidden="true" />
        <div className="clay-only absolute -bottom-16 -right-6 h-44 w-44 rounded-full bg-[#93c5c0]/25 blur-3xl" aria-hidden="true" />
        <div className="relative flex flex-col gap-4 p-5 md:flex-row md:items-center md:gap-6 md:p-7">
          <div className="min-w-0 flex-1">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-slate-300">
              <Sparkles size={11} /> {currentMonth.label}
            </span>
            <h2 className="banner-title mt-3 text-xl md:text-2xl font-extrabold leading-tight">{t('dash.bannerTitle')}</h2>
            <p className="banner-body mt-2 max-w-md text-sm leading-relaxed">{t('dash.bannerBody')}</p>
            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className="mt-4 inline-flex items-center gap-2 rounded-2xl border border-amber-300/50 bg-gradient-to-b from-amber-400 to-amber-600 px-4 py-2.5 text-sm font-bold text-white shadow-glow-amber hover:brightness-110 active:scale-[0.97] transition-all"
            >
              <CalendarCheck size={16} />
              {t('dash.bannerCta')}
              <ChevronRight size={15} className="opacity-80" />
            </button>
          </div>
          <div className="character-stage mx-auto shrink-0 md:mx-0" aria-hidden="true">
            <span className="character-shadow" />
            <img
              src="/clay-foreman.webp"
              alt=""
              aria-hidden="true"
              className="character-stage__img h-36 w-auto object-contain drop-shadow-[0_14px_20px_rgba(68,84,96,0.28)] sm:h-44 md:h-52"
            />
          </div>
        </div>
      </section>

      {/* Pinned pastel notes with 3D pushpins */}
      {!stickyNotes.loading && stickyNotes.notes.length > 0 && (
        <section className="w-full min-w-0 space-y-2">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-slate-400">
            {t('dash.pinnedNotes')} · {stickyNotes.notes.length}
          </p>
          <div className="w-full min-w-0 overflow-hidden pt-2">
            <StickyNotesStrip {...stickyNotes} />
          </div>
        </section>
      )}

      {/* Pastel stat grid with raised icon tiles */}
      <div className="grid w-full min-w-0 grid-cols-2 md:grid-cols-4 gap-3 md:gap-4">
        <EmployeeSummaryCard counts={stats.employees} onClick={() => onNavigate('employees')} label={t('dash.employees')} />
        <StatCard label={t('dash.activeProjects')} value={String(stats.activeProjects)} icon={Building2} tone="sand" onClick={() => onNavigate('projects')} />
        <StatCard label={t('dash.paymentsMonth')} value={showAmounts ? formatCurrency(stats.monthPayments) : HIDDEN_AMOUNT} icon={Receipt} tone="mint" onClick={() => onNavigate('payments')} />
        <StatCard label={t('dash.expensesMonth')} value={showAmounts ? formatCurrency(stats.monthExpenses) : HIDDEN_AMOUNT} icon={Wallet} tone="blush" onClick={() => onNavigate('expenses')} />
        <StatCard
          label={t('dash.inventoryItems')}
          value={String(stats.inventoryItems)}
          subtext={stats.lowStockItems > 0 ? `${stats.lowStockItems} ${t('dash.lowOut')}` : t('dash.allStocked')}
          icon={Package}
          tone="lilac"
          onClick={() => onNavigate('inventory')}
        />
        <StatCard label={t('dash.todayPresent')} value={`${stats.todayPresent}/${stats.todayTotal}`} icon={CalendarCheck} tone="teal" onClick={() => onNavigate('attendance')} />
        <StatCard
          label={t('dash.netProfit')}
          value={showAmounts ? formatCurrency(net) : HIDDEN_AMOUNT}
          subtext={t('dash.paymentsExpenses')}
          icon={TrendingUp}
          tone="sky"
          onClick={() => onNavigate('payments')}
        />
        <StatCard label={t('dash.lowStockAlerts')} value={String(stats.lowStockItems)} icon={AlertTriangle} tone="blush" onClick={() => onNavigate('inventory')} />
      </div>

      {/* Overview chart card */}
      <section className="w-full min-w-0 rounded-4xl glass p-4 md:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-bold text-white">{t('dash.overview')}</h2>
          <div className="flex items-center gap-3 text-[11px] font-semibold">
            <span className="inline-flex items-center gap-1.5 text-slate-300">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 shadow-glow-sm" /> {t('dash.income')}
            </span>
            <span className="inline-flex items-center gap-1.5 text-slate-300">
              <span className="h-2.5 w-2.5 rounded-full bg-rose-400 shadow-glow-sm" /> {t('dash.outgoing')}
            </span>
          </div>
        </div>

        <div className="flex h-40 items-end justify-between gap-2 md:gap-4">
          {trend.map((b) => (
            <div key={b.label} className="flex min-w-0 flex-1 flex-col items-center gap-2">
              <div className="flex h-32 w-full items-end justify-center gap-1 md:gap-1.5">
                <div
                  className="w-2.5 md:w-4 rounded-full bg-gradient-to-t from-emerald-500 to-emerald-300 shadow-glow-sm transition-all duration-500"
                  style={{ height: `${Math.max(4, (b.income / maxTrend) * 100)}%` }}
                  title={showAmounts ? formatCurrency(b.income) : HIDDEN_AMOUNT}
                />
                <div
                  className="w-2.5 md:w-4 rounded-full bg-gradient-to-t from-rose-500 to-rose-300 shadow-glow-sm transition-all duration-500"
                  style={{ height: `${Math.max(4, (b.outgoing / maxTrend) * 100)}%` }}
                  title={showAmounts ? formatCurrency(b.outgoing) : HIDDEN_AMOUNT}
                />
              </div>
              <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500 truncate">{b.label}</span>
            </div>
          ))}
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2 border-t border-white/10 pt-4">
          {[
            { label: t('dash.income'), value: stats.monthPayments, tone: 'text-emerald-300' },
            { label: t('dash.outgoing'), value: stats.monthExpenses, tone: 'text-rose-300' },
            { label: t('dash.margin'), value: net, tone: 'text-white' },
          ].map((row) => (
            <div key={row.label} className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500 truncate">{row.label}</p>
              <p className={`text-sm md:text-base font-extrabold truncate ${row.tone}`}>
                {showAmounts ? formatCurrency(row.value) : HIDDEN_AMOUNT}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Crew rows + recent activity */}
      <div className="grid w-full min-w-0 grid-cols-1 lg:grid-cols-2 gap-4 md:gap-6">
        <section className="w-full min-w-0 rounded-4xl glass p-4 md:p-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-bold text-white truncate">{t('dash.crewTitle')}</h2>
              <p className="text-xs text-slate-400 truncate">{t('dash.crewSubtitle')}</p>
            </div>
            <button onClick={() => onNavigate('employees')} className="shrink-0 rounded-xl px-2.5 py-1.5 text-xs font-bold text-amber-300 hover:bg-white/10 active:scale-[0.96] transition-all">
              {t('dash.viewTeam')}
            </button>
          </div>
          {crew.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-400">{t('dash.noCrew')}</p>
          ) : (
            <div className="space-y-2">
              {crew.map((m, i) => (
                <CrewRow key={m.id} member={m} index={i} />
              ))}
            </div>
          )}
        </section>

        <div className="space-y-4 md:space-y-6 min-w-0">
          <section className="w-full min-w-0 rounded-4xl glass p-4 md:p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="font-bold text-white truncate">{t('dash.activeProjects')}</h2>
              <button onClick={() => onNavigate('projects')} className="shrink-0 text-xs font-bold text-amber-300 hover:text-amber-200 transition-colors">
                {t('dash.viewAll')}
              </button>
            </div>
            {recentProjects.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-400">{t('dash.noProjects')}</p>
            ) : (
              <div className="space-y-2">
                {recentProjects.map((p, i) => (
                  <div key={i} className="flex min-w-0 items-center justify-between gap-2 rounded-2xl glass-soft px-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-white">{p.name}</p>
                      <p className="truncate text-xs text-slate-400">{p.location || t('dash.noLocation')} · {p.client_name || t('dash.noClient')}</p>
                    </div>
                    <span className="shrink-0 rounded-full border border-emerald-500/30 bg-emerald-500/20 px-2.5 py-1 text-[10px] font-bold text-emerald-300">
                      {t('dash.activeStatus')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="w-full min-w-0 rounded-4xl glass p-4 md:p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="font-bold text-white truncate">{t('dash.recentPayments')}</h2>
              <button onClick={() => onNavigate('payments')} className="shrink-0 text-xs font-bold text-amber-300 hover:text-amber-200 transition-colors">
                {t('dash.viewAll')}
              </button>
            </div>
            {recentPayments.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-400">{t('dash.noPayments')}</p>
            ) : (
              <div className="space-y-2">
                {recentPayments.map((p, i) => (
                  <div key={i} className="flex min-w-0 items-center justify-between gap-2 rounded-2xl glass-soft px-3 py-2.5">
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <span className="icon-tile stat-tile h-9 w-9 shrink-0">
                        <Receipt size={15} className="stat-icon-mint" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-white">{p.client_name || t('dash.unknown')}</p>
                        <p className="truncate text-xs text-slate-400">{formatDate(p.payment_date)}</p>
                      </div>
                    </div>
                    <p className="shrink-0 text-sm font-extrabold text-white">
                      {showAmounts ? formatCurrency(p.amount, p.currency) : HIDDEN_AMOUNT}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Language switcher — phones only */}
      <div className="md:hidden w-full flex items-center justify-center">
        <LanguageSwitcher className="w-full justify-center" />
      </div>

      <StickyNotesComposer {...stickyNotes} />

      {/* Module cards */}
      <div className="w-full min-w-0 space-y-3">
        <h2 className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-slate-400">
          <Layers size={12} /> {t('dash.overview')}
        </h2>
        {filteredModules.length === 0 ? (
          <p className="rounded-3xl glass py-10 text-center text-sm text-slate-400">{t('dash.noProjects')}</p>
        ) : (
          <div className="grid w-full min-w-0 grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 md:gap-4">
            {filteredModules.map((m) => (
              <ModuleCard
                key={m.id}
                label={m.label}
                description={m.description}
                icon={m.icon}
                tone={m.tone}
                onClick={() => onNavigate(m.id)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}