import { supabase, type Project } from '@/lib/supabase';
import { getR2DownloadUrl, resolveStoredUrl } from '@/lib/r2';
import { getLogoUrl } from '@/lib/branding';

export type ShowcaseProject = {
  id: string;
  name: string;
  location: string;
  client_name: string;
  status: 'active' | 'completed';
  description: string;
  thumbnailUrl: string | null;
  photoUrls: string[];
  category: 'Exterior' | 'Interior' | 'Commercial' | 'Villa';
};

export type SiteSettings = {
  company_name: string;
  tagline: string;
  phone: string;
  whatsapp: string;
  email: string;
  address: string;
  map_query: string;
  hero_headline: string;
  hero_subheadline: string;
  hero_images: string[];
};

export const SERVICES = [
  { icon: 'Building2', title: 'Natural Stone Installation', desc: 'Premium natural stone — marble, granite, limestone, travertine — expertly installed with precision craftsmanship for lasting beauty and durability.' },
  { icon: 'Layers', title: 'Exterior Cladding', desc: 'Weather-resistant stone cladding systems that protect and elevate building facades, engineered for the demanding UAE climate.' },
  { icon: 'PanelTop', title: 'Interior Wall Panels', desc: 'Sophisticated interior stone feature walls and panels that transform living and commercial spaces with texture and warmth.' },
  { icon: 'Building', title: 'Facades & Elevation Work', desc: 'Architectural facade design and elevation solutions combining aesthetics, structural integrity, and modern engineering.' },
];

export const WHY_CHOOSE_US = [
  { icon: 'Gem', title: 'Craftsmanship Quality', desc: 'Decades of combined experience in stone selection, cutting, and installation — every detail scrutinized for perfection.' },
  { icon: 'Clock', title: 'Timely Execution', desc: 'Disciplined project management ensures on-time delivery without compromising on quality or safety standards.' },
  { icon: 'Ruler', title: 'Custom Stone Tailoring', desc: 'Bespoke stone solutions tailored to your architectural vision — from material selection to final finishing.' },
];

export const DEFAULT_SETTINGS: SiteSettings = {
  company_name: 'Aura Stone Contracting',
  tagline: 'Pioneering Excellence in Stone Cladding & Architectural Finishes',
  phone: '+971 50 123 4567',
  whatsapp: '971501234567',
  email: 'info@aurastonecontracting.com',
  address: 'Business Bay, Dubai, United Arab Emirates',
  map_query: 'Business Bay Dubai UAE',
  hero_headline: 'Pioneering Excellence in Stone Cladding & Architectural Finishes',
  hero_subheadline: 'From exterior facades to interior feature walls, we deliver precision-crafted stone solutions that define luxury architecture across the Emirates.',
  hero_images: [],
};

export const DEFAULT_HERO_IMAGES = [
  'https://images.pexels.com/photos/36688004/pexels-photo-36688004.jpeg?auto=compress&cs=tinysrgb&w=1920',
  'https://images.pexels.com/photos/19342578/pexels-photo-19342578.jpeg?auto=compress&cs=tinysrgb&w=1920',
  'https://images.pexels.com/photos/27640434/pexels-photo-27640434.jpeg?auto=compress&cs=tinysrgb&w=1920',
];

let settingsCache: SiteSettings | null = null;

export function clearSettingsCache() {
  settingsCache = null;
}

export async function loadSiteSettings(force = false): Promise<SiteSettings> {
  if (settingsCache && !force) return settingsCache;
  const { data, error } = await supabase.from('site_settings').select('*').eq('id', 1).maybeSingle();
  if (error || !data) {
    if (!settingsCache) settingsCache = DEFAULT_SETTINGS;
    return settingsCache;
  }
  const heroImageKeys: string[] = Array.isArray(data.hero_images) ? data.hero_images : [];
  settingsCache = {
    company_name: data.company_name || DEFAULT_SETTINGS.company_name,
    tagline: data.tagline || DEFAULT_SETTINGS.tagline,
    phone: data.phone || DEFAULT_SETTINGS.phone,
    whatsapp: data.whatsapp || DEFAULT_SETTINGS.whatsapp,
    email: data.email || DEFAULT_SETTINGS.email,
    address: data.address || DEFAULT_SETTINGS.address,
    map_query: data.map_query || DEFAULT_SETTINGS.map_query,
    hero_headline: data.hero_headline || DEFAULT_SETTINGS.hero_headline,
    hero_subheadline: data.hero_subheadline || DEFAULT_SETTINGS.hero_subheadline,
    hero_images: heroImageKeys,
  };
  return settingsCache;
}

export async function loadHeroImageUrls(): Promise<string[]> {
  const settings = await loadSiteSettings(true);
  if (settings.hero_images.length === 0) return DEFAULT_HERO_IMAGES;
  const urls: string[] = [];
  for (const key of settings.hero_images) {
    try { urls.push(await getR2DownloadUrl(key)); } catch { /* skip broken */ }
  }
  return urls.length > 0 ? urls : DEFAULT_HERO_IMAGES;
}

export async function loadShowcaseProjects(): Promise<ShowcaseProject[]> {
  const { data } = await supabase.from('projects').select('*').order('created_at', { ascending: false });
  const projects = (data || []) as Project[];
  const result: ShowcaseProject[] = [];

  for (const p of projects) {
    const photoUrls: string[] = [];
    for (const path of (p.photos || [])) {
      try { photoUrls.push(await resolveStoredUrl(path, 'project-photos')); } catch { /* skip broken */ }
    }
    let thumbnailUrl: string | null = null;
    if (p.thumbnail) {
      try { thumbnailUrl = await getR2DownloadUrl(p.thumbnail); } catch { /* ignore */ }
    }
    if (!thumbnailUrl && photoUrls.length > 0) thumbnailUrl = photoUrls[0];

    const nameLower = (p.name + ' ' + p.location + ' ' + p.description).toLowerCase();
    let category: ShowcaseProject['category'] = 'Exterior';
    if (nameLower.includes('villa') || nameLower.includes('residential')) category = 'Villa';
    else if (nameLower.includes('interior') || nameLower.includes('feature wall')) category = 'Interior';
    else if (nameLower.includes('commercial') || nameLower.includes('office') || nameLower.includes('mall')) category = 'Commercial';

    result.push({
      id: p.id,
      name: p.name,
      location: p.location || 'UAE',
      client_name: p.client_name,
      status: p.status,
      description: p.description || '',
      thumbnailUrl,
      photoUrls,
      category,
    });
  }

  return result;
}

export async function loadShowcaseLogo(): Promise<string> {
  return getLogoUrl();
}
