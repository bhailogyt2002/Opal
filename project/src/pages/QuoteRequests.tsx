import { useEffect, useState, useCallback } from 'react';
import { Inbox, Phone, Mail, MessageSquare, CheckCircle2, Clock, XCircle, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatDate } from '@/lib/format';
import EmptyState from '@/components/ui/EmptyState';

type QuoteRequest = {
  id: string;
  name: string;
  phone: string;
  email: string;
  service: string;
  message: string;
  status: 'new' | 'contacted' | 'closed';
  created_at: string;
};

const statusConfig = {
  new: { label: 'New', icon: Clock, color: 'bg-amber-500/20 text-amber-300' },
  contacted: { label: 'Contacted', icon: CheckCircle2, color: 'bg-emerald-500/20 text-emerald-300' },
  closed: { label: 'Closed', icon: XCircle, color: 'bg-white/[0.06] text-slate-400' },
};

export default function QuoteRequests() {
  const [quotes, setQuotes] = useState<QuoteRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'new' | 'contacted' | 'closed'>('all');

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase.from('quote_requests').select('*').order('created_at', { ascending: false });
    setQuotes((data || []) as QuoteRequest[]);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const updateStatus = async (id: string, status: 'new' | 'contacted' | 'closed') => {
    await supabase.from('quote_requests').update({ status }).eq('id', id);
    load();
  };

  const remove = async (id: string) => {
    if (!confirm('Delete this quote request?')) return;
    await supabase.from('quote_requests').delete().eq('id', id);
    load();
  };

  const filtered = filter === 'all' ? quotes : quotes.filter((q) => q.status === filter);

  const counts = {
    all: quotes.length,
    new: quotes.filter((q) => q.status === 'new').length,
    contacted: quotes.filter((q) => q.status === 'contacted').length,
    closed: quotes.filter((q) => q.status === 'closed').length,
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-100">Quote Requests</h1>
        <p className="text-slate-400 text-sm mt-1">Inquiries from the public showcase website</p>
      </div>

      <div className="flex rounded-xl bg-white/[0.06] p-1 w-fit">
        {(['all', 'new', 'contacted', 'closed'] as const).map((s) => (
          <button key={s} onClick={() => setFilter(s)} className={`px-4 py-1.5 text-xs font-medium rounded-lg capitalize transition-all ${filter === s ? 'bg-white/[0.055] text-slate-100 shadow-sm' : 'text-slate-400'}`}>
            {s} ({counts[s]})
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex justify-center py-20"><div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" /></div>
      ) : filtered.length === 0 ? (
        <EmptyState icon={Inbox} title="No quote requests" message="Quote requests submitted from the public website will appear here." />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map((q) => {
            const sc = statusConfig[q.status];
            return (
              <div key={q.id} className="glass bg-white/[0.055] rounded-2xl shadow-sm border border-white/10 p-5">
                <div className="flex items-start justify-between mb-3">
                  <div>
                    <h3 className="font-bold text-slate-100">{q.name}</h3>
                    <p className="text-xs text-slate-400 mt-0.5">{formatDate(q.created_at)}</p>
                  </div>
                  <span className={`px-2.5 py-1 text-xs font-medium rounded-full flex items-center gap-1 ${sc.color}`}>
                    <sc.icon size={11} /> {sc.label}
                  </span>
                </div>
                <div className="space-y-1.5 text-sm text-slate-400">
                  {q.phone && <a href={`tel:${q.phone}`} className="flex items-center gap-2 hover:text-blue-300 transition-colors"><Phone size={14} className="text-slate-400" /> {q.phone}</a>}
                  {q.email && <a href={`mailto:${q.email}`} className="flex items-center gap-2 hover:text-blue-300 transition-colors"><Mail size={14} className="text-slate-400" /> {q.email}</a>}
                  {q.service && <p className="text-xs font-medium text-slate-400 bg-white/[0.03] rounded-lg px-3 py-1.5 mt-2">{q.service}</p>}
                  {q.message && <div className="flex gap-2 mt-2 pt-2 border-t border-white/10"><MessageSquare size={14} className="text-slate-400 flex-shrink-0 mt-0.5" /><p className="text-sm text-slate-400">{q.message}</p></div>}
                </div>
                <div className="flex items-center gap-2 mt-4 pt-3 border-t border-white/10">
                  {q.phone && (
                    <a href={`https://wa.me/${q.phone.replace(/[^0-9]/g, '')}`} target="_blank" rel="noreferrer" className="text-xs font-medium px-3 py-1.5 rounded-lg bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/25 transition-colors">WhatsApp</a>
                  )}
                  <select value={q.status} onChange={(e) => updateStatus(q.id, e.target.value as 'new' | 'contacted' | 'closed')} className="text-xs font-medium px-3 py-1.5 rounded-lg border border-white/10 text-slate-400 glass bg-white/[0.055]">
                    <option value="new">Mark as New</option>
                    <option value="contacted">Mark as Contacted</option>
                    <option value="closed">Mark as Closed</option>
                  </select>
                  <button onClick={() => remove(q.id)} className="ml-auto p-2 rounded-lg text-red-400 hover:bg-red-500/15 transition-colors">
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
