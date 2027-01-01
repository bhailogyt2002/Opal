import { useState, useEffect, useCallback } from 'react';
import { RefreshCw, Search, ShieldAlert, Activity } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import Button from '@/components/ui/Button';

type ActivityRow = {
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

export default function ActivityLog() {
  const { user } = useAuth();
  const [rows, setRows] = useState<ActivityRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState('all');
  const [actorFilter, setActorFilter] = useState('all');

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('activity_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(300);

      if (error) {
        console.error('fetchLogs error:', error.message);
        setRows([]);
      } else {
        setRows((data as ActivityRow[]) || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?.role === 'admin') {
      fetchLogs();
    } else {
      setLoading(false);
    }
  }, [user?.role, fetchLogs]);

  if (user?.role !== 'admin') {
    return (
      <div className="glass bg-white/[0.055] rounded-2xl border border-white/10 p-8 text-center">
        <ShieldAlert size={28} className="mx-auto text-amber-300" />
        <h2 className="mt-3 text-lg font-bold text-slate-100">Admin Only</h2>
        <p className="mt-1 text-sm text-slate-400">Activity Log sirf admin ke liye available hai.</p>
      </div>
    );
  }

  const modules = Array.from(new Set(rows.map((r) => r.module))).sort();
  const actors = Array.from(new Set(rows.map((r) => r.actor_name))).sort();

  const filtered = rows.filter((r) => {
    if (moduleFilter !== 'all' && r.module !== moduleFilter) return false;
    if (actorFilter !== 'all' && r.actor_name !== actorFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      r.summary.toLowerCase().includes(q) ||
      r.actor_name.toLowerCase().includes(q) ||
      (r.actor_username || '').toLowerCase().includes(q) ||
      r.module.toLowerCase().includes(q) ||
      r.action.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center text-amber-300">
            <Activity size={20} />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white">Activity Log</h1>
            <p className="text-xs text-slate-400">Supervisor aur portal users ki tamam changes & actions</p>
          </div>
        </div>
        <Button variant="secondary" onClick={fetchLogs} loading={loading}>
          <RefreshCw size={15} className="me-1.5" /> Refresh
        </Button>
      </div>

      <div className="glass bg-white/[0.04] border border-white/10 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="relative">
          <Search size={15} className="absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search summary, user, module..."
            className="w-full rounded-xl border border-white/15 bg-white/[0.06] ps-9 pe-3 py-2 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-400/50"
          />
        </div>

        <select
          value={actorFilter}
          onChange={(e) => setActorFilter(e.target.value)}
          className="rounded-xl border border-white/15 bg-ink-900 px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-400/50"
        >
          <option value="all">All Users / Supervisors</option>
          {actors.map((a) => (
            <option key={a} value={a}>{a}</option>
          ))}
        </select>

        <select
          value={moduleFilter}
          onChange={(e) => setModuleFilter(e.target.value)}
          className="rounded-xl border border-white/15 bg-ink-900 px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-400/50"
        >
          <option value="all">All Modules</option>
          {modules.map((m) => (
            <option key={m} value={m}>{m}</option>
          ))}
        </select>
      </div>

      <div className="glass bg-white/[0.04] border border-white/10 rounded-2xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-400">Loading activity logs...</div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">Koi activity record nahi mila.</div>
        ) : (
          <div className="divide-y divide-white/10">
            {filtered.map((row) => (
              <div key={row.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-white/[0.03]">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-white">{row.actor_name}</span>
                    <span className="px-2 py-0.5 rounded-full bg-white/10 text-slate-300 uppercase text-[10px]">
                      {row.actor_role}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 text-[10px]">
                      {row.module}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-300 text-[10px]">
                      {row.action}
                    </span>
                  </div>
                  <p className="text-sm text-slate-200 break-words">{row.summary}</p>
                </div>
                <div className="text-xs text-slate-400 shrink-0">
                  {new Date(row.created_at).toLocaleString()}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}