import { useEffect, useState, useCallback } from 'react';
import { Globe, Phone, MessageCircle, Mail, MapPin, Image as ImageIcon, Upload, Trash2, Save, AlertCircle, CheckCircle2, Loader2, Eye, Plus, ChevronLeft, ChevronRight } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { uploadToR2, getR2DownloadUrl, deleteFromR2 } from '@/lib/r2';
import { loadSiteSettings, clearSettingsCache, DEFAULT_SETTINGS, DEFAULT_HERO_IMAGES, type SiteSettings } from '@/lib/showcase';
import MediaPreview, { usePreviewUrls, type PreviewItem } from '@/components/ui/MediaPreview';
import Button from '@/components/ui/Button';
import { Field, Input, Textarea } from '@/components/ui/FormField';

export default function WebsiteSettings() {
  const [settings, setSettings] = useState<SiteSettings>(DEFAULT_SETTINGS);
  const [heroImageKeys, setHeroImageKeys] = useState<string[]>([]);
  const [heroImageUrls, setHeroImageUrls] = useState<string[]>(DEFAULT_HERO_IMAGES);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingHero, setUploadingHero] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const { previewItems, previewIndex, setPreviewIndex, previewOpen, openPreview, closePreview } = usePreviewUrls();

  const load = useCallback(async () => {
    setLoading(true);
    const s = await loadSiteSettings(true);
    setSettings(s);
    setHeroImageKeys(s.hero_images);
    if (s.hero_images.length > 0) {
      const urls: string[] = [];
      for (const key of s.hero_images) {
        try { urls.push(await getR2DownloadUrl(key)); } catch { /* skip */ }
      }
      setHeroImageUrls(urls.length > 0 ? urls : DEFAULT_HERO_IMAGES);
    } else {
      setHeroImageUrls(DEFAULT_HERO_IMAGES);
    }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const saveContact = async () => {
    setSaving(true);
    setError('');
    setSuccess('');
    const { data, error: err } = await supabase
      .from('site_settings')
      .update({
        company_name: settings.company_name,
        tagline: settings.tagline,
        phone: settings.phone,
        whatsapp: settings.whatsapp,
        email: settings.email,
        address: settings.address,
        map_query: settings.map_query,
        hero_headline: settings.hero_headline,
        hero_subheadline: settings.hero_subheadline,
        updated_at: new Date().toISOString(),
      })
      .eq('id', 1)
      .select();
    setSaving(false);
    if (err) {
      setError(`Save failed: ${err.message}`);
    } else if (!data || data.length === 0) {
      setError('Save failed: no rows were updated. Please try again.');
    } else {
      clearSettingsCache();
      setSuccess('Website settings saved. Changes are now live on the public site.');
    }
  };

  const MAX_HERO_IMAGES = 10;

  const uploadHeroImage = async (file: File) => {
    if (heroImageKeys.length >= MAX_HERO_IMAGES) {
      setError(`Maximum ${MAX_HERO_IMAGES} hero images allowed. Remove one before uploading another.`);
      return;
    }
    setUploadingHero(true);
    setError('');
    setSuccess('');
    try {
      const id = `hero-${Date.now()}`;
      const key = await uploadToR2('hero', id, file);
      const newKeys = [...heroImageKeys, key];
      const { data, error: err } = await supabase.from('site_settings').update({ hero_images: newKeys, updated_at: new Date().toISOString() }).eq('id', 1).select();
      if (err) throw err;
      if (!data || data.length === 0) throw new Error('No rows updated — save failed.');
      clearSettingsCache();
      setHeroImageKeys(newKeys);
      const url = await getR2DownloadUrl(key);
      setHeroImageUrls([...heroImageUrls, url]);
      setSuccess('Hero image uploaded and is now live.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploadingHero(false);
    }
  };

  const persistHeroOrder = async (newKeys: string[]) => {
    const { data, error: err } = await supabase.from('site_settings').update({ hero_images: newKeys, updated_at: new Date().toISOString() }).eq('id', 1).select();
    if (err) throw err;
    if (!data || data.length === 0) throw new Error('No rows updated — save failed.');
    clearSettingsCache();
  };

  const moveHeroImage = async (idx: number, dir: -1 | 1) => {
    const newIdx = idx + dir;
    if (newIdx < 0 || newIdx >= heroImageKeys.length) return;
    const newKeys = [...heroImageKeys];
    const newUrls = [...heroImageUrls];
    [newKeys[idx], newKeys[newIdx]] = [newKeys[newIdx], newKeys[idx]];
    [newUrls[idx], newUrls[newIdx]] = [newUrls[newIdx], newUrls[idx]];
    setHeroImageKeys(newKeys);
    setHeroImageUrls(newUrls);
    try { await persistHeroOrder(newKeys); } catch (err) {
      setError(err instanceof Error ? err.message : 'Reorder failed.');
      load();
    }
  };

  const removeHeroImage = async (idx: number) => {
    const key = heroImageKeys[idx];
    if (!key) return;
    if (!confirm('Remove this hero image?')) return;
    setError('');
    setSuccess('');
    try {
      await deleteFromR2(key);
      const newKeys = heroImageKeys.filter((_, i) => i !== idx);
      const { data, error: err } = await supabase.from('site_settings').update({ hero_images: newKeys, updated_at: new Date().toISOString() }).eq('id', 1).select();
      if (err) throw err;
      if (!data || data.length === 0) throw new Error('No rows updated — save failed.');
      clearSettingsCache();
      setHeroImageKeys(newKeys);
      setHeroImageUrls(heroImageUrls.filter((_, i) => i !== idx));
      setSuccess('Hero image removed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Removal failed.');
    }
  };

  const useDefaultHeroImages = async () => {
    if (!confirm('Reset to default hero images? Any uploaded images will be removed from R2.')) return;
    setError('');
    setSuccess('');
    try {
      for (const key of heroImageKeys) await deleteFromR2(key).catch(() => {});
      const { data, error: err } = await supabase.from('site_settings').update({ hero_images: [], updated_at: new Date().toISOString() }).eq('id', 1).select();
      if (err) throw err;
      if (!data || data.length === 0) throw new Error('No rows updated — save failed.');
      clearSettingsCache();
      setHeroImageKeys([]);
      setHeroImageUrls(DEFAULT_HERO_IMAGES);
      setSuccess('Reset to default hero images.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reset failed.');
    }
  };

  if (loading) {
    return <div className="flex justify-center py-20"><div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" /></div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-100 flex items-center gap-2"><Globe size={24} className="text-amber-400" /> Website CMS</h1>
          <p className="text-slate-400 text-sm mt-1">Edit public website content — changes go live instantly</p>
        </div>
      </div>

      {error && <div className="flex items-center gap-2 p-3 rounded-xl bg-red-500/10 text-red-400 text-sm"><AlertCircle size={16} />{error}</div>}
      {success && <div className="flex items-center gap-2 p-3 rounded-xl bg-emerald-500/10 text-emerald-300 text-sm font-medium"><CheckCircle2 size={16} />{success}</div>}

      {/* Company Contact Info */}
      <div className="glass bg-white/[0.055] rounded-2xl shadow-sm border border-white/10 p-6">
        <div className="flex items-center gap-2 mb-5">
          <div className="w-9 h-9 rounded-xl bg-blue-500/20 flex items-center justify-center"><Phone size={18} className="text-blue-300" /></div>
          <div><h2 className="text-lg font-bold text-slate-100">Company Contact Info</h2><p className="text-xs text-slate-400">Displayed on the public website header, footer, and contact section</p></div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Company Name"><Input value={settings.company_name} onChange={(e) => setSettings({ ...settings, company_name: e.target.value })} /></Field>
          <Field label="Tagline"><Input value={settings.tagline} onChange={(e) => setSettings({ ...settings, tagline: e.target.value })} /></Field>
          <Field label="Phone Number"><div className="relative"><Phone size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><Input className="pl-9" value={settings.phone} onChange={(e) => setSettings({ ...settings, phone: e.target.value })} placeholder="+971 50 123 4567" /></div></Field>
          <Field label="WhatsApp Number"><div className="relative"><MessageCircle size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><Input className="pl-9" value={settings.whatsapp} onChange={(e) => setSettings({ ...settings, whatsapp: e.target.value })} placeholder="971501234567" /></div></Field>
          <Field label="Email Address"><div className="relative"><Mail size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><Input className="pl-9" value={settings.email} onChange={(e) => setSettings({ ...settings, email: e.target.value })} placeholder="info@aurastonecontracting.com" /></div></Field>
          <Field label="Office Address"><div className="relative"><MapPin size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><Input className="pl-9" value={settings.address} onChange={(e) => setSettings({ ...settings, address: e.target.value })} /></div></Field>
          <Field label="Google Maps Location Query"><Input value={settings.map_query} onChange={(e) => setSettings({ ...settings, map_query: e.target.value })} placeholder="Business Bay Dubai UAE" /></Field>
        </div>
      </div>

      {/* Hero Banner Management */}
      <div className="glass bg-white/[0.055] rounded-2xl shadow-sm border border-white/10 p-6">
        <div className="flex items-center gap-2 mb-5">
          <div className="w-9 h-9 rounded-xl bg-amber-500/20 flex items-center justify-center"><ImageIcon size={18} className="text-amber-300" /></div>
          <div className="flex-1"><h2 className="text-lg font-bold text-slate-100">Hero Banner Management</h2><p className="text-xs text-slate-400">Upload background images and edit the main hero text on the landing page</p></div>
          {heroImageKeys.length > 0 && <button onClick={useDefaultHeroImages} className="text-xs font-medium text-slate-400 hover:text-red-400 transition-colors">Reset to defaults</button>}
        </div>

        {/* Hero text */}
        <div className="grid grid-cols-1 gap-4 mb-6">
          <Field label="Hero Headline"><Textarea rows={2} value={settings.hero_headline} onChange={(e) => setSettings({ ...settings, hero_headline: e.target.value })} placeholder="Pioneering Excellence in Stone Cladding & Architectural Finishes" /></Field>
          <Field label="Hero Sub-headline"><Textarea rows={2} value={settings.hero_subheadline} onChange={(e) => setSettings({ ...settings, hero_subheadline: e.target.value })} placeholder="From exterior facades to interior feature walls..." /></Field>
        </div>

        {/* Hero image gallery */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-slate-200">Hero Background Images</span>
              <span className="text-xs text-slate-400">{heroImageKeys.length} / {MAX_HERO_IMAGES} uploaded</span>
            </div>
            <label className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl text-white text-sm font-medium transition-colors ${heroImageKeys.length >= MAX_HERO_IMAGES ? 'bg-white/15 cursor-not-allowed' : 'bg-amber-500 hover:bg-amber-600 cursor-pointer'}`}>
              {uploadingHero ? <><Loader2 size={14} className="animate-spin" /> Uploading...</> : <><Upload size={14} /> Upload Image</>}
              <input type="file" className="hidden" accept="image/*" disabled={heroImageKeys.length >= MAX_HERO_IMAGES} onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadHeroImage(f); e.target.value = ''; }} />
            </label>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {heroImageUrls.map((url, i) => (
              <div key={i} className="relative group rounded-xl overflow-hidden border border-white/10">
                <img src={url} alt={`Hero ${i + 1}`} className="w-full h-24 object-cover" />
                <span className="absolute top-1.5 left-1.5 w-5 h-5 rounded-full bg-black/60 text-white text-[10px] font-bold flex items-center justify-center">{i + 1}</span>
                <div className="absolute inset-0 bg-slate-900/0 group-hover:bg-slate-900/40 transition-colors flex items-center justify-center gap-1.5 opacity-0 group-hover:opacity-100">
                  <button onClick={() => openPreview([{ url, type: 'image', name: `Hero ${i + 1}` }], 0)} className="p-1.5 rounded-lg bg-black/60 backdrop-blur-sm text-white hover:bg-black/80" title="Preview"><Eye size={14} /></button>
                  {heroImageKeys[i] && (
                    <button onClick={() => removeHeroImage(i)} className="p-1.5 rounded-lg bg-red-500 text-white hover:bg-red-600" title="Remove"><Trash2 size={14} /></button>
                  )}
                </div>
                {heroImageKeys[i] && (
                  <div className="absolute bottom-1.5 left-1.5 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button onClick={() => moveHeroImage(i, -1)} disabled={i === 0} className="p-1 rounded-md bg-black/60 text-white hover:bg-black/80 disabled:opacity-30 disabled:cursor-not-allowed" title="Move left"><ChevronLeft size={12} /></button>
                    <button onClick={() => moveHeroImage(i, 1)} disabled={i === heroImageKeys.length - 1} className="p-1 rounded-md bg-black/60 text-white hover:bg-black/80 disabled:opacity-30 disabled:cursor-not-allowed" title="Move right"><ChevronRight size={12} /></button>
                  </div>
                )}
                {!heroImageKeys[i] && <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-full bg-amber-500/80 text-white text-[9px] font-medium">Default</span>}
              </div>
            ))}
          </div>
          <p className="text-xs text-slate-400 mt-3">Upload up to {MAX_HERO_IMAGES} high-resolution images for the hero slider. Use the arrows on hover to reorder. If no custom images are uploaded, default stock photos are shown.</p>
        </div>
      </div>

      {/* Save button */}
      <div className="flex justify-end">
        <Button onClick={saveContact} loading={saving} icon={<Save size={16} />}>Save All Changes</Button>
      </div>

      <MediaPreview items={previewItems} index={previewIndex} setIndex={setPreviewIndex} open={previewOpen} onClose={closePreview} />
    </div>
  );
}
