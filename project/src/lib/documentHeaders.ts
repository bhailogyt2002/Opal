import { supabase } from '@/lib/supabase';
import { fetchAsDataUrl, getR2DownloadUrl } from '@/lib/r2';
import { getBranding, headerFallbackDataUrl } from '@/lib/branding';

/**
 * Centralized document headers.
 *
 * A header is either a full letterhead banner image or a set of editable fields
 * (logo, company name, subtitle, phone, email, address, accent) that is drawn
 * into a full A4 overlay. Every render path consumes the same payload: a data
 * URL covering a 210x297mm page, exactly like the built-in /Letterhead.jpg.
 */

export type HeaderMode = 'image' | 'fields';

export type DocumentHeader = {
  id: string;
  name: string;
  is_default: boolean;
  mode: HeaderMode;
  image_path: string | null;
  logo_path: string | null;
  company_name: string;
  subtitle: string;
  phone: string;
  email: string;
  address: string;
  accent: string;
  created_at: string;
  updated_at: string;
};

export type DocumentHeaderInput = Omit<DocumentHeader, 'created_at' | 'updated_at'>;

const COLUMNS =
  'id, name, is_default, mode, image_path, logo_path, company_name, subtitle, phone, email, address, accent, created_at, updated_at';

const BUNDLED_LETTERHEAD = '/Letterhead.jpg';

/** Pixel size of an A4 page at 96dpi — the raster size of a generated banner. */
const A4_PX = { width: 794, height: 1123 };

export const HEADER_ACCENTS = [
  { value: '#b45309', label: 'Amber' },
  { value: '#0f172a', label: 'Slate' },
  { value: '#1d4ed8', label: 'Blue' },
  { value: '#047857', label: 'Green' },
  { value: '#b91c1c', label: 'Red' },
  { value: '#7c2d12', label: 'Rust' },
] as const;

let cache: DocumentHeader[] | null = null;

export async function listDocumentHeaders(force = false): Promise<DocumentHeader[]> {
  if (cache && !force) return cache;
  const { data, error } = await supabase
    .from('document_headers')
    .select(COLUMNS)
    .order('is_default', { ascending: false })
    .order('created_at', { ascending: true });
  if (error) throw new Error(error.message);
  cache = (data ?? []) as DocumentHeader[];
  return cache;
}

export function invalidateDocumentHeaders(): void {
  cache = null;
}

export function defaultHeaderFrom(headers: DocumentHeader[]): DocumentHeader | null {
  return headers.find((header) => header.is_default) ?? headers[0] ?? null;
}

/** The header every document uses unless it carries its own selection. */
export async function getDefaultHeader(): Promise<DocumentHeader | null> {
  return defaultHeaderFrom(await listDocumentHeaders());
}

export async function resolveHeader(id: string | null | undefined): Promise<DocumentHeader | null> {
  if (!id) return getDefaultHeader();
  const headers = await listDocumentHeaders();
  return headers.find((header) => header.id === id) ?? defaultHeaderFrom(headers);
}

export async function createDocumentHeader(input: DocumentHeaderInput): Promise<DocumentHeader> {
  const { data, error } = await supabase
    .from('document_headers')
    .insert({ ...input, is_default: false })
    .select(COLUMNS)
    .single();
  if (error || !data) throw new Error(error?.message ?? 'Could not create the header.');
  invalidateDocumentHeaders();
  return data as DocumentHeader;
}

export async function updateDocumentHeader(id: string, patch: Partial<DocumentHeaderInput>): Promise<DocumentHeader> {
  const { data, error } = await supabase
    .from('document_headers')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select(COLUMNS)
    .single();
  if (error || !data) throw new Error(error?.message ?? 'Could not save the header.');
  invalidateDocumentHeaders();
  return data as DocumentHeader;
}

/**
 * Promotes one header to the global default. The previous default is cleared
 * first so the partial unique index on `is_default` is never violated.
 */
