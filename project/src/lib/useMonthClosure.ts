import { useEffect, useState } from 'react';
import { supabase, type ExpenseMonthClosure } from '@/lib/supabase';

/** Whether the given `YYYY-MM` month is closed, plus the closure record. */
export function useMonthClosure(month: string) {
  const [closure, setClosure] = useState<ExpenseMonthClosure | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    if (!month) { setClosure(null); setLoading(false); return; }
    setLoading(true);
    (async () => {
      const { data } = await supabase
        .from('expense_month_closures')
        .select('*')
        .eq('month', month)
        .maybeSingle();
      if (!active) return;
      setClosure((data as ExpenseMonthClosure | null) ?? null);
      setLoading(false);
    })();
    return () => { active = false; };
  }, [month]);

  return { closure, closed: closure?.status === 'closed', loading, setClosure };
}
