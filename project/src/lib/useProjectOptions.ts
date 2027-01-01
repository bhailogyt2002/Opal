import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { resolveStoredUrls } from '@/lib/r2';
import type { ProjectOption } from '@/components/bills/ProjectSelect';

type Result = { options: ProjectOption[]; loading: boolean; error: string };

/** Loads project thumbnails and shapes them for the shared ProjectSelect. */
export function useProjectOptions(activeOnly = true): Result {
  const [options, setOptions] = useState<ProjectOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      let query = supabase.from('projects').select('id, name, location, client_name, thumbnail, photos').order('name');
      if (activeOnly) query = query.eq('status', 'active');
      const { data, error: loadErr } = await query;

      if (!active) return;
      if (loadErr) {
        setError('Could not load projects. Please close and try again.');
        setLoading(false);
        return;
      }

      const rows = data ?? [];
      const thumbPaths = rows
        .map((p) => p.thumbnail || (p.photos || [])[0] || '')
        .filter((v): v is string => Boolean(v));

      let urlMap: Record<string, string> = {};
      try {
        if (thumbPaths.length) urlMap = await resolveStoredUrls(thumbPaths, 'documents');
      } catch {
        urlMap = {};
      }

      if (!active) return;
      setOptions(rows.map((p) => {
        const path = p.thumbnail || (p.photos || [])[0] || '';
        return {
          id: p.id,
          name: p.name,
          location: p.location || '',
          client_name: p.client_name || '',
          thumbnailUrl: path ? urlMap[path] ?? null : null,
        };
      }));
      setLoading(false);
    })();
    return () => { active = false; };
  }, [activeOnly]);

  return { options, loading, error };
}
