export type HolidayRuleRow = {
  employee_id: string;
  date: string;
  status: string;
};

const nextDay = (date: string): string => {
  const d = new Date(`${date}T00:00:00`);
  d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
};

/**
 * Sandwich / post-holiday absence rule: consecutive "public_holiday" days are
 * paid unless the employee is marked "absent" on the next marked day right
 * after the run — then every day of that run is treated as an unpaid
 * deduction (same as Absent). Returns the set of holiday dates to deduct.
 */
export function deductedHolidayDates(rows: HolidayRuleRow[]): Set<string> {
  const byEmployee = new Map<string, HolidayRuleRow[]>();
  for (const r of rows) {
    if (r.status !== 'public_holiday' && r.status !== 'absent') continue;
    let list = byEmployee.get(r.employee_id);
    if (!list) {
      list = [];
      byEmployee.set(r.employee_id, list);
    }
    list.push(r);
  }

  const deducted = new Set<string>();
  for (const list of byEmployee.values()) {
    list.sort((a, b) => a.date.localeCompare(b.date));
    for (let i = 0; i < list.length; i++) {
      if (list[i].status !== 'public_holiday') continue;
      let j = i;
      while (
        j + 1 < list.length &&
        list[j + 1].status === 'public_holiday' &&
        nextDay(list[j].date) === list[j + 1].date
      ) {
        j++;
      }
      const after = list[j + 1];
      if (after && after.status === 'absent') {
        for (let k = i; k <= j; k++) deducted.add(list[k].date);
      }
      i = j;
    }
  }
  return deducted;
}
