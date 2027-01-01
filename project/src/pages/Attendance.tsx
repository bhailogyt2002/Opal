import { useEffect, useState, useCallback, useMemo } from 'react';
import { CalendarCheck, FileDown, Users, Trash2, Pencil, UserCircle, CalendarClock, SlidersHorizontal, BadgeCheck, Banknote, AlertCircle, Check, X } from 'lucide-react';
import { supabase, type Employee, type Attendance } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { computePayrollMonth, countPreJoiningDays, type PayrollMonth } from '@/lib/payroll';
import { formatCurrency, formatDate, monthOptions, todayStr } from '@/lib/format';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import { Field, Input, Select } from '@/components/ui/FormField';
import DateField from '@/components/ui/DateField';
import EmptyState from '@/components/ui/EmptyState';
import FridayAdjustModal from '@/components/attendance/FridayAdjustModal';
import { addDays, isFriday, isFridayUnpaid, summarizeFridayAbsents, type FridayAdjustment } from '@/lib/fridayAbsence';
import { getLogoUrl } from '@/lib/branding';
import { fetchAsDataUrl, resolveStoredUrl } from '@/lib/r2';
import { cropToSquareJpeg } from '@/lib/avatarImage';
import type { SalaryDay, SalaryDayCode } from '@/lib/pdf';
import { isAvailableOn, isDeactivatedAbsentOn, type AvailabilityFields } from '@/lib/employeeAvailability';
import { useI18n } from '@/i18n';
import { sendAttendanceWhatsApp, type NotificationType } from '@/services/whatsappService';
import { deductedHolidayDates } from '@/lib/holidayRule';

type AttRow = Attendance & { employee: Pick<Employee, 'name' | 'role' | 'rate' | 'pay_type' | 'overtime_rate' | 'profile_picture' | 'status' | 'joining_date' | 'inactive_date' | 'leave_start_date' | 'rejoin_date' | 'whatsapp_number'> };

function monthDatesOf(year: string, mon: string): string[] {
  const endDay = new Date(Number(year), Number(mon), 0).getDate();
  return Array.from({ length: endDay }, (_, i) => `${year}-${mon}-${String(i + 1).padStart(2, '0')}`);
}

const statusConfig = {
  present: { label: 'Present', short: 'P', color: 'bg-emerald-500/10 text-emerald-300 border-emerald-400/30' },
  absent: { label: 'Absent', short: 'A', color: 'bg-red-500/10 text-red-300 border-red-500/30' },
  half_day: { label: 'Half Day', short: 'H', color: 'bg-amber-500/10 text-amber-300 border-amber-400/30' },
  leave: { label: 'Leave', short: 'L', color: 'bg-blue-500/10 text-blue-300 border-blue-400/30' },
  public_holiday: { label: 'Public Holiday', short: 'PH', color: 'bg-cyan-500/10 text-cyan-300 border-cyan-400/30' },
  late: { label: 'Late', short: 'LT', color: 'bg-orange-500/10 text-orange-300 border-orange-400/30' },
} as const;

const statusOrder: (keyof typeof statusConfig)[] = ['present', 'half_day', 'public_holiday', 'absent', 'leave', 'late'];
const letterhead = '/Letterhead.jpg';

function Avatar({ name, src, size = 'sm' }: { name: string; src?: string; size?: 'sm' | 'md' }) {
  const dims = size === 'md' ? 'w-10 h-10' : 'w-9 h-9';
  if (src) {
    return <img src={src} alt={name} className={`${dims} rounded-lg object-cover flex-shrink-0 border border-white/10`} />;
  }
  return (
    <div className={`${dims} rounded-lg bg-blue-500/20 flex items-center justify-center text-blue-300 font-bold text-sm flex-shrink-0`}>
      {name.charAt(0)}
    </div>
  );
}

// Public Holiday badge with its occasion in a tooltip: hover on desktop,
// tap to toggle on touchscreens.
function HolidayBadge({ occasion }: { occasion?: string | null }) {
  const [open, setOpen] = useState(false);
  const trimmed = (occasion || '').trim();
  const badge = `px-2.5 py-1 text-xs font-medium rounded-full border flex-shrink-0 ${statusConfig.public_holiday.color}`;
  if (!trimmed) return <span className={badge}>{statusConfig.public_holiday.label}</span>;
  return (
    <span className="group relative inline-flex flex-shrink-0" onClick={() => setOpen((o) => !o)}>
      <span className={`${badge} cursor-help`}>
        {statusConfig.public_holiday.label}
      </span>
      <span
        className={`pointer-events-none absolute bottom-full left-1/2 z-30 mb-1.5 w-max max-w-[220px] -translate-x-1/2 rounded-lg border border-white/20 bg-black/70 px-2.5 py-1.5 text-left text-[11px] font-normal leading-snug text-white shadow-lg transition-opacity duration-150 ${open ? 'opacity-100' : 'opacity-0'} group-hover:opacity-100`}
      >
        {trimmed}
      </span>
    </span>
  );
}

