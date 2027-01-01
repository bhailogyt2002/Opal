import { useCallback, useEffect, useState } from 'react';
import { Share2, Save, AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import {
  loadSocialLinks,
  updateSocialLink,
  isValidSocialUrl,
  type SocialLink,
  type SocialPlatform,
} from '@/lib/socialLinks';
import SocialIcon from '@/components/ui/SocialIcon';
import { Field, Input } from '@/components/ui/FormField';

type Feedback = { tone: 'ok' | 'error'; text: string } | null;

const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong. Please try again.');

export default function SocialMediaSettings() {
  const [links, setLinks] = useState<SocialLink[]>([]);
  const [drafts, setDrafts] = useState<Partial<Record<SocialPlatform, string>>>({});
  const [feedback, setFeedback] = useState<Partial<Record<SocialPlatform, Feedback>>>({});
  const [busy, setBusy] = useState<SocialPlatform | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const rows = await loadSocialLinks();
      setLinks(rows);
      setDrafts(Object.fromEntries(rows.map((r) => [r.platform, r.url])));
    } catch (e) {
      setLoadError(errorText(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const showFeedback = (platform: SocialPlatform, fb: Feedback) => {
    setFeedback((prev) => ({ ...prev, [platform]: fb }));
    if (fb?.tone === 'ok') {
      setTimeout(() => setFeedback((prev) => ({ ...prev, [platform]: null })), 2500);
    }
  };

  const patchLocal = (platform: SocialPlatform, patch: Partial<SocialLink>) => {
    setLinks((prev) => prev.map((l) => (l.platform === platform ? { ...l, ...patch } : l)));
  };

  const saveUrl = async (link: SocialLink) => {
    const url = (drafts[link.platform] ?? '').trim();
    if (!isValidSocialUrl(url)) {
      showFeedback(link.platform, { tone: 'error', text: 'Enter a full link starting with https://' });
      return;
    }
    setBusy(link.platform);
    try {
      await updateSocialLink(link.platform, { url });
      patchLocal(link.platform, { url });
      setDrafts((prev) => ({ ...prev, [link.platform]: url }));
      showFeedback(link.platform, { tone: 'ok', text: 'Link saved' });
    } catch (e) {
      showFeedback(link.platform, { tone: 'error', text: errorText(e) });
    } finally {
      setBusy(null);
    }
  };

  const toggleEnabled = async (link: SocialLink) => {
    const next = !link.is_enabled;
    if (next && link.url === '') {
      showFeedback(link.platform, { tone: 'error', text: 'Add and save a link before showing this button' });
      return;
    }
    setBusy(link.platform);
    patchLocal(link.platform, { is_enabled: next });
    try {
      await updateSocialLink(link.platform, { is_enabled: next });
      showFeedback(link.platform, { tone: 'ok', text: next ? 'Now shown on the website' : 'Hidden from the website' });
    } catch (e) {
      patchLocal(link.platform, { is_enabled: link.is_enabled });
      showFeedback(link.platform, { tone: 'error', text: errorText(e) });
    } finally {
      setBusy(null);
    }
  };

  if (loading) {
    return <div className="flex justify-center py-20"><div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" /></div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-100 flex items-center gap-2"><Share2 size={24} className="text-amber-400" /> Social Media</h1>
        <p className="text-slate-400 text-sm mt-1">Set your profile links and choose which buttons appear on the public website</p>
      </div>

      {loadError && (
        <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-red-500/10 text-red-400 text-sm">
          <span className="flex items-center gap-2"><AlertCircle size={16} />Could not load social links: {loadError}</span>
          <button onClick={load} className="font-medium underline underline-offset-2">Try again</button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {links.map((link) => {
          const fb = feedback[link.platform];
          const draft = drafts[link.platform] ?? '';
          const dirty = draft.trim() !== link.url;
          const isBusy = busy === link.platform;
          return (
            <div key={link.platform} className="glass bg-white/[0.055] rounded-2xl shadow-sm border border-white/10 p-5 transition-shadow hover:shadow-md">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-slate-900/80 text-white flex items-center justify-center shrink-0">
                  <SocialIcon platform={link.platform} size={18} />
                </div>
                <div className="flex-1 min-w-0">
                  <h2 className="font-semibold text-slate-100">{link.label}</h2>
                  <p className={`text-xs font-medium ${link.is_enabled ? 'text-emerald-300' : 'text-slate-400'}`}>
                    {link.is_enabled ? 'Shown on website' : 'Hidden'}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={link.is_enabled}
                  aria-label={`Show ${link.label} on website`}
                  disabled={isBusy}
                  onClick={() => toggleEnabled(link)}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 disabled:opacity-50 ${link.is_enabled ? 'bg-emerald-500' : 'bg-white/15'}`}
                >
                  <span className={`inline-block h-5 w-5 rounded-full bg-white/[0.055] shadow transition-transform duration-200 ${link.is_enabled ? 'translate-x-5' : 'translate-x-0.5'}`} />
                </button>
              </div>

              <div className="mt-4">
                <Field label="Destination URL">
                  <Input
                    value={draft}
                    onChange={(e) => setDrafts((prev) => ({ ...prev, [link.platform]: e.target.value }))}
                    placeholder="https://"
                    inputMode="url"
                  />
                </Field>
              </div>

              <div className="mt-3 flex items-center justify-between gap-3 min-h-[36px]">
                <p className={`text-xs flex items-center gap-1.5 ${fb?.tone === 'error' ? 'text-red-400' : 'text-emerald-300'}`}>
                  {fb?.tone === 'error' && <AlertCircle size={14} />}
                  {fb?.tone === 'ok' && <CheckCircle2 size={14} />}
                  {fb?.text}
                </p>
                <button
                  type="button"
                  onClick={() => saveUrl(link)}
                  disabled={!dirty || isBusy}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900/80 text-white text-sm font-medium hover:bg-slate-800 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {isBusy ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                  Save link
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
