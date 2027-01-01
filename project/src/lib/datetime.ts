const pad = (value: number) => String(value).padStart(2, '0');

/** 27/11/2026, 04:40 PM — the format every handover timestamp is shown in. */
export function formatDateTime12(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const hours = d.getHours();
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  const meridiem = hours >= 12 ? 'PM' : 'AM';
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}, ${pad(hour12)}:${pad(d.getMinutes())} ${meridiem}`;
}

export type Meridiem = 'AM' | 'PM';

export type AmPmParts = {
  date: string;
  hour: string;
  minute: string;
  meridiem: Meridiem;
};

/** Splits a timestamp into the pieces the add/edit form edits separately. */
export function toAmPmParts(iso: string | null): AmPmParts {
  const parsed = iso ? new Date(iso) : new Date();
  const d = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const hours = d.getHours();
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    hour: pad(hour12),
    minute: pad(d.getMinutes()),
    meridiem: hours >= 12 ? 'PM' : 'AM',
  };
}

/** Turns the form pieces back into a timestamp, or null when the date is incomplete. */
export function fromAmPmParts(parts: AmPmParts): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(parts.date);
  if (!match) return null;
  const hour = Number(parts.hour);
  const minute = Number(parts.minute);
  if (!Number.isFinite(hour) || hour < 1 || hour > 12) return null;
  if (!Number.isFinite(minute) || minute < 0 || minute > 59) return null;
  const hours24 = (hour % 12) + (parts.meridiem === 'PM' ? 12 : 0);
  const d = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), hours24, minute, 0, 0);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

/** "3h 20m" / "45m" — used for how long a driver kept a vehicle. */
export function formatDuration(hours: number): string {
  if (!Number.isFinite(hours) || hours <= 0) return '0m';
  if (hours < 1) return `${Math.round(hours * 60)}m`;
  const whole = Math.floor(hours);
  const mins = Math.round((hours - whole) * 60);
  return mins > 0 ? `${whole}h ${mins}m` : `${whole}h`;
}

export function hoursBetween(from: string, to: string): number {
  return Math.max(0, (new Date(to).getTime() - new Date(from).getTime()) / 3600000);
}
