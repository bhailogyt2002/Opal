// Friday absent rule: an actual absent on a non-Friday links to the next Friday.
// That Friday counts as an auto-linked absent unless it is already an actual absent,
// the admin waived it (relief), or it was added manually. Actual absents are never changed.

export type FridayAdjustmentKind = 'relief' | 'manual';

export type FridayAdjustment = {
  id: string;
  employee_id: string;
  friday_date: string;
  kind: FridayAdjustmentKind;
  reason: string;
};

export type FridaySummary = {
  actual: number;
  autoLinked: string[];
  relieved: string[];
  manual: string[];
  counted: string[];
  total: number;
};

function dayOf(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function nextFriday(date: string): string {
  return addDays(date, (5 - dayOf(date) + 7) % 7);
}

export function isFriday(date: string): boolean {
  return dayOf(date) === 5;
}

export function isFridayUnpaid(absentDates: string[], adjustments: FridayAdjustment[], friday: string): boolean {
  return summarizeFridayAbsents(absentDates, adjustments, addDays(friday, -6), addDays(friday, -1), friday).counted.includes(friday);
}

export function summarizeFridayAbsents(
  absentDates: string[],
  adjustments: FridayAdjustment[],
  rangeStart: string,
  rangeEnd: string,
  linkEnd: string = rangeEnd,
  isVisible: (date: string) => boolean = () => true,
): FridaySummary {
  const actualSet = new Set(absentDates);
  const inRange = (d: string, end: string) => d >= rangeStart && d <= end;
  const actualDates = absentDates.filter((d) => inRange(d, rangeEnd));

  const autoLinked = Array.from(new Set(
    actualDates
      .filter((d) => !isFriday(d))
      .map(nextFriday)
      .filter((f) => inRange(f, linkEnd) && !actualSet.has(f) && isVisible(f)),
  )).sort();

  const relieved = adjustments
    .filter((a) => a.kind === 'relief' && inRange(a.friday_date, linkEnd) && !actualSet.has(a.friday_date))
    .map((a) => a.friday_date)
    .sort();
  const reliefSet = new Set(relieved);

  const manual = adjustments
    .filter((a) => a.kind === 'manual' && inRange(a.friday_date, linkEnd) && !actualSet.has(a.friday_date) && isVisible(a.friday_date))
    .map((a) => a.friday_date)
    .sort();

  const counted = Array.from(new Set([
    ...autoLinked.filter((f) => !reliefSet.has(f)),
    ...manual,
  ])).sort();

  return {
    actual: actualDates.length,
    autoLinked,
    relieved,
    manual,
    counted,
    total: actualDates.length + counted.length,
  };
}
