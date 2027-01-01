import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.4";

/**
 * Reads an uploaded employee document and returns its expiry date.
 *
 * Only the public `documents` bucket is readable here, so this function cannot
 * be used to pull files out of the private `media` bucket.
 *
 * Needs one of these secrets: GEMINI_API_KEY or OPENAI_API_KEY. When neither is
 * set the function answers `{ configured: false }` and the app falls back to
 * manual date entry.
 */

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey',
};

const ALLOWED_BUCKET = 'documents';
const MAX_INLINE_BYTES = 15 * 1024 * 1024;
const GEMINI_MODEL = Deno.env.get('GEMINI_MODEL') || 'gemini-2.5-flash';
const OPENAI_MODEL = Deno.env.get('OPENAI_MODEL') || 'gpt-4o-mini';

const PROMPT = [
  'You read official identity and employment documents (visa, Emirates ID, passport, labour card, contract).',
  'Find the document expiry date. Look for labels such as "Date of Expiry", "Expiry Date", "Expires On", "Valid Until", "Valid To", or a date printed next to "Expiry".',
  'Ignore issue dates, birth dates, and dates of entry.',
  'Answer with JSON only, no prose: {"expiry_date":"YYYY-MM-DD"} when a date is clearly present, otherwise {"expiry_date":null}.',
].join(' ');

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function mimeFromName(name: string): string {
  const ext = name.toLowerCase().split('.').pop() || '';
  const map: Record<string, string> = {
    pdf: 'application/pdf',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    heic: 'image/heic',
    heif: 'image/heif',
  };
  return map[ext] || 'application/octet-stream';
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

function normalizeDate(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const match = /(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  if (year < 1900 || year > 2200) return null;
  const check = new Date(Date.UTC(year, Number(match[2]) - 1, Number(match[3])));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== Number(match[2]) - 1 ||
    check.getUTCDate() !== Number(match[3])
  ) return null;
  return `${match[1]}-${match[2]}-${match[3]}`;
}

function parseModelJson(text: string): unknown {
  const cleaned = text.replace(/```json/gi, '').replace(/```/g, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    return null;
  }
}

async function askGemini(base64: string, mimeType: string, apiKey: string): Promise<string | null> {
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
    console.error('Gemini request failed:', response.status, await response.text());
    return null;
  }
  const payload = await response.json();
  const text = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
  return typeof text === 'string' ? text : null;
}

async function askOpenAI(base64: string, mimeType: string, apiKey: string): Promise<string | null> {
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: OPENAI_MODEL,
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [{
        role: 'user',
        content: [
          { type: 'text', text: PROMPT },
          { type: 'image_url', image_url: { url: `data:${mimeType};base64,${base64}` } },
        ],
      }],
    }),
  });

  if (!response.ok) {
    console.error('OpenAI request failed:', response.status, await response.text());
    return null;
  }
  const payload = await response.json();
  const text = payload?.choices?.[0]?.message?.content;
  return typeof text === 'string' ? text : null;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const geminiKey = Deno.env.get('GEMINI_API_KEY');
    const openaiKey = Deno.env.get('OPENAI_API_KEY');
    if (!geminiKey && !openaiKey) {
      return json({ configured: false, expiry_date: null });
    }

    const body = await req.json().catch(() => null);
    const bucket = typeof body?.bucket === 'string' ? body.bucket : ALLOWED_BUCKET;
    const path = typeof body?.path === 'string' ? body.path : '';

    if (!path) return json({ error: 'A document path is required.' }, 400);
    if (bucket !== ALLOWED_BUCKET) return json({ error: 'Unsupported bucket.' }, 400);

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );

    const { data: blob, error } = await supabase.storage.from(bucket).download(path);
    if (error || !blob) {
      return json({ configured: true, expiry_date: null, reason: 'file-unavailable' });
    }
    if (blob.size > MAX_INLINE_BYTES) {
      return json({ configured: true, expiry_date: null, reason: 'file-too-large' });
    }

    const mimeType = blob.type || mimeFromName(path);
    const base64 = toBase64(new Uint8Array(await blob.arrayBuffer()));

    const isPdf = mimeType === 'application/pdf';
    let raw: string | null = null;
    let provider = '';

    if (geminiKey) {
      raw = await askGemini(base64, mimeType, geminiKey);
      provider = 'gemini';
    } else if (!isPdf) {
      raw = await askOpenAI(base64, mimeType, openaiKey!);
      provider = 'openai';
    }

    if (!raw) return json({ configured: true, expiry_date: null, provider, reason: 'not-detected' });

    const parsed = parseModelJson(raw) as { expiry_date?: unknown } | null;
    const expiryDate = normalizeDate(parsed?.expiry_date);
    return json({ configured: true, expiry_date: expiryDate, provider });
  } catch (error) {
    console.error('expiry scan failed:', error instanceof Error ? error.message : error);
    return json({ configured: true, expiry_date: null, reason: 'scan-failed' });
  }
});
