import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

/**
 * Reads a supplier bill / invoice / fuel receipt image (sent inline as base64,
 * because attachments live in external R2 storage the function cannot reach)
 * and extracts the printed fields with Gemini Vision.
 *
 * Needs the GEMINI_API_KEY secret. When it is not set the function answers
 * `{ configured: false }` and the app falls back to manual entry silently.
 * A Gemini rate limit (429) is reported as `{ reason: "rate_limited" }` so the
 * app can show a non-blocking warning while the user fills the form manually.
 */

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey',
};

const GEMINI_MODEL = Deno.env.get('GEMINI_MODEL') || 'gemini-2.5-flash';
const MAX_INLINE_BYTES = 15 * 1024 * 1024;

const PROMPT = [
  'You read photographs and PDFs of supplier bills, tax invoices and receipts from the UAE.',
  'They may be printed OR handwritten, in English, Arabic, or both mixed. Read handwritten amounts and dates carefully; Arabic labels like \u0627\u0644\u0625\u062c\u0645\u0627\u0644\u064a (total), \u0627\u0644\u062a\u0627\u0631\u064a\u062e (date), \u0631\u0642\u0645 \u0627\u0644\u0636\u0631\u064a\u0628\u0629 (TRN) mean the same as their English ones.',
  'Extract every field you can read. "total" is the grand total including VAT. "trn" is the Tax Registration Number. "invoice_no" is the invoice/bill/receipt number. For fuel/petrol receipts also extract liters, price per liter and the station location or branch.',
  'Answer with JSON only, no prose:',
  '{"vendor":string|null,"invoice_no":string|null,"trn":string|null,"date":"YYYY-MM-DD"|null,"total":string|null,"vat_amount":string|null,"currency":string|null,"liters":string|null,"price_per_liter":string|null,"location":string|null}',
  'Use null for anything not clearly readable, but ALWAYS include the fields you did read — a partial answer is better than none.',
].join(' ');

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

function parseModelJson(text: string): Record<string, unknown> | null {
  const cleaned = text.replace(/```json/gi, '').replace(/```/g, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1) return null;
  const slice = end !== -1 ? cleaned.slice(start, end + 1) : cleaned.slice(start);
  try {
    const parsed = JSON.parse(slice);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return salvageJsonPairs(slice);
  }
}

/** Handwritten-invoice answers sometimes come back with a broken structure;
 *  salvage every readable "key": value pair so partial fields still survive. */
function salvageJsonPairs(text: string): Record<string, unknown> | null {
  const pairs = text.matchAll(/"([a-z_]+)"\s*:\s*("(?:[^"\\]|\\.)*"|-?[\d.]+|null)/g);
  const out: Record<string, unknown> = {};
  for (const [, key, rawValue] of pairs) {
    if (rawValue === 'null') continue;
    out[key] = rawValue.startsWith('"') ? JSON.parse(rawValue) : rawValue;
  }
  return Object.keys(out).length ? out : null;
}

async function askGemini(base64: string, mimeType: string, apiKey: string): Promise<
  { ok: true; data: Record<string, unknown> | null } | { ok: false; rateLimited?: boolean }
> {
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          parts: [
            { text: PROMPT },
            { inline_data: { mime_type: mimeType, data: base64 } },
          ],
        }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0 },
      }),
    },
  );

  if (!response.ok) {
    const body = await response.text();
    console.error(`[scan-bill] Gemini HTTP ${response.status}: ${body.slice(0, 500)}`);
    return { ok: false, rateLimited: response.status === 429 };
  }
  const payload = await response.json();
  const text = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (typeof text !== 'string') {
    console.error('[scan-bill] Gemini returned no text:', JSON.stringify(payload).slice(0, 500));
    return { ok: true, data: null };
  }
  const data = parseModelJson(text);
  if (!data) console.error('[scan-bill] Could not parse model answer:', text.slice(0, 500));
  return { ok: true, data };
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const geminiKey = Deno.env.get('GEMINI_API_KEY');
    if (!geminiKey) return json({ configured: false, bill: null });

    const body = await req.json().catch(() => null);
    const base64 = typeof body?.file_base64 === 'string' ? body.file_base64 : '';
    const rawMime = typeof body?.mime_type === 'string' ? body.mime_type : 'image/jpeg';
    const mimeType = /^(image\/(jpeg|png|webp|heic|heif)|application\/pdf)$/.test(rawMime) ? rawMime : 'image/jpeg';

    if (!base64) return json({ error: 'A bill file is required.' }, 400);
    if (base64.length > (MAX_INLINE_BYTES / 3) * 4) {
      return json({ configured: true, bill: null, reason: 'file-too-large' });
    }

    const result = await askGemini(base64, mimeType, geminiKey);
    if (!result.ok) {
      if (result.rateLimited) return json({ configured: true, bill: null, reason: 'rate_limited' });
      return json({ configured: true, bill: null, reason: 'scan-failed' });
    }

    return json({ configured: true, bill: result.data, reason: result.data ? undefined : 'not-detected' });
  } catch (error) {
    console.error('[scan-bill] failed:', error instanceof Error ? error.stack ?? error.message : error);
    return json({ configured: true, bill: null, reason: 'scan-failed' });
  }
});
