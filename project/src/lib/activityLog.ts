import { supabase } from '@/lib/supabase';
import type { PortalUser } from '@/lib/auth';

export type ActivityLogInput = {
  actor?: PortalUser | null;
  module: string;
  action: string;
  entityId?: string | null;
  summary: string;
  meta?: Record<string, unknown> | null;
};export type ActivityLogRow = {
  id: string;
  actor_id: string | null;
  actor_username: string | null;
  actor_name: string;
  actor_role: string;
  module: string;
  action: string;
  entity_id: string | null;
  summary: string;
  meta: Record<string, unknown> | null;
  created_at: string;
};

export async function logActivity(input: ActivityLogInput): Promise<void> {
  try {
    const actor = input.actor ?? null;
    const payload = {
      actor_id: actor?.id ?? null,
      actor_username: actor?.username ?? null,
      actor_name: actor?.display_name || actor?.username || 'System',
      actor_role: actor?.role ?? 'system',
      module: input.module,
      action: input.action,
      entity_id: input.entityId ?? null,
      summary: input.summary,
      meta: input.meta ?? null,
    };

    const { error } = await supabase.from('activity_logs').insert(payload);
    if (error) {
      console.error('logActivity insert error:', error.message);
    }
  } catch (err) {
    console.error('logActivity unexpected error:', err);
  }
}export async function fetchActivityLogs(limit = 300): Promise<ActivityLogRow[]> {
  try {
    const { data, error } = await supabase
      .from('activity_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) {
      console.error('fetchActivityLogs error:', error.message);
      return [];
    }

    return (data as ActivityLogRow[]) || [];
  } catch (err) {
    console.error('fetchActivityLogs unexpected error:', err);
    return [];
  }
}