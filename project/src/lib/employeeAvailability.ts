import type { Employee } from '@/lib/supabase';

export type AvailabilityFields = Pick<Employee, 'status' | 'joining_date' | 'inactive_date' | 'leave_start_date' | 'rejoin_date'>;

export type WorkState = 'active' | 'on_leave' | 'inactive';

export function isOnLeaveOn(emp: AvailabilityFields, date: string): boolean {
  if (!emp.leave_start_date) return false;
  return date >= emp.leave_start_date && (!emp.rejoin_date || date < emp.rejoin_date);
}

export function isAvailableOn(emp: AvailabilityFields, date: string): boolean {
  if (date < emp.joining_date) return false;
  if (emp.inactive_date) {
    if (date > emp.inactive_date) return false;
  } else if (emp.status === 'inactive') {
    return false;
  }
  return !isOnLeaveOn(emp, date);
}

export function isDeactivatedAbsentOn(emp: AvailabilityFields, date: string): boolean {
  return !!emp.inactive_date && date > emp.inactive_date;
}

export function workStateOn(emp: AvailabilityFields, today: string): WorkState {
  const inactive = emp.inactive_date ? today > emp.inactive_date : emp.status === 'inactive';
  if (inactive) return 'inactive';
  if (isOnLeaveOn(emp, today)) return 'on_leave';
  return 'active';
}
