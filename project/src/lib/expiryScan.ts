import { supabase } from '@/lib/supabase';

/**
 * Asks the AI scanner for the expiry date printed on an uploaded document.
 * Returns `configured: false` when no AI key is set, so the caller can fall
 * back to manual entry without treating it as an error.
 */
export type ExpiryScanResult = {
  configured: boolean;
  expiryDate: string | null;
};

export async function scanDocumentExpiry(
  path: string,
  bucket = 'documents',
): Promise<ExpiryScanResult> {
  if (!path) return { configured: true, expiryDate: null };

  const { data, error } = await supabase.functions.invoke('extract-expiry-date', {
    body: { bucket, path },
  });

  if (error) return { configured: true, expiryDate: null };

  const payload = data as { configured?: boolean; expiry_date?: string | null } | null;
  if (!payload || payload.configured === false) {
    return { configured: false, expiryDate: null };
  }

  const value = typeof payload.expiry_date === 'string' ? payload.expiry_date : '';
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
  return { configured: true, expiryDate: valid };
}