export default function AttendancePage({ userRole = 'admin' }: { userRole?: string }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const isSupervisor = userRole === 'supervisor';
  const isAdmin = userRole === 'admin';
  const today = todayStr();
  const [selectedDate, setSelectedDate] = useState(today);
  const [monthFilter, setMonthFilter] = useState(monthOptions(12)[0].value);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [records, setRecords] = useState<AttRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [empId, setEmpId] = useState('');
  const [payrollEmpFilter, setPayrollEmpFilter] = useState('');
  const [attForm, setAttForm] = useState({ status: 'present', overtime_hours: '', advance_payment: '', advance_reason: '', notes: '', late_minutes: '' });
  const [isMobile, setIsMobile] = useState(false);
  const [view, setView] = useState<'daily' | 'absent' | 'payroll'>('daily');
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});

  // Admin payroll settlement: accrued wages for the selected month + the
  // one-time "Paid Salary" action that files them into Expenses.
  const [payroll, setPayroll] = useState<PayrollMonth | null>(null);
  const [payrollLoading, setPayrollLoading] = useState(false);
  const [payrollBusy, setPayrollBusy] = useState(false);
  const [payrollConfirmOpen, setPayrollConfirmOpen] = useState(false);
  const [payrollMsg, setPayrollMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  // Inline "Holiday Reason / Occasion" entry: which quick-mark row is asking,
  // the text being typed, and the optional occasion for Mark All.
  const [holidayPromptEmp, setHolidayPromptEmp] = useState<string | null>(null);
  const [holidayReason, setHolidayReason] = useState('');
  const [batchHolidayReason, setBatchHolidayReason] = useState('');
  // Inline "Late minutes" entry for the quick-mark Late button
  const [latePromptEmp, setLatePromptEmp] = useState<string | null>(null);
  const [lateMinutes, setLateMinutes] = useState('');

  // Absenteeism report state (read-only — does not touch daily logging or salary)
  const [absFrom, setAbsFrom] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
  });
  const [absTo, setAbsTo] = useState(today);
  const [absStatus, setAbsStatus] = useState<'absent' | 'overtime' | 'both' | 'all'>('absent');
  const [absEmp, setAbsEmp] = useState('');
  const [absData, setAbsData] = useState<AttRow[]>([]);
  const [absLoading, setAbsLoading] = useState(false);
  const [absAdjustments, setAbsAdjustments] = useState<FridayAdjustment[]>([]);
  const [adjustEmpId, setAdjustEmpId] = useState<string | null>(null);

  // Detect mobile viewport once on mount + on resize (debounced via rAF)
  useEffect(() => {
    let raf = 0;
    const check = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => setIsMobile(window.innerWidth < 768));
    };
    check();
    window.addEventListener('resize', check, { passive: true });
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', check); };
  }, []);

  const canEdit = !isSupervisor || selectedDate === today;

  const payrollMonthLabel = useMemo(() => {
    const [y, m] = monthFilter.split('-');
    return new Date(Number(y), Number(m) - 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  }, [monthFilter]);

  const loadPayroll = useCallback(async () => {
    if (!isAdmin) return;
    setPayrollLoading(true);
    try {
      setPayroll(await computePayrollMonth(monthFilter));
      setPayrollMsg(null);
    } catch (err) {
      setPayroll(null);
      setPayrollMsg({ type: 'error', text: err instanceof Error ? err.message : 'Could not load the payroll data.' });
    }
    setPayrollLoading(false);
  }, [isAdmin, monthFilter]);

  useEffect(() => { loadPayroll(); }, [loadPayroll]);

  const paySalary = async () => {
    if (!user || payrollBusy || payroll?.paid) return;
    setPayrollBusy(true);
    const { error } = await supabase.rpc('fn_pay_salary', { p_admin_id: user.id, p_month: monthFilter });
    setPayrollBusy(false);
    setPayrollConfirmOpen(false);
    if (error) {
      setPayrollMsg({
        type: 'error',
        text: error.message.includes('already paid')
          ? `Salary for ${payrollMonthLabel} is already marked paid.`
          : 'Could not record the salary payment. Please try again.',
      });
      loadPayroll();
      return;
    }
    setPayrollMsg({ type: 'success', text: `Salary for ${payrollMonthLabel} recorded in Expenses under the Salary category.` });
    loadPayroll();
  };

  const loadEmployees = useCallback(async () => {
    const { data } = await supabase.from('employees').select('*').order('name');
    setEmployees(data || []);
  }, []);

  const loadRecords = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase
      .from('attendance')
      .select('*, employee:employees(name, role, rate, pay_type, overtime_rate, profile_picture, status, joining_date, inactive_date, leave_start_date, rejoin_date)')
      .eq('date', selectedDate)
      .order('created_at', { ascending: false });
    setRecords(((data || []) as unknown as AttRow[]).filter((r) => r.employee && isAvailableOn(r.employee, selectedDate)));
    setLoading(false);
  }, [selectedDate]);

  useEffect(() => { loadEmployees(); }, [loadEmployees]);
  useEffect(() => { loadRecords(); }, [loadRecords]);

  const [priorAbsences, setPriorAbsences] = useState<{ employee_id: string; date: string }[]>([]);
  const [fridayAdjustments, setFridayAdjustments] = useState<FridayAdjustment[]>([]);
  const [fridayLoadError, setFridayLoadError] = useState('');

  useEffect(() => {
    if (!isFriday(selectedDate)) {
      setPriorAbsences([]);
      setFridayAdjustments([]);
      setFridayLoadError('');
      return;
    }
    (async () => {
      const [{ data: abs, error: absErr }, { data: adj, error: adjErr }] = await Promise.all([
        supabase.from('attendance').select('employee_id, date').eq('status', 'absent')
          .gte('date', addDays(selectedDate, -6)).lte('date', addDays(selectedDate, -1)),
        supabase.from('friday_absent_adjustments').select('*').eq('friday_date', selectedDate),
      ]);
      if (absErr || adjErr) {
        setFridayLoadError('Could not load the Friday rule. Refresh to try again.');
        return;
      }
      setFridayLoadError('');
      setPriorAbsences((abs ?? []) as { employee_id: string; date: string }[]);
      setFridayAdjustments((adj ?? []) as FridayAdjustment[]);
    })();
  }, [selectedDate]);

  const fridayUnpaid = (empId: string) => isFridayUnpaid(
    priorAbsences.filter((a) => a.employee_id === empId).map((a) => a.date),
    fridayAdjustments.filter((a) => a.employee_id === empId),
    selectedDate,
  );

  // Resolve profile picture public URLs for all loaded employees
  useEffect(() => {
    const load = async () => {
      const map: Record<string, string> = {};
      for (const e of employees) {
        if (e.profile_picture) map[e.id] = await resolveStoredUrl(e.profile_picture, 'documents').catch(() => '');
      }
      setPhotoUrls(map);
    };
    load();
  }, [employees]);

  // Load absenteeism report data (only when the tab is active)
  const loadAbsentReport = useCallback(async () => {
    if (!absFrom || !absTo || absFrom > absTo) { setAbsData([]); return; }
    setAbsLoading(true);
    let query = supabase
      .from('attendance')
      .select('*, employee:employees(name, role, rate, pay_type, overtime_rate, profile_picture, status, joining_date, inactive_date, leave_start_date, rejoin_date)')
      .gte('date', absFrom)
      .lte('date', addDays(absTo, 6))
      .order('date', { ascending: true });
    if (absEmp) query = query.eq('employee_id', absEmp);
    let adjQuery = supabase.from('friday_absent_adjustments').select('*').gte('friday_date', absFrom).lte('friday_date', addDays(absTo, 6));
    if (absEmp) adjQuery = adjQuery.eq('employee_id', absEmp);
    const [{ data }, { data: adj }] = await Promise.all([query, adjQuery]);
    setAbsData(((data || []) as unknown as AttRow[]).filter((r) => r.employee && isAvailableOn(r.employee, r.date)));
    setAbsAdjustments((adj || []) as FridayAdjustment[]);
    setAbsLoading(false);
  }, [absFrom, absTo, absEmp]);

  useEffect(() => { if (view === 'absent') loadAbsentReport(); }, [view, loadAbsentReport]);

  // Per-employee absenteeism breakdown for the selected range
  const absentReport = useMemo(() => {
    const map = new Map<string, { id: string; name: string; role: string; availability: AvailabilityFields; absentDates: string[]; lookaheadAbsentDates: string[]; overtimeDates: string[]; overtimeHours: number; present: number; halfDay: number; leave: number; total: number }>();
    absData.forEach((r) => {
      const emp = r.employee as unknown as Employee;
      if (!emp) return;
      if (!map.has(r.employee_id)) {
        map.set(r.employee_id, { id: r.employee_id, name: emp.name, role: emp.role || '—', availability: emp, absentDates: [], lookaheadAbsentDates: [], overtimeDates: [], overtimeHours: 0, present: 0, halfDay: 0, leave: 0, total: 0 });
      }
      const s = map.get(r.employee_id)!;
      if (r.date > absTo) {
        if (r.status === 'absent') s.lookaheadAbsentDates.push(r.date);
        return;
      }
      s.total++;
      if (r.status === 'absent') s.absentDates.push(r.date);
      else if (r.status === 'present') s.present++;
      else if (r.status === 'half_day') s.halfDay++;
      else if (r.status === 'leave') s.leave++;
      const ot = Number(r.overtime_hours) || 0;
      if (ot > 0) {
        s.overtimeHours += ot;
        s.overtimeDates.push(r.date);
      }
    });
    const adjByEmp = new Map<string, FridayAdjustment[]>();
    absAdjustments.forEach((a) => { adjByEmp.set(a.employee_id, [...(adjByEmp.get(a.employee_id) ?? []), a]); });
    let rows = Array.from(map.values()).map((r) => ({
      ...r,
      friday: summarizeFridayAbsents([...r.absentDates, ...r.lookaheadAbsentDates], adjByEmp.get(r.id) ?? [], absFrom, absTo, addDays(absTo, 6), (d) => isAvailableOn(r.availability, d)),
    }));
    if (absStatus === 'absent') {
      rows = rows.filter((r) => r.friday.total > 0).sort((a, b) => b.friday.total - a.friday.total || a.name.localeCompare(b.name));
    } else if (absStatus === 'overtime') {
      rows = rows.filter((r) => r.overtimeHours > 0).sort((a, b) => b.overtimeHours - a.overtimeHours || a.name.localeCompare(b.name));
    } else if (absStatus === 'both') {
      rows = rows.filter((r) => r.friday.total > 0 || r.overtimeHours > 0)
        .sort((a, b) => (b.friday.total + b.overtimeHours) - (a.friday.total + a.overtimeHours) || a.name.localeCompare(b.name));
    } else {
      rows.sort((a, b) => a.name.localeCompare(b.name));
    }
    return rows;
  }, [absData, absStatus, absAdjustments, absFrom, absTo]);

  const absentTotals = useMemo(() => ({
    employees: absentReport.length,
    actualAbsent: absentReport.reduce((s, r) => s + r.absentDates.length, 0),
    fridayAbsent: absentReport.reduce((s, r) => s + r.friday.counted.length, 0),
    overtimeHours: absentReport.reduce((s, r) => s + r.overtimeHours, 0),
  }), [absentReport]);

  const applyRangePreset = (preset: string) => {
    const now = new Date();
    const fmt = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    if (preset === 'this_month') { setAbsFrom(fmt(start)); setAbsTo(fmt(end)); }
    else if (preset === 'last_month') { setAbsFrom(fmt(new Date(now.getFullYear(), now.getMonth() - 1, 1))); setAbsTo(fmt(new Date(now.getFullYear(), now.getMonth(), 0))); }
    else if (preset === 'last_30') { const from = new Date(now); from.setDate(from.getDate() - 29); setAbsFrom(fmt(from)); setAbsTo(fmt(now)); }
    else if (preset === 'this_year') { setAbsFrom(fmt(new Date(now.getFullYear(), 0, 1))); setAbsTo(fmt(new Date(now.getFullYear(), 11, 31))); }
  };

  const calcWage = useCallback((att: Attendance, emp: Employee): number => {
    const baseRate = Number(emp.rate);
    const otRate = Number(emp.overtime_rate || 0);
    let daily = 0;
    if (att.status === 'present' || att.status === 'public_holiday' || att.status === 'late') daily = baseRate;
    else if (att.status === 'half_day') daily = baseRate / 2;
    daily += Number(att.overtime_hours) * otRate;
    daily -= Number(att.advance_payment);
    return daily;
  }, []);

  // Transparent breakdown for a single employee's monthly records
  // Formula: Net = (Days Present × Daily Rate) + (OT Hours × OT Rate) − Advances
  // Absent days carry zero wage by default, so no separate deduction is applied.
  // Days after an employee's inactive date count as absent when no record exists.
  const calcBreakdown = useCallback((rows: AttRow[], emp: Employee, monthDates: string[]) => {
    const dailyRate = Number(emp.rate);
    const otRate = Number(emp.overtime_rate || 0);
    // Sandwich rule: consecutive public holidays before an absent day are unpaid
    const deductedHol = deductedHolidayDates(rows.map((r) => ({ employee_id: r.employee_id, date: r.date, status: r.status })));
    const present = rows.filter((r) => r.status === 'present').length;
    const halfDay = rows.filter((r) => r.status === 'half_day').length;
    const late = rows.filter((r) => r.status === 'late').length;
    const holidayPaid = rows.filter((r) => r.status === 'public_holiday' && !deductedHol.has(r.date)).length;
    const holidayDed = rows.filter((r) => r.status === 'public_holiday' && deductedHol.has(r.date)).length;
    const recordedDates = new Set(rows.map((r) => r.date));
    const autoAbsent = monthDates.filter((d) => !recordedDates.has(d) && isDeactivatedAbsentOn(emp, d)).length;
    const absent = rows.filter((r) => r.status === 'absent').length + autoAbsent + holidayDed;
    const leave = rows.filter((r) => r.status === 'leave').length;
    const otHours = rows.reduce((s, r) => s + Number(r.overtime_hours), 0);
    const advance = rows.reduce((s, r) => s + Number(r.advance_payment), 0);
    const baseEarning = (present + holidayPaid + late) * dailyRate;
    const otAmount = otHours * otRate;
    const net = baseEarning + otAmount - advance;
    return { dailyRate, otRate, present, halfDay, holidayPaid, holidayDed, late, absent, leave, otHours, otAmount, advance, baseEarning, net };
  }, []);

  const handleDateChange = (value: string) => {
    if (value && value <= today) setSelectedDate(value);
  };

  const markedIds = useMemo(() => new Set(records.map((r) => r.employee_id)), [records]);
  const availableEmployees = useMemo(() => employees.filter((e) => isAvailableOn(e, selectedDate)), [employees, selectedDate]);
  const unmarked = useMemo(() => availableEmployees.filter((e) => !markedIds.has(e.id)), [availableEmployees, markedIds]);

  // Fire-and-forget WhatsApp notice: never blocks or fails the save.
  const sendAttNotice = (emp: AttRow['employee'] | undefined, status: string, date: string) => {
    if (!emp?.whatsapp_number) return;
    const label = status === 'absent' ? 'Absent' : status === 'late' ? 'Late' : status === 'leave' ? 'Leave' : '';
    if (!label) return;
    void sendAttendanceWhatsApp({
      employeeName: emp.name,
      phone: emp.whatsapp_number,
      status: label as NotificationType,
      date: formatDate(date),
      sendContactCard: true,
    }).catch(() => undefined);
  };

  const saveAtt = async () => {
    if (!canEdit || !empId) return;
    setSaving(true);
    await supabase.from('attendance').upsert({
      employee_id: empId, date: selectedDate,
      status: attForm.status,
      overtime_hours: Number(attForm.overtime_hours) || 0,
      late_minutes: attForm.status === 'late' ? Number(attForm.late_minutes) || 0 : 0,
      advance_payment: Number(attForm.advance_payment) || 0,
      advance_reason: Number(attForm.advance_payment) > 0 ? attForm.advance_reason.trim() || null : null,
      notes: attForm.notes,
      currency: 'AED',
    }, { onConflict: 'employee_id,date' });
    setSaving(false);
    setModalOpen(false);
    sendAttNotice(employees.find((e) => e.id === empId), attForm.status, selectedDate);
    loadRecords();
  };

  const quickMark = async (empId: string, status: string, notes?: string | null, minutes?: number) => {
    if (!canEdit) return;
    await supabase.from('attendance').upsert({
      employee_id: empId, date: selectedDate, status, overtime_hours: 0, advance_payment: 0, advance_reason: null, notes: notes ?? '', currency: 'AED',
      late_minutes: status === 'late' ? minutes || 0 : 0,
    }, { onConflict: 'employee_id,date' });
    sendAttNotice(employees.find((e) => e.id === empId), status, selectedDate);
    loadRecords();
  };

  const finishHolidayPrompt = (empId: string) => {
    const reason = holidayReason.trim();
    setHolidayPromptEmp(null);
    setHolidayReason('');
    quickMark(empId, 'public_holiday', reason || null);
  };

  const finishLatePrompt = (empId: string) => {
    const minutes = Number(lateMinutes) || 0;
    setLatePromptEmp(null);
    setLateMinutes('');
    quickMark(empId, 'late', null, minutes);
  };

  const removeAtt = async (id: string) => {
    if (!canEdit) return;
    await supabase.from('attendance').delete().eq('id', id);
    loadRecords();
  };

  const batchMark = async (status: string) => {
    if (!canEdit || availableEmployees.length === 0) return;
    const notes = status === 'public_holiday' ? batchHolidayReason.trim() : '';
    const rows = availableEmployees.map((e) => ({
      employee_id: e.id, date: selectedDate, status, overtime_hours: 0, advance_payment: 0, advance_reason: null, notes, currency: 'AED',
    }));
    await supabase.from('attendance').upsert(rows, { onConflict: 'employee_id,date' });
    setBatchModalOpen(false);
    setBatchHolidayReason('');
    availableEmployees.forEach((e) => sendAttNotice(e, status, selectedDate));
    loadRecords();
  };



  const markToday = (empId: string) => {
    setEmpId(empId);
    setAttForm({ status: 'present', overtime_hours: '', advance_payment: '', advance_reason: '', notes: '', late_minutes: '' });
    setModalOpen(true);
  };

  // Lazy-load PDF libraries only when needed (keeps mobile initial load light)
  const exportMonthlyPDF = async () => {
    const { generatePDF } = await import('@/lib/pdf');
    const letterheadDataUrl = await fetch(letterhead)
      .then((response) => response.blob())
      .then((blob) => new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      }));
    const [year, mon] = monthFilter.split('-');
    const startDate = `${year}-${mon}-01`;
    const endDay = new Date(Number(year), Number(mon), 0).getDate();
    const endDate = `${year}-${mon}-${String(endDay).padStart(2, '0')}`;
    const monthDates = monthDatesOf(year, mon);

    const { data } = await supabase
      .from('attendance')
      .select('*, employee:employees(name, role, rate, pay_type, overtime_rate, profile_picture, joining_date, inactive_date)')
      .gte('date', startDate)
      .lte('date', endDate)
      .order('employee_id');

    if (!data || data.length === 0) { alert('No attendance records for this month.'); return; }

    const byEmp = new Map<string, { name: string; role: string; bd: ReturnType<typeof calcBreakdown> }>();

    (data as unknown as AttRow[]).forEach((r) => {
      const emp = r.employee;
      if (!emp) return;
      if (!byEmp.has(r.employee_id)) {
        byEmp.set(r.employee_id, { name: emp.name, role: emp.role, bd: calcBreakdown([], emp as Employee, monthDates) });
      }
      const rec = byEmp.get(r.employee_id)!;
      const empRows = (data as unknown as AttRow[]).filter((x) => x.employee_id === r.employee_id);
      rec.bd = calcBreakdown(empRows, emp as Employee, monthDates);
    });

    const monthLabel = new Date(Number(year), Number(mon) - 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
    const rowsArr = Array.from(byEmp.values());

    generatePDF(
      'Monthly Attendance & Salary Report',
      `${monthLabel} · Generated ${new Date().toLocaleDateString('en-GB')}`,
      {
        head: [['Employee', 'Role', 'Daily Rate', 'Present', 'Absent', 'Base Earning', 'OT Hrs', 'OT Rate', 'OT Amount', 'Advance', 'Net Payable']],
        body: rowsArr.map((r) => [
          r.name, r.role || '—', formatCurrency(r.bd.dailyRate),
          String(r.bd.present), String(r.bd.absent),
          formatCurrency(r.bd.baseEarning),
          String(r.bd.otHours), formatCurrency(r.bd.otRate), formatCurrency(r.bd.otAmount),
          formatCurrency(r.bd.advance),
          formatCurrency(r.bd.net),
        ]),
      },
      [
        { label: 'Total Employees', value: String(rowsArr.length) },
        { label: 'Total Base Earning', value: formatCurrency(rowsArr.reduce((s, r) => s + r.bd.baseEarning, 0)) },
        { label: 'Total OT Amount', value: formatCurrency(rowsArr.reduce((s, r) => s + r.bd.otAmount, 0)) },
        { label: 'Total Advance', value: formatCurrency(rowsArr.reduce((s, r) => s + r.bd.advance, 0)) },
        { label: 'Total Net Payable', value: formatCurrency(rowsArr.reduce((s, r) => s + r.bd.net, 0)) },
      ],
      `attendance-report-${monthFilter}.pdf`,
      { letterheadDataUrl }
    );
  };

  const exportEmployeePDF = async (employeeId: string) => {
    const { generateSalarySlipPDF } = await import('@/lib/pdf');
    const [year, mon] = monthFilter.split('-');
    const startDate = `${year}-${mon}-01`;
    const endDay = new Date(Number(year), Number(mon), 0).getDate();
    const endDate = `${year}-${mon}-${String(endDay).padStart(2, '0')}`;
    const monthDates = monthDatesOf(year, mon);

    const { data } = await supabase.from('attendance')
      .select('*, employee:employees(name, role, rate, pay_type, overtime_rate, profile_picture, status, joining_date, inactive_date, leave_start_date, rejoin_date)')
      .eq('employee_id', employeeId)
      .gte('date', addDays(startDate, -6)).lte('date', endDate)
      .order('date');

    const allRows = (data ?? []) as unknown as AttRow[];
    const rows = allRows.filter((r) => r.date >= startDate);
    if (rows.length === 0) { alert('No attendance records for this employee in the selected month.'); return; }

    const emp = rows[0].employee;
    const bd = calcBreakdown(rows, emp as Employee, monthDates);
    // deducted holidays render as 'A' (unpaid) on the slip day grid
    const slipDeductedHol = deductedHolidayDates(rows.map((r) => ({ employee_id: r.employee_id, date: r.date, status: r.status })));
    const { data: adjData } = await supabase.from('friday_absent_adjustments').select('*')
      .eq('employee_id', employeeId).gte('friday_date', startDate).lte('friday_date', endDate);
    const generatedOn = todayStr();
    const recordedDates = new Set(rows.map((r) => r.date));
    const absentDates = new Set([
      ...allRows.filter((r) => r.status === 'absent').map((r) => r.date),
      ...monthDates.filter((d) => !recordedDates.has(d) && d >= emp.joining_date && (isDeactivatedAbsentOn(emp, d) || (d > generatedOn && !isFriday(d)))),
    ]);
    const fri = summarizeFridayAbsents(
      Array.from(absentDates),
      (adjData ?? []) as FridayAdjustment[],
      addDays(startDate, -6),
      endDate,
      endDate,
      (d) => isAvailableOn(emp, d),
    );
    const unpaidFridays = new Set(fri.counted);

    const monthLabel = new Date(Number(year), Number(mon) - 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

    const monthlyBase = emp.pay_type === 'monthly' ? Number(emp.rate) : Number(emp.rate) * 30;
    const dailyRate = monthlyBase / 30;
    const days: SalaryDay[] = Array.from({ length: endDay }, (_, i) => {
      const day = i + 1;
      const date = `${year}-${mon}-${String(day).padStart(2, '0')}`;
      const rec = rows.find((r) => r.date === date);
      let code: SalaryDayCode = '-';
      if (date < emp.joining_date) code = '-';
      else if (absentDates.has(date)) code = 'A';
      else if (unpaidFridays.has(date)) code = 'FA';
      else if (rec) code = rec.status === 'present' ? 'P'
        : rec.status === 'half_day' ? 'H'
        : rec.status === 'public_holiday' ? (slipDeductedHol.has(rec.date) ? 'A' : 'PH')
        : rec.status === 'late' ? 'LT'
        : 'L';
      else if (isFriday(date)) code = 'F';
      return { day, code, ot: rec ? Number(rec.overtime_hours) : 0, late: rec && rec.status === 'late' ? Number(rec.late_minutes) || 0 : 0 };
    });
    const lateEntries = rows
      .filter((r) => r.status === 'late')
      .map((r) => ({ date: formatDate(r.date), minutes: Number(r.late_minutes) || 0 }));
    const lateTotalMinutes = lateEntries.reduce((s, l) => s + l.minutes, 0);
    const absentDays = days.filter((d) => d.code === 'A').length;
    const fridayDays = days.filter((d) => d.code === 'FA').length;
    const unpaidDays = absentDays + fridayDays;
    // Mid-month joiners: their monthly base covers the whole month, so the
    // days before the joining date are deducted at the daily rate.
    const preJoiningDays = countPreJoiningDays(emp.joining_date, startDate, endDate);
    const preJoiningDeduction = preJoiningDays * dailyRate;
    const logoDataUrl = await fetchAsDataUrl(await getLogoUrl()).catch(() => undefined);
    const employeePhotoDataUrl = emp.profile_picture
    ? await resolveStoredUrl(emp.profile_picture, 'documents').then(fetchAsDataUrl)
          .then(cropToSquareJpeg)
          .catch(() => undefined)
      : undefined;
    generateSalarySlipPDF(
      {
        companyName: 'Aura Stone Technical Services LLC',
        logoDataUrl,
        employeePhotoDataUrl,
        employeeName: emp.name,
        designation: emp.role || 'Staff',
        period: monthLabel,
        monthlyBase,
        dailyRate,
        hourlyRate: bd.otRate,
        days,
        overtimeHours: bd.otHours,
        overtimeAmount: bd.otAmount,
        absentDays,
        fridayDays,
        unpaidDays,
        unpaidDeduction: unpaidDays * dailyRate,
        preJoiningDays,
        preJoiningDeduction,
        advances: rows
          .filter((r) => Number(r.advance_payment) > 0)
          .map((r) => ({ date: formatDate(r.date), reason: r.advance_reason || '', amount: Number(r.advance_payment) })),
        advance: bd.advance,
        lateEntries,
        lateTotalMinutes,
      },
      `salary-slip-${emp.name.replace(/\s/g, '_')}-${monthFilter}.pdf`
    );
  };

  return (
    <div className="space-y-5 sm:space-y-6 pb-16 md:pb-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-3">
            <img src={letterhead} alt="Aura Stone Technical Services LLC letterhead" className="w-28 h-16 rounded-xl object-cover object-top border border-white/10 shadow-sm hidden sm:block" />
            <div>
              <h1 className="text-2xl font-bold text-slate-100">Attendance</h1>
              <p className="text-slate-400 text-sm mt-1">Daily attendance tracking & salary calculation</p>
            </div>
          </div>
        </div>
        <div className="hidden sm:flex flex-wrap gap-2">
          {canEdit && <Button variant="secondary" size="sm" icon={<Users size={14} />} onClick={() => setBatchModalOpen(true)}>Mark All</Button>}
          {!isSupervisor && (
            <Button size="sm" icon={<FileDown size={16} />} onClick={() => payrollEmpFilter ? exportEmployeePDF(payrollEmpFilter) : exportMonthlyPDF()}>
              {payrollEmpFilter ? 'Export Payslip' : 'Export Monthly PDF'}
            </Button>
          )}
        </div>
      </div>

      {/* Mobile action buttons (Stitch design) */}
      <div className="sm:hidden flex gap-2">
        {canEdit && <Button variant="secondary" size="sm" icon={<Users size={14} />} onClick={() => setBatchModalOpen(true)} className="flex-1 justify-center">Mark All</Button>}
        {!isSupervisor && (
          <Button size="sm" icon={<FileDown size={16} />} onClick={() => payrollEmpFilter ? exportEmployeePDF(payrollEmpFilter) : exportMonthlyPDF()} className="flex-1 justify-center">
            {payrollEmpFilter ? 'Payslip' : 'Monthly PDF'}
          </Button>
        )}
      </div>

      {/* Tab switcher */}
      <div className="flex gap-1 bg-white/[0.06] rounded-xl p-1 w-full sm:w-fit">
        <button
          onClick={() => setView('daily')}
          className={`flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${view === 'daily' ? 'bg-white/[0.055] text-slate-100 shadow-sm' : 'text-slate-400 hover:text-slate-100'}`}
        >
          <CalendarCheck size={15} /> Daily Attendance
        </button>
        <button
          onClick={() => setView('absent')}
          className={`flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${view === 'absent' ? 'bg-white/[0.055] text-slate-100 shadow-sm' : 'text-slate-400 hover:text-slate-100'}`}
        >
          <CalendarClock size={15} /> Absenteeism Report
        </button>
        {isAdmin && (
          <button
            onClick={() => setView('payroll')}
            className={`flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${view === 'payroll' ? 'bg-white/[0.055] text-slate-100 shadow-sm' : 'text-slate-400 hover:text-slate-100'}`}
          >
            <Banknote size={15} /> Salary / Payroll
          </button>
        )}
      </div>

      {view === 'absent' ? (
        <div className="space-y-4">
          {/* Filters */}
          <div className="glass bg-white/[0.055] rounded-2xl shadow-sm border border-white/10 p-4 sm:p-5">
            <div className="flex flex-col sm:flex-row sm:items-end gap-3">
              <Field label="From Date">
                <DateField value={absFrom} onChange={setAbsFrom} className="sm:w-44" />
              </Field>
              <Field label="To Date">
                <DateField value={absTo} onChange={setAbsTo} className="sm:w-44" />
              </Field>
              <Field label="Quick Range">
                <Select value="" onChange={(e) => applyRangePreset(e.target.value)} className="w-full sm:w-40">
                  <option value="">Choose...</option>
                  <option value="this_month">This Month</option>
                  <option value="last_month">Last Month</option>
                  <option value="last_30">Last 30 Days</option>
                  <option value="this_year">This Year</option>
                </Select>
              </Field>
              <Field label="Status">
                <Select value={absStatus} onChange={(e) => setAbsStatus(e.target.value as 'absent' | 'overtime' | 'both' | 'all')} className="w-full sm:w-40">
                  <option value="absent">Absent Only</option>
                  <option value="overtime">Overtime Only</option>
                  <option value="both">Overtime + Absent</option>
                  <option value="all">All Employees</option>
                </Select>
              </Field>
              <Field label="Employee">
                <Select value={absEmp} onChange={(e) => setAbsEmp(e.target.value)} className="w-full sm:w-48">
                  <option value="">All Employees</option>
                  {employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
                </Select>
              </Field>
            </div>
          </div>

          {/* Summary cards */}
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
            <div className="rounded-xl glass bg-white/[0.055] border border-white/10 shadow-sm p-4">
              <p className="text-xs text-slate-400 font-medium">Employees in Report</p>
              <p className="text-2xl font-bold text-slate-100 mt-1">{absentTotals.employees}</p>
            </div>
            <div className="rounded-xl bg-red-500/10 border border-red-500/20 p-4">
              <p className="text-xs text-red-400 font-medium">Actual Absents</p>
              <p className="text-2xl font-bold text-red-300 mt-1">{absentTotals.actualAbsent}</p>
            </div>
            <div className="rounded-xl bg-amber-500/10 border border-amber-400/30 p-4">
              <p className="text-xs text-amber-300 font-medium">Friday Absents (auto)</p>
              <p className="text-2xl font-bold text-amber-200 mt-1">{absentTotals.fridayAbsent}</p>
            </div>
            <div className="rounded-xl bg-slate-800 border border-white/10 p-4">
              <p className="text-xs text-slate-400 font-medium">Total Combined</p>
              <p className="text-2xl font-bold text-white mt-1">{absentTotals.actualAbsent + absentTotals.fridayAbsent}</p>
            </div>
            <div className="rounded-xl bg-amber-500/10 border border-amber-400/20 p-4">
              <p className="text-xs text-amber-300 font-medium">Overtime Hours</p>
              <p className="text-2xl font-bold text-amber-200 mt-1">{absentTotals.overtimeHours}</p>
            </div>
            <div className="rounded-xl bg-white/[0.03] border border-white/10 p-4 col-span-2 sm:col-span-1">
              <p className="text-xs text-slate-400 font-medium">Date Range</p>
              <p className="text-sm font-semibold text-slate-200 mt-1">{formatDate(absFrom)} — {formatDate(absTo)}</p>
            </div>
          </div>

          {/* Absenteeism table */}
          {absLoading ? (
            <div className="flex justify-center py-16"><div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" /></div>
          ) : absentReport.length === 0 ? (
            <EmptyState icon={CalendarClock} title="No absenteeism records" message="No attendance records match the selected filters for this date range." />
          ) : (
            <div className="glass bg-white/[0.055] rounded-2xl shadow-sm border border-white/10 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[960px]">
                  <thead>
                    <tr className="bg-white/[0.03] border-b border-white/10">
                      <th className="text-left text-xs font-semibold text-slate-400 px-4 py-3">Employee</th>
                      <th className="text-center text-xs font-semibold text-slate-400 px-4 py-3">Actual Absents</th>
                      <th className="text-center text-xs font-semibold text-slate-400 px-4 py-3">Friday Absents</th>
                      <th className="text-center text-xs font-semibold text-slate-400 px-4 py-3">Total</th>
                      <th className="text-center text-xs font-semibold text-slate-400 px-4 py-3">Present</th>
                      <th className="text-center text-xs font-semibold text-slate-400 px-4 py-3">Half Day</th>
                      <th className="text-center text-xs font-semibold text-slate-400 px-4 py-3">Leave</th>
                      <th className="text-center text-xs font-semibold text-slate-400 px-4 py-3">OT Hours</th>
                      <th className="text-left text-xs font-semibold text-slate-400 px-4 py-3">Exact Absent Dates</th>
                      <th className="text-left text-xs font-semibold text-slate-400 px-4 py-3">Friday Dates</th>
                      <th className="text-left text-xs font-semibold text-slate-400 px-4 py-3">Overtime Dates</th>
                      {!isSupervisor && <th className="text-right text-xs font-semibold text-slate-400 px-4 py-3">Actions</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {absentReport.map((s) => (
                      <tr key={s.id} className="hover:bg-white/[0.06] transition-colors align-top">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <Avatar name={s.name} src={photoUrls[s.id]} />
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-slate-100 truncate">{s.name}</p>
                              <p className="text-xs text-slate-400">{s.role}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className="inline-flex items-center justify-center min-w-[2rem] px-2.5 py-1 text-sm font-bold rounded-full bg-red-500/10 text-red-300 border border-red-500/30">
                            {s.absentDates.length}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className="inline-flex items-center justify-center min-w-[2rem] px-2.5 py-1 text-sm font-bold rounded-full bg-amber-500/10 text-amber-200 border border-amber-400/30">
                            {s.friday.counted.length}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-center text-sm font-bold text-slate-100">{s.friday.total}</td>
                        <td className="px-4 py-3 text-center text-sm text-emerald-300 font-medium">{s.present}</td>
                        <td className="px-4 py-3 text-center text-sm text-amber-300 font-medium">{s.halfDay}</td>
                        <td className="px-4 py-3 text-center text-sm text-blue-300 font-medium">{s.leave}</td>
                        <td className="px-4 py-3 text-center text-sm text-amber-300 font-semibold">{s.overtimeHours}</td>
                        <td className="px-4 py-3">
                          {s.absentDates.length === 0 ? (
                            <span className="text-sm text-slate-400">—</span>
                          ) : (
                            <div className="flex flex-wrap gap-1.5">
                              {s.absentDates.map((d) => (
                                <span key={d} className="inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-md bg-red-500/10 text-red-400 border border-red-500/20">
                                  {formatDate(d)}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {s.friday.counted.length + s.friday.relieved.length === 0 ? (
                            <span className="text-sm text-slate-400">—</span>
                          ) : (
                            <div className="flex flex-wrap gap-1.5">
                              {s.friday.counted.map((d) => (
                                <span key={d} className="inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-md bg-amber-500/10 text-amber-200 border border-amber-400/30">
                                  {formatDate(d)}
                                </span>
                              ))}
                              {s.friday.relieved.map((d) => (
                                <span key={d} className="inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-md bg-white/[0.03] text-slate-400 border border-white/10 line-through">
                                  {formatDate(d)}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {s.overtimeDates.length === 0 ? (
                            <span className="text-sm text-slate-400">—</span>
                          ) : (
                            <div className="flex flex-wrap gap-1.5">
                              {s.overtimeDates.map((d) => (
                                <span key={d} className="inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-md bg-amber-500/10 text-amber-300 border border-amber-400/20">
                                  {formatDate(d)}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        {!isSupervisor && (
                          <td className="px-4 py-3 text-right">
                            <Button size="sm" variant="secondary" icon={<SlidersHorizontal size={14} />} onClick={() => setAdjustEmpId(s.id)}>Adjust</Button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : view === 'payroll' && isAdmin ? (
        <div className="glass bg-white/[0.055] rounded-2xl shadow-sm border border-white/10 p-4 sm:p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="min-w-0">
              <h3 className="font-semibold text-slate-200 text-sm flex items-center gap-2">
                <Banknote size={16} className="text-emerald-300" /> Salary / Payroll
                <span className="text-xs font-normal text-slate-400 hidden sm:inline">— wages stay accrued until marked paid</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                {payrollMonthLabel} · {payroll?.paid
                  ? 'Paid — recorded in Expenses'
                  : payroll && payroll.employees.length > 0
                    ? `Accrued for ${payroll.employees.length} employee${payroll.employees.length === 1 ? '' : 's'}`
                    : 'No attendance records for this month yet'}
              </p>
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 flex-shrink-0">
              <Select
                value={monthFilter}
                onChange={(e) => setMonthFilter(e.target.value)}
                className="sm:w-48 w-full"
                aria-label="Payroll month"
              >
                {monthOptions(12).map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
              </Select>
              {payroll?.paid ? (
                <button
                  type="button"
                  disabled
                  className="btn-neon-paid flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold cursor-not-allowed"
                >
                  <BadgeCheck size={17} /> {t('pay.paid')}
                </button>
              ) : (
                <button
                  type="button"
                  className="btn-neon-paid flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold disabled:opacity-50 disabled:cursor-not-allowed"
                  disabled={payrollLoading || payrollBusy || !payroll || payroll.employees.length === 0}
                  onClick={() => setPayrollConfirmOpen(true)}
                >
                  <Banknote size={17} /> {payrollBusy ? t('pay.processing') : t('pay.paidSalaryBtn')}
                </button>
              )}
            </div>
          </div>

          {payrollMsg && (
            <div className={`flex items-center gap-2 p-3 rounded-xl text-sm ${payrollMsg.type === 'success' ? 'bg-emerald-500/10 border border-emerald-400/30 text-emerald-300' : 'bg-red-500/10 border border-red-500/25 text-red-300'}`}>
              <AlertCircle size={16} className="flex-shrink-0" /> {payrollMsg.text}
            </div>
          )}

          {payrollLoading ? (
            <div className="flex justify-center py-4"><div className="w-6 h-6 border-2 border-emerald-400 border-t-transparent rounded-full animate-spin" /></div>
          ) : payroll && payroll.employees.length > 0 ? (
            <div className="overflow-x-auto -mx-1 px-1">
              <table className="w-full min-w-[860px]">
                <thead>
                  <tr className="border-b border-white/10">
                    <th className="text-left text-xs font-semibold text-slate-400 px-3 py-2">{t('pay.employee')}</th>
                    <th className="text-right text-xs font-semibold text-slate-400 px-3 py-2">{t('pay.paidDays')}</th>
                    <th className="text-right text-xs font-semibold text-slate-400 px-3 py-2">{t('pay.deductedDays')}</th>
                    <th className="text-right text-xs font-semibold text-slate-400 px-3 py-2">{t('pay.holidayDed')}</th>
                    <th className="text-right text-xs font-semibold text-slate-400 px-3 py-2">{t('pay.earned')}</th>
                    <th className="text-right text-xs font-semibold text-slate-400 px-3 py-2">{t('pay.advances')}</th>
                    <th className="text-right text-xs font-semibold text-slate-400 px-3 py-2">{t('pay.net')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {payroll.employees.map((e) => (
                    <tr key={e.id}>
                      <td className="px-3 py-2 text-sm text-slate-200 truncate">{e.name}</td>
                      <td className="px-3 py-2 text-sm text-right text-emerald-300">{e.paidDays}</td>
                      <td className="px-3 py-2 text-sm text-right text-red-300">{e.deductedDays}</td>
                      <td className="px-3 py-2 text-sm text-right text-cyan-300" title={t('pay.holidayNote')}>{e.holidayDeducted}</td>
                      <td className="px-3 py-2 text-sm text-right text-slate-300">{formatCurrency(e.earned)}</td>
                      <td className="px-3 py-2 text-sm text-right text-amber-300">{formatCurrency(e.advance)}</td>
                      <td className="px-3 py-2 text-sm text-right font-bold text-emerald-300">{formatCurrency(e.net)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-white/10">
                    <td className="px-3 py-2 text-xs font-semibold text-slate-400 uppercase tracking-wide">{t('pay.total')}</td>
                    <td className="px-3 py-2 text-sm text-right font-bold text-emerald-300">{payroll.totalPaidDays}</td>
                    <td className="px-3 py-2 text-sm text-right font-bold text-red-300">{payroll.totalDeductedDays}</td>
                    <td className="px-3 py-2 text-sm text-right font-bold text-cyan-300">{payroll.totalHolidayDed}</td>
                    <td className="px-3 py-2 text-sm text-right font-bold text-slate-100">{formatCurrency(payroll.totalEarned)}</td>
                    <td className="px-3 py-2 text-sm text-right font-bold text-amber-300">{formatCurrency(payroll.totalAdvance)}</td>
                    <td className="px-3 py-2 text-sm text-right font-bold text-emerald-300">{formatCurrency(payroll.totalNet)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          ) : !payrollLoading && !payroll?.paid ? null : null}

          {!payrollLoading && !payroll?.paid && payroll && payroll.employees.length === 0 && (
            <p className="text-sm text-slate-400">{t('pay.noAttendance')}</p>
          )}

          <p className="text-xs text-slate-400">{t('pay.holidayNote')}</p>
        </div>
      ) : (
        <>
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="flex-1 sm:flex-none sm:w-56">
          <DateField value={selectedDate} max={today} onChange={handleDateChange} />
        </div>
        <Select value={monthFilter} onChange={(e) => setMonthFilter(e.target.value)} className="sm:w-56 w-full">
          {monthOptions(12).map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
        </Select>
        {!isSupervisor && (
          <div className="relative flex-1 sm:flex-none">
            <UserCircle size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <Select value={payrollEmpFilter} onChange={(e) => setPayrollEmpFilter(e.target.value)} className="pl-9 w-full sm:w-56">
              <option value="">All Employees</option>
              {employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </Select>
          </div>
        )}
      </div>

      {!canEdit && (
        <p className="text-sm text-amber-300 bg-amber-500/10 border border-amber-400/30 rounded-xl px-4 py-3">Attendance can only be edited on today's date. Past and future dates are view-only.</p>
      )}

      {payrollEmpFilter && (
        <div className="glass bg-white/[0.055] rounded-2xl shadow-sm border border-white/10 p-4 sm:p-5">
          {(() => {
            const employee = employees.find((item) => item.id === payrollEmpFilter);
            return employee ? (
              <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                <div className="relative w-full min-h-32 rounded-xl overflow-hidden border border-white/10 glass bg-white/[0.055] bg-cover bg-top" style={{ backgroundImage: `url(${letterhead})` }}>
                  {employee.profile_picture && photoUrls[employee.id] && (
                    <img src={photoUrls[employee.id]} alt={employee.name} className="absolute top-3 right-3 w-14 h-14 rounded-lg object-cover border border-white/10 glass bg-white/[0.055] shadow-sm" />
                  )}
                  <div className="absolute inset-x-0 bottom-0 bg-ink-900/90 backdrop-blur-md border-t border-white/10 px-4 py-2">
                    <p className="text-xs font-semibold uppercase tracking-wider text-amber-300">Payslip Preview</p>
                    <p className="text-sm font-bold text-slate-100 mt-0.5 truncate">{employee.name} · {employee.role || 'Staff'}</p>
                    <p className="text-xs text-slate-400">{monthOptions(12).find((month) => month.value === monthFilter)?.label || monthFilter} · Individual salary statement</p>
                  </div>
                </div>
              </div>
            ) : null;
          })()}
        </div>
      )}


      {/* Unmarked employees for selected date */}
      {availableEmployees.length > 0 && canEdit && (
        <div className="glass bg-white/[0.055] rounded-2xl shadow-sm border border-white/10 p-4 sm:p-5">
          <h3 className="font-semibold text-slate-200 mb-3 text-sm">
            Quick Mark for {formatDate(selectedDate)}
            {unmarked.length > 0 && <span className="text-slate-400 font-normal ml-1">({unmarked.length} remaining)</span>}
          </h3>
          {fridayLoadError && <p className="text-xs text-red-400 mb-2">{fridayLoadError}</p>}
          {unmarked.length === 0 ? (
            <p className="text-sm text-slate-400">All employees marked for this date.</p>
          ) : (
            <div className="space-y-2">
              {unmarked.map((emp) => (
                <div key={emp.id} className="flex flex-col sm:flex-row sm:items-center gap-2 rounded-xl border border-white/10 p-2 sm:p-1.5 sm:pr-2">
                  <div className="flex items-center gap-2 flex-1 min-w-0 px-1">
                    <Avatar name={emp.name} src={emp.profile_picture ? photoUrls[emp.id] : undefined} />
                    <span className="text-sm text-slate-400 font-medium min-w-0 truncate">{emp.name}</span>
                    {isFriday(selectedDate) && (fridayUnpaid(emp.id) ? (
                      <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-red-500/20 text-red-300 whitespace-nowrap">Absent (unpaid)</span>
                    ) : (
                      <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-300 whitespace-nowrap">Friday off</span>
                    ))}
                  </div>
                  <div className="flex gap-1.5">
                    {statusOrder.map((s) => (
                      <button
                        key={s}
                        onClick={() => {
                          if (s === 'public_holiday') {
                            setHolidayPromptEmp(emp.id);
                            setHolidayReason('');
                          } else if (s === 'late') {
                            setLatePromptEmp(emp.id);
                            setLateMinutes('');
                          } else {
                            setHolidayPromptEmp(null);
                            setLatePromptEmp(null);
                            quickMark(emp.id, s);
                          }
                        }}
                        className={`flex-1 sm:flex-none px-2.5 py-2 sm:py-1.5 text-xs font-medium rounded-lg border ${statusConfig[s].color} hover:opacity-80 active:scale-95 transition-all touch-manipulation`}
                      >
                        <span className="sm:hidden">{statusConfig[s].short}</span>
                        <span className="hidden sm:inline">{statusConfig[s].label}</span>
                      </button>
                    ))}
                  </div>
                  {holidayPromptEmp === emp.id && (
                    <div className="sm:w-full flex items-center gap-2 sm:pl-1 sm:pb-1">
                      <Input
                        type="text"
                        value={holidayReason}
                        onChange={(e) => setHolidayReason(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') finishHolidayPrompt(emp.id); }}
                        placeholder="Holiday occasion (optional) — e.g. UAE National Day"
                        maxLength={120}
                        className="flex-1 text-xs"
                        autoFocus
                      />
                      <Button size="sm" icon={<Check size={14} />} onClick={() => finishHolidayPrompt(emp.id)}>Mark</Button>
                    </div>
                  )}
                  {latePromptEmp === emp.id && (
                    <div className="sm:w-full flex items-center gap-2 sm:pl-1 sm:pb-1">
                      <Input
                        type="number"
                        value={lateMinutes}
                        onChange={(e) => setLateMinutes(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') finishLatePrompt(emp.id); }}
                        placeholder="Late minutes — e.g. 5, 10, 15"
                        className="flex-1 text-xs"
                        autoFocus
                      />
                      <Button size="sm" icon={<Check size={14} />} onClick={() => finishLatePrompt(emp.id)}>Mark</Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Today's records */}
      {loading ? (
        <div className="flex justify-center py-20"><div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" /></div>
      ) : records.length === 0 ? (
        availableEmployees.length === 0 ? (
          <EmptyState icon={CalendarCheck} title="No active employees on this date" message="No employee had joined and was active on the selected date." />
        ) : null
      ) : isMobile ? (
        <div className="space-y-3">
          {records.map((r) => {
            const emp = r.employee as unknown as Employee;
            const wage = calcWage(r, emp);
            return (
              <div key={r.id} className="glass bg-white/[0.055] rounded-2xl shadow-sm border border-white/10 p-4">
                <div className="flex items-start gap-3">
                  <Avatar name={emp.name} src={emp.profile_picture ? photoUrls[r.employee_id] : undefined} size="md" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-slate-100 truncate">{emp.name}</p>
                    <p className="text-xs text-slate-400">{emp.role || 'Staff'}</p>
                  </div>
                  {r.status === 'public_holiday' ? <HolidayBadge occasion={r.notes} /> : (
                    <span className={`px-2.5 py-1 text-xs font-medium rounded-full border flex-shrink-0 ${statusConfig[r.status].color}`}>
                      {statusConfig[r.status].label}{r.status === 'late' && r.late_minutes > 0 ? ` · ${r.late_minutes} min` : ''}
                    </span>
                  )}
                </div>
                <div className={`grid ${isSupervisor ? 'grid-cols-2' : 'grid-cols-3'} gap-2 mt-3`}>
                  <div className="text-center p-2 rounded-lg bg-white/[0.03]">
                    <p className="text-xs text-slate-400">OT Hrs</p>
                    <p className="text-sm font-semibold text-slate-200 mt-0.5">{r.overtime_hours}</p>
                  </div>
                  <div className="text-center p-2 rounded-lg bg-white/[0.03]">
                    <p className="text-xs text-slate-400">Advance</p>
                    <p className="text-sm font-semibold text-slate-200 mt-0.5">{formatCurrency(r.advance_payment)}</p>
                    {r.advance_reason && <p className="text-[11px] text-slate-400 mt-0.5 truncate" title={r.advance_reason}>{r.advance_reason}</p>}
                  </div>
                  {!isSupervisor && (
                    <div className="text-center p-2 rounded-lg bg-amber-500/10">
                      <p className="text-xs text-amber-400">Net Wage</p>
                      <p className="text-sm font-bold text-amber-300 mt-0.5">{formatCurrency(wage)}</p>
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2 mt-3 pt-3 border-t border-white/10">
                  {canEdit && <Button size="sm" variant="ghost" icon={<Pencil size={14} />} onClick={() => markToday(r.employee_id)}>Edit</Button>}
                  {!isSupervisor && (
                    <button onClick={() => exportEmployeePDF(r.employee_id)} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl text-amber-300 hover:bg-amber-500/15 transition-colors">
                      <FileDown size={14} /> Slip
                    </button>
                  )}
                  {canEdit && (
                    <button onClick={() => removeAtt(r.id)} className="ml-auto flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl text-red-400 hover:bg-red-500/15 transition-colors">
                      <Trash2 size={14} /> Remove
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="glass bg-white/[0.055] rounded-2xl shadow-sm border border-white/10 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="bg-white/[0.03] border-b border-white/10">
                  <th className="text-left text-xs font-semibold text-slate-400 px-4 py-3">Employee</th>
                  <th className="text-center text-xs font-semibold text-slate-400 px-4 py-3">Status</th>
                  <th className="text-center text-xs font-semibold text-slate-400 px-4 py-3">OT Hrs</th>
                  <th className="text-center text-xs font-semibold text-slate-400 px-4 py-3">Advance</th>
                  {!isSupervisor && <th className="text-center text-xs font-semibold text-slate-400 px-4 py-3">Net Wage</th>}
                  <th className="text-right text-xs font-semibold text-slate-400 px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {records.map((r) => {
                  const emp = r.employee as unknown as Employee;
                  const wage = calcWage(r, emp);
                  return (
                    <tr key={r.id} className="hover:bg-white/[0.06] transition-colors">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <Avatar name={emp.name} src={emp.profile_picture ? photoUrls[r.employee_id] : undefined} />
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-100 truncate">{emp.name}</p>
                            <p className="text-xs text-slate-400">{emp.role || 'Staff'}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-center">
                        {r.status === 'public_holiday' ? <HolidayBadge occasion={r.notes} /> : (
                          <span className={`px-2.5 py-1 text-xs font-medium rounded-full border ${statusConfig[r.status].color}`}>
                            {statusConfig[r.status].label}{r.status === 'late' && r.late_minutes > 0 ? ` · ${r.late_minutes} min` : ''}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center text-sm text-slate-400">{r.overtime_hours}</td>
                      <td className="px-4 py-3 text-center">
                        <p className="text-sm text-slate-400">{formatCurrency(r.advance_payment)}</p>
                        {r.advance_reason && <p className="text-xs text-slate-400 mt-0.5 max-w-[12rem] mx-auto truncate" title={r.advance_reason}>{r.advance_reason}</p>}
                      </td>
                      {!isSupervisor && <td className="px-4 py-3 text-center text-sm font-bold text-slate-100">{formatCurrency(wage)}</td>}
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          {canEdit && <Button size="sm" variant="ghost" onClick={() => markToday(r.employee_id)}>Edit</Button>}
                          {!isSupervisor && (
                            <button onClick={() => exportEmployeePDF(r.employee_id)} className="p-2 rounded-lg text-amber-300 hover:bg-amber-500/15 transition-colors" title="Export monthly slip">
                              <FileDown size={14} />
                            </button>
                          )}
                          {canEdit && <button onClick={() => removeAtt(r.id)} className="p-2 rounded-lg text-red-400 hover:bg-red-500/15 transition-colors" title="Remove">
                            <Trash2 size={14} />
                          </button>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      </>

      )}

      {adjustEmpId && (() => {
        const target = absentReport.find((s) => s.id === adjustEmpId);
        if (!target) return null;
        return (
          <FridayAdjustModal
            employeeId={target.id}
            employeeName={target.name}
            actualAbsentDates={[...target.absentDates, ...target.lookaheadAbsentDates]}
            adjustments={absAdjustments.filter((a) => a.employee_id === target.id)}
            rangeStart={absFrom}
            rangeEnd={absTo}
            linkEnd={addDays(absTo, 6)}
            availability={target.availability}
            onClose={() => setAdjustEmpId(null)}
            onChanged={loadAbsentReport}
          />
        );
      })()}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Mark Attendance"
        footer={
          <>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
              <Button onClick={saveAtt} loading={saving}>Save</Button>
            </div>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Employee">
            <Select value={empId} onChange={(e) => setEmpId(e.target.value)} disabled>
              <option value="">Select employee</option>
              {employees.map((e) => <option key={e.id} value={e.id}>{e.name} ({e.role})</option>)}
            </Select>
          </Field>
          <Field label="Date"><DateField value={selectedDate} disabled /></Field>
          <Field label="Status">
            <Select value={attForm.status} onChange={(e) => setAttForm({ ...attForm, status: e.target.value })}>
              <option value="present">Present (Full Day)</option>
              <option value="half_day">Half Day</option>
              <option value="public_holiday">Public Holiday</option>
              <option value="absent">Absent</option>
              <option value="leave">Leave</option>
              <option value="late">Late</option>
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Overtime Hours"><Input type="number" step="0.5" value={attForm.overtime_hours} onChange={(e) => setAttForm({ ...attForm, overtime_hours: e.target.value })} placeholder="0" /></Field>
            <Field label="Advance Payment"><Input type="number" value={attForm.advance_payment} onChange={(e) => setAttForm({ ...attForm, advance_payment: e.target.value })} placeholder="0" /></Field>
          </div>
          {Number(attForm.advance_payment) > 0 && (
            <Field label="Advance Reason"><Input type="text" value={attForm.advance_reason} onChange={(e) => setAttForm({ ...attForm, advance_reason: e.target.value })} placeholder="e.g. Medical bill, family emergency, rent" maxLength={200} /></Field>
          )}
          {attForm.status === 'public_holiday' && (
            <Field label="Holiday Reason / Occasion"><Input type="text" value={attForm.notes} onChange={(e) => setAttForm({ ...attForm, notes: e.target.value })} placeholder="e.g. UAE National Day (optional)" maxLength={200} /></Field>
          )}
          {attForm.status === 'late' && (
            <Field label="Late Minutes"><Input type="number" value={attForm.late_minutes} onChange={(e) => setAttForm({ ...attForm, late_minutes: e.target.value })} placeholder="e.g. 5, 10, 15" /></Field>
          )}
        </div>
      </Modal>

      <Modal
        open={batchModalOpen}
        onClose={() => setBatchModalOpen(false)}
        title="Mark All Employees"
        footer={
          <div className="flex justify-end">
            <Button variant="secondary" onClick={() => setBatchModalOpen(false)}>{t('ui.close')}</Button>
          </div>
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-400">Mark all employees for {formatDate(selectedDate)} with a single status. You can adjust individual records afterward.</p>
          <Field label="Holiday Reason / Occasion (optional)">
            <Input
              type="text"
              value={batchHolidayReason}
              onChange={(e) => setBatchHolidayReason(e.target.value)}
              placeholder="Only used when marking Public Holiday — e.g. UAE National Day"
              maxLength={120}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            {statusOrder.map((s) => (
              <button key={s} onClick={() => batchMark(s)} className={`px-4 py-3 rounded-xl border-2 font-medium text-sm ${statusConfig[s].color} hover:opacity-80 transition-opacity touch-manipulation`}>
                {statusConfig[s].label}
              </button>
            ))}
          </div>
        </div>
      </Modal>

      <Modal
        open={payrollConfirmOpen}
        onClose={() => setPayrollConfirmOpen(false)}
        title={t('pay.confirmTitle')}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setPayrollConfirmOpen(false)}>{t('pay.cancel')}</Button>
            <button
              type="button"
              className="btn-neon-paid flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold disabled:opacity-50 disabled:cursor-not-allowed"
              disabled={payrollBusy}
              onClick={paySalary}
            >
              <BadgeCheck size={17} /> {payrollBusy ? t('pay.processing') : t('pay.confirmBtn')}
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-400">{t('pay.confirmIntro')}</p>
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-slate-400">{t('pay.month')}</span>
              <span className="text-sm font-semibold text-slate-100">{payrollMonthLabel}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-slate-400">{t('pay.totalNet')}</span>
              <span className="text-sm font-bold text-emerald-300">{formatCurrency(payroll?.totalNet ?? 0)}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-slate-400">{t('pay.advancesSettled')}</span>
              <span className="text-sm font-semibold text-amber-300">{formatCurrency(payroll?.totalAdvance ?? 0)}</span>
            </div>
            <div className="flex items-center justify-between gap-3 pt-2 border-t border-white/10">
              <span className="text-xs text-slate-400">{t('pay.employees')}</span>
              <span className="text-sm font-semibold text-slate-100">{payroll?.employees.length ?? 0}</span>
            </div>
          </div>
          <p className="text-xs text-slate-400">{t('pay.confirmNote')}</p>
        </div>
      </Modal>

      {/* Mobile bottom action bar (Stitch design) */}
      <div className="sm:hidden fixed bottom-0 inset-x-0 z-30 pointer-events-none">
        <div className="mx-3 mb-[5.5rem] flex gap-2 pointer-events-auto">
          {canEdit && (
            <button
              onClick={() => setBatchModalOpen(true)}
              className="flex-1 h-12 rounded-full glass-strong border border-white/15 text-sm font-semibold text-slate-100 shadow-glass active:scale-[0.98] transition-transform flex items-center justify-center gap-2"
            >
              <Users size={16} /> Mark All
            </button>
          )}
          {!isSupervisor && (
            <button
              onClick={() => payrollEmpFilter ? exportEmployeePDF(payrollEmpFilter) : exportMonthlyPDF()}
              className="flex-1 h-12 rounded-full bg-gradient-to-b from-amber-400 to-amber-600 text-white text-sm font-semibold shadow-xl shadow-amber-500/40 active:scale-[0.98] transition-transform flex items-center justify-center gap-2"
            >
              <FileDown size={16} /> {payrollEmpFilter ? 'Payslip' : 'Monthly PDF'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
