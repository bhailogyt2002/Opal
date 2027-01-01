import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

const STORAGE_KEY = 'aurastone_show_amounts';

/**
 * Amount privacy. Hidden is the default on every page load — amounts stay
 * masked until the user taps the eye. `alwaysVisible` is for people who are
 * allowed to edit numbers.
 */
export function useAmountPrivacy(alwaysVisible = false) {
  const [visible, setVisible] = useState(alwaysVisible);

  useEffect(() => {
    if (alwaysVisible) setVisible(true);
  }, [alwaysVisible]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && !alwaysVisible) setVisible(e.newValue === 'shown');
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [alwaysVisible]);

  const toggle = () => setVisible((v) => {
    const next = !v;
    try { localStorage.setItem(STORAGE_KEY, next ? 'shown' : 'hidden'); } catch { /* ignore */ }
    return next;
  });

  return { visible, toggle };
}

/** The list of `YYYY-MM` months that actually have expense records. */
export function useExpenseMonths() {
  const [months, setMonths] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    (async () => {
      const { data } = await supabase
        .from('expenses')
        .select('expense_date')
        .order('expense_date', { ascending: false })
        .limit(2000);
      if (!active) return;
      const set = new Set<string>();
      for (const row of (data ?? []) as { expense_date: string }[]) {
        if (row.expense_date) set.add(row.expense_date.slice(0, 7));
      }
      setMonths(Array.from(set).sort().reverse());
    })();
    return () => { active = false; };
  }, []);

  return months;
}
