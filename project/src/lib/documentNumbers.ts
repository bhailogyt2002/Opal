import { supabase } from '@/lib/supabase';
import type { QuoteKind } from '@/lib/quoteDocument';
import type { VoucherKind } from '@/lib/voucherTypes';

export type DocumentNumberPrefix = 'INV' | 'RV' | 'PV' | 'QT' | 'AGR';

export const QUOTE_NUMBER_PREFIX: Record<QuoteKind, DocumentNumberPrefix> = {
  invoice: 'INV',
  quotation: 'QT',
  agreement: 'AGR',
};

export const VOUCHER_NUMBER_PREFIX: Record<VoucherKind, DocumentNumberPrefix> = {
  received: 'RV',
  payment: 'PV',
};

export const NUMBER_PREFIXES: DocumentNumberPrefix[] = ['INV', 'RV', 'PV', 'QT', 'AGR'];

export function numberPrefixFromLabel(value: string): DocumentNumberPrefix | null {
  const match = /^(INV|RV|PV|QT|AGR)-\d{4}-\d{4}$/.exec(value.trim().toUpperCase());
  return match ? (match[1] as DocumentNumberPrefix) : null;
}

/**
 * Reserves the next number for a prefix and year, e.g. `INV-2026-0001`.
 * `consume` false only previews the number; true uses it up. The database does
 * the increment atomically, so simultaneous callers never collide.
 */
export async function reserveDocumentNumber(
  prefix: DocumentNumberPrefix,
  date: string,
  consume = false,
): Promise<string | null> {
  const { data, error } = await supabase.rpc('next_document_number', {
    p_prefix: prefix,
    p_date: date || null,
    p_consume: consume,
  });
  if (error) return null;
  return typeof data === 'string' && data ? data : null;
}
