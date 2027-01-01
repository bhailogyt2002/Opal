import { supabase } from '@/lib/supabase';
import { compressImage } from '@/lib/imageCompress';

export type ScannedBill = {
  vendor?: string;
  date?: string;
  total?: string;
  vatNumber?: string;
  vatAmount?: string;
  currency?: string;
  referenceNo?: string;
  liters?: string;
  pricePerLiter?: string;
  location?: string;
};

export type BillScanResult =
  | { status: 'ok'; data: ScannedBill }
  | { status: 'no_key' }
  | { status: 'rate_limited' }
  | { status: 'failed' };

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma === -1 ? '' : result.slice(comma + 1));
    };
    reader.onerror = () => reject(new Error('Could not read the file.'));
    reader.readAsDataURL(file);
  });
}

function cleanText(value: unknown, max = 120): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : undefined;
}

function cleanNumber(value: unknown): string | undefined {
  if (typeof value !== 'string' && typeof value !== 'number') return undefined;
  const num = Number(String(value).replace(/[^\d.]/g, ''));
  return Number.isFinite(num) && num > 0 && num < 10_000_000 ? String(num) : undefined;
}

function cleanDate(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const match = /(\d{4})-(\d{2})-(\d{2})/.exec(value);
  return match ? match[0] : undefined;
}

/**
 * Sends a bill photo/PDF to the scan-bill edge function (Gemini Vision) and
 * returns the extracted fields. Never throws: anything that goes wrong comes
 * back as a status so the form can fall back to manual entry.
 */
export async function scanBillImage(file: File, opts: { fuel?: boolean } = {}): Promise<BillScanResult> {
  try {
    const prepared = await compressImage(file);
    if (prepared.size > 12 * 1024 * 1024) return { status: 'failed' };
    const base64 = await fileToBase64(prepared);
    if (!base64) return { status: 'failed' };

    const { data, error } = await supabase.functions.invoke('scan-bill', {
      body: {
        file_base64: base64,
        mime_type: prepared.type || 'image/jpeg',
        kind: opts.fuel ? 'fuel' : 'bill',
      },
    });

    if (error) {
      const status = (error as { context?: { status?: number } }).context?.status;
      console.error(`[scan-bill] request failed (HTTP ${status ?? 'unknown'}):`, error.message);
      if (status === 429) return { status: 'rate_limited' };
      return { status: 'failed' };
    }

    const payload = (data ?? null) as
      | { configured?: boolean; reason?: string; bill?: Record<string, unknown> | null }
      | null;
    if (!payload || payload.configured === false) return { status: 'no_key' };
    if (payload.reason === 'rate_limited') return { status: 'rate_limited' };

    const raw = payload.bill;
    if (!raw || typeof raw !== 'object') {
      console.error('[scan-bill] no fields returned, reason:', payload.reason);
      return { status: 'failed' };
    }
    // The model may answer with either the new (trn/invoice_no) or the old
    // (vat_number/reference_no) field names — accept both spellings.
    const data_ = {
      vendor: cleanText(raw.vendor, 80),
      date: cleanDate(raw.date),
      total: cleanNumber(raw.total),
      vatNumber: cleanText(raw.trn ?? raw.vat_number, 40),
      vatAmount: cleanNumber(raw.vat_amount),
      currency: cleanText(raw.currency, 8),
      referenceNo: cleanText(raw.invoice_no ?? raw.reference_no, 40),
      liters: cleanNumber(raw.liters),
      pricePerLiter: cleanNumber(raw.price_per_liter),
      location: cleanText(raw.location, 120),
    };
    const hasAnything = data_.total || data_.vendor || data_.date || data_.liters || data_.vatNumber || data_.referenceNo;
    if (!hasAnything) {
      console.error('[scan-bill] model returned no readable fields:', JSON.stringify(raw).slice(0, 500));
      return { status: 'failed' };
    }
    return { status: 'ok', data: data_ };
  } catch (err) {
    console.error('[scan-bill] unexpected failure:', err instanceof Error ? err.stack ?? err.message : err);
    return { status: 'failed' };
  }
}
