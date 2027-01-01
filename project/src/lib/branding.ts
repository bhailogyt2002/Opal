import { supabase } from '@/lib/supabase';
import { getR2DownloadUrl, fetchAsDataUrl } from '@/lib/r2';

export type Branding = {
  logoPath: string | null;
  letterheadPath: string | null;
};

let cache: Branding | null = null;

export async function getBranding(force = false): Promise<Branding> {
  if (cache && !force) return cache;
  const { data, error } = await supabase
    .from('branding_settings')
    .select('logo_path, letterhead_path')
    .eq('id', 1)
    .maybeSingle();
  if (error || !data) {
    cache = { logoPath: null, letterheadPath: null };
    return cache;
  }
  cache = { logoPath: data.logo_path, letterheadPath: data.letterhead_path };
  return cache;
}

// Resolves the configured letterhead to a data URL suitable for jsPDF.
// Falls back to the bundled /Letterhead.jpg when no custom letterhead is set.
export async function getLetterheadDataUrl(): Promise<string> {
  const branding = await getBranding();
  if (branding.letterheadPath) {
    try {
      const url = await getR2DownloadUrl(branding.letterheadPath);
      return await fetchAsDataUrl(url);
    } catch {
      // fall through to default
    }
  }
  const res = await fetch('/Letterhead.jpg');
  const blob = await res.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

// The legacy branding letterhead, exposed as a data URL so it can serve as the
// last-resort fallback behind the centralized document headers.
export async function headerFallbackDataUrl(): Promise<string | null> {
  try {
    return await getLetterheadDataUrl();
  } catch {
    return null;
  }
}

// Resolves the configured logo to a URL for <img> display, falling back
// to the bundled /assets/Mono_White_BG.jpeg.
export async function getLogoUrl(): Promise<string> {
  const branding = await getBranding();
  if (branding.logoPath) {
    try {
      return await getR2DownloadUrl(branding.logoPath);
    } catch {
      // fall through to default
    }
  }
  return '/assets/Mono_White_BG.jpeg';
}
