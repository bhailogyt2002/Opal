import { useEffect, useState } from 'react';
import { supabase, type ExpenseLine } from '@/lib/supabase';

/**
 * Item names and sizes used in earlier material purchases, so the same values
 * can be picked with one tap in any expense form.
 */
export function useRecentExpenseLines() {
  const [lines, setLines] = useState<ExpenseLine[]>([]);

  useEffect(() => {
    let active = true;
    (async () => {
      const [a, b] = await Promise.all([
        supabase.from('project_expenses').select('items').order('created_at', { ascending: false }).limit(100),
        supabase.from('expenses').select('items').order('created_at', { ascending: false }).limit(100),
      ]);
      if (!active) return;
      const rows = [...(a.data || []), ...(b.data || [])] as { items?: ExpenseLine[] | null }[];
      setLines(rows.flatMap((r) => r.items ?? []));
    })();
    return () => { active = false; };
  }, []);

  const knownItems = Array.from(new Set<string>(['Angle', 'Glue', 'Hardner', ...lines.map((l) => l.item).filter(Boolean)]));
  const sizeMap = new Map<string, ExpenseLine>();
  for (const l of lines) {
    if (l.size && !sizeMap.has(`${l.size}|${l.unit}`)) sizeMap.set(`${l.size}|${l.unit}`, l);
  }

  return { knownItems, recentSizes: Array.from(sizeMap.values()).slice(0, 8) };
}