export async function setDefaultDocumentHeader(id: string): Promise<void> {
  const { error: clearError } = await supabase
    .from('document_headers')
    .update({ is_default: false, updated_at: new Date().toISOString() })
    .eq('is_default', true)
    .neq('id', id);
  if (clearError) throw new Error(clearError.message);

  const { error } = await supabase
    .from('document_headers')
    .update({ is_default: true, updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw new Error(error.message);
  invalidateDocumentHeaders();
}

export async function deleteDocumentHeader(id: string): Promise<void> {
  const headers = await listDocumentHeaders(true);
  const target = headers.find((header) => header.id === id);
  if (!target) return;
  if (target.is_default) throw new Error('The default header cannot be deleted. Make another header the default first.');
  if (headers.length <= 1) throw new Error('At least one header must exist.');

  const { error } = await supabase.from('document_headers').delete().eq('id', id);
  if (error) throw new Error(error.message);
  invalidateDocumentHeaders();
}

const HTML_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
}

function safeAccent(value: string): string {
  return /^#[0-9a-f]{6}$/i.test(value.trim()) ? value.trim() : '#b45309';
}

/**
 * Builds the A4 overlay for a `fields` header. Everything is inlined (no web
 * fonts, no remote images) so it can be rasterized inside an SVG
 * <foreignObject> without tainting the canvas.
 */
export function renderHeaderBannerHtml(header: DocumentHeader, logoDataUrl: string | null): string {
  const accent = safeAccent(header.accent);
  const contact = [header.phone, header.email].map((line) => line.trim()).filter(Boolean);
  const logo = logoDataUrl
    ? `<img src="${logoDataUrl}" alt="" style="width:74px;height:74px;object-fit:contain;">`
    : `<div style="width:74px;height:74px;border-radius:14px;background:${accent};color:#ffffff;font-size:30px;font-weight:700;display:flex;align-items:center;justify-content:center;">${escapeHtml(
        header.company_name.trim().charAt(0).toUpperCase() || 'A',
      )}</div>`;

  return `<div xmlns="http://www.w3.org/1999/xhtml" style="width:${A4_PX.width}px;height:${A4_PX.height}px;background:#ffffff;font-family:Helvetica,Arial,sans-serif;color:#0f172a;position:relative;overflow:hidden;">
  <div style="position:absolute;top:0;left:0;right:0;height:8px;background:${accent};"></div>
  <div style="position:absolute;top:8px;left:0;right:0;height:132px;padding:22px 56px 0;display:flex;align-items:center;gap:20px;">
    <div style="flex-shrink:0;">${logo}</div>
    <div style="flex:1;min-width:0;">
      <div style="font-size:22px;font-weight:700;letter-spacing:0.02em;color:#0f172a;line-height:1.2;">${escapeHtml(header.company_name)}</div>
      <div style="margin-top:4px;font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:${accent};font-weight:600;">${escapeHtml(header.subtitle)}</div>
    </div>
    <div style="flex-shrink:0;text-align:right;font-size:10.5px;line-height:1.7;color:#475569;">
      ${contact.map((line) => `<div>${escapeHtml(line)}</div>`).join('')}
    </div>
  </div>
  <div style="position:absolute;top:148px;left:56px;right:56px;height:2px;background:linear-gradient(to right,${accent},rgba(15,23,42,0.08));"></div>
  <div style="position:absolute;bottom:40px;left:56px;right:56px;border-top:1px solid #e2e8f0;padding-top:8px;font-size:9.5px;color:#64748b;display:flex;justify-content:space-between;gap:16px;">
    <span>${escapeHtml(header.address)}</span>
    <span style="color:${accent};font-weight:600;">${escapeHtml(header.company_name)}</span>
  </div>
</div>`;
}

/**
 * Draws HTML into a canvas through an SVG <foreignObject> and returns a PNG
 * data URL. Avoids pulling in html2canvas for what is a static, self-contained
 * layout with no external resources.
 */
function rasterizeHtml(html: string, width: number, height: number): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">` +
      `<foreignObject x="0" y="0" width="${width}" height="${height}">${html}</foreignObject></svg>`;
    const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      if (!context) {
        reject(new Error('Could not prepare the header image.'));
        return;
      }
      context.drawImage(image, 0, 0, width, height);
      try {
        resolve(canvas.toDataURL('image/png'));
      } catch {
        reject(new Error('Could not prepare the header image.'));
      }
    };
    image.onerror = () => reject(new Error('Could not render the header.'));
    image.src = url;
  });
}

async function storedImageDataUrl(path: string | null): Promise<string | null> {
  if (!path) return null;
  try {
    return await fetchAsDataUrl(await getR2DownloadUrl(path));
  } catch {
    return null;
  }
}

/** Resolves a stored header to its A4 data URL, or null when it cannot be drawn. */
export async function headerDataUrl(header: DocumentHeader | null): Promise<string | null> {
  if (!header) return null;
  if (header.mode === 'image') return storedImageDataUrl(header.image_path);
  const branding = await getBranding().catch(() => null);
  const logoPath = header.logo_path ?? branding?.logoPath ?? null;
  // The banner is rasterized inside an SVG <foreignObject>, which cannot load
  // external resources — the logo must be inlined as a data URL or omitted.
  const logoDataUrl = logoPath
    ? await storedImageDataUrl(logoPath)
    : await fetchAsDataUrl('/assets/Mono_White_BG.jpeg').catch(() => null);
  try {
    return await rasterizeHtml(renderHeaderBannerHtml(header, logoDataUrl), A4_PX.width, A4_PX.height);
  } catch {
    return null;
  }
}

/**
 * The single entry point every render path uses. Always resolves to an A4 data
 * URL: the selected header, then the global default, then the legacy branding
 * letterhead, so a document is never left without a header.
 */
export async function resolveHeaderBackground(headerId?: string | null): Promise<string | null> {
  const header = await resolveHeader(headerId).catch(() => null);
  const rendered = await headerDataUrl(header);
  if (rendered) return rendered;
  return headerFallbackDataUrl();
}

/** Preview/thumbnail URL for the manager list. */
export async function headerPreviewUrl(header: DocumentHeader): Promise<string> {
  if (header.mode === 'image' && header.image_path) {
    try {
      return await getR2DownloadUrl(header.image_path);
    } catch {
      return BUNDLED_LETTERHEAD;
    }
  }
  const logoPath = header.logo_path ?? null;
  return logoPath ? await getR2DownloadUrl(logoPath).catch(() => '/assets/Mono_White_BG.jpeg') : '/assets/Mono_White_BG.jpeg';
}

export const HEADER_IMAGE_MAX_BYTES = 6 * 1024 * 1024;
