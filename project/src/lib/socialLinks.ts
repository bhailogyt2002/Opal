import { supabase } from '@/lib/supabase';

export type SocialPlatform = 'tiktok' | 'instagram' | 'facebook' | 'youtube' | 'linkedin' | 'x' | 'whatsapp';

export type SocialLink = {
  platform: SocialPlatform;
  label: string;
  url: string;
  is_enabled: boolean;
  sort_order: number;
};

export async function loadSocialLinks(): Promise<SocialLink[]> {
  const { data, error } = await supabase
    .from('social_links')
    .select('platform, label, url, is_enabled, sort_order')
    .order('sort_order', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as SocialLink[];
}

export async function updateSocialLink(
  platform: SocialPlatform,
  patch: Partial<Pick<SocialLink, 'url' | 'is_enabled'>>,
): Promise<void> {
  const { data, error } = await supabase
    .from('social_links')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('platform', platform)
    .select('platform');
  if (error) throw new Error(error.message);
  if (!data || data.length === 0) throw new Error('No changes were saved. Please try again.');
}

export function isValidSocialUrl(url: string): boolean {
  if (url === '') return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function visibleSocialLinks(links: SocialLink[]): SocialLink[] {
  return links.filter((l) => l.is_enabled && isValidSocialUrl(l.url) && l.url !== '');
}
