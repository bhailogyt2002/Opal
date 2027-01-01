import { supabase, supabaseUrl, supabaseAnonKey } from '@/lib/supabase';

/**
 * File storage helpers.
 *
 * New uploads go to the private `media` bucket in Supabase Storage and are read
 * back through short-lived signed URLs. Files stored by earlier versions of the
 * app live in the legacy public buckets (`documents`, `project-photos`,
 * `project-videos`), so every read/remove helper transparently falls back to the
 * legacy bucket the caller names.
 */

export type R2Folder =
  | 'expenses'
  | 'projects'
  | 'payments'
  | 'inventory'
  | 'branding'
  | 'hero'
  | 'employees'
  | 'avatars'
  | 'bills'
  | 'transport'
  | 'voice'
  | 'documents';

const MEDIA_BUCKET = 'media';
const SIGNED_URL_TTL_SECONDS = 60 * 60;
const SIGNED_URL_CACHE_MS = 50 * 60 * 1000;

/** Files above this size upload in resumable chunks so large videos survive flaky networks. */
const RESUMABLE_THRESHOLD_BYTES = 6 * 1024 * 1024;
const RESUMABLE_CHUNK_BYTES = 6 * 1024 * 1024;
const RESUMABLE_MAX_RETRIES = 4;
const SIZE_LIMIT_MESSAGE =
  'File is larger than the Supabase storage limit. Raise it in Supabase Dashboard > Storage > Settings.';

const signedUrlCache = new Map<string, { url: string; expires: number }>();

const isAbsoluteUrl = (value: string) => /^(https?:|data:|blob:)/i.test(value);

function safeFileName(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
  return (cleaned || 'file').slice(-80);
}

function buildKey(folder: R2Folder, ownerId: string, file: File): string {
  const owner = ownerId.replace(/[^a-zA-Z0-9_-]+/g, '-') || 'general';
  const stamp = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 8);
  return `${folder}/${owner}/${stamp}-${rand}-${safeFileName(file.name)}`;
}

function encodeKey(key: string): string {
  return key.split('/').map(encodeURIComponent).join('/');
}

function readErrorMessage(body: string, fallback: string): string {
  try {
    const parsed = JSON.parse(body);
    return parsed.message || parsed.error || fallback;
  } catch {
    return body || fallback;
  }
}

function isSizeLimitError(message: string): boolean {
  return /413|maximum allowed size|exceeded the maximum|payload too large/i.test(message);
}

function toBase64(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/** Single-request upload (used for small files and as a resumable fallback). */
function uploadSingle(
  key: string,
  file: File,
  onProgress?: (fraction: number) => void,
): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${supabaseUrl}/storage/v1/object/${MEDIA_BUCKET}/${encodeKey(key)}`);
    xhr.setRequestHeader('apikey', supabaseAnonKey);
    xhr.setRequestHeader('Authorization', `Bearer ${supabaseAnonKey}`);
    xhr.setRequestHeader('x-upsert', 'false');

    if (onProgress) {
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) onProgress(event.loaded / event.total);
      };
    }

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(1);
        resolve(key);
      } else {
        const message = readErrorMessage(xhr.responseText, `Upload failed (${xhr.status}).`);
        reject(new Error(isSizeLimitError(message) ? SIZE_LIMIT_MESSAGE : message));
      }
    };
    xhr.onerror = () => reject(new Error('Network error during upload. Please try again.'));
    xhr.onabort = () => reject(new Error('Upload was cancelled.'));

    const body = new FormData();
    body.append('cacheControl', '3600');
    body.append('', file);
    xhr.send(body);
  });
}

/** Creates a TUS upload slot and returns its URL. */
async function createResumableUpload(key: string, file: File): Promise<string> {
  const metadata = [
    `bucketName ${toBase64(MEDIA_BUCKET)}`,
    `objectName ${toBase64(key)}`,
    `contentType ${toBase64(file.type || 'application/octet-stream')}`,
    `cacheControl ${toBase64('3600')}`,
  ].join(',');

  const response = await fetch(`${supabaseUrl}/storage/v1/upload/resumable`, {
    method: 'POST',
    headers: {
      'Tus-Resumable': '1.0.0',
      'Upload-Length': String(file.size),
      'Upload-Metadata': metadata,
      'x-upsert': 'false',
      apikey: supabaseAnonKey,
      Authorization: `Bearer ${supabaseAnonKey}`,
    },
  });

  if (!response.ok) {
    const message = readErrorMessage(await response.text(), `Upload failed (${response.status}).`);
    throw new Error(isSizeLimitError(message) ? SIZE_LIMIT_MESSAGE : message);
  }

  const location = response.headers.get('Location') || '';
  if (!location) throw new Error('Upload failed: the server did not return an upload location.');
  if (/^https?:/i.test(location)) return location;
  const relative = location.replace(/^\/+/, '').replace(/^storage\/v1\/upload\/resumable\//, '');
  return `${supabaseUrl}/storage/v1/upload/resumable/${relative}`;
}

/** Asks the server how many bytes it already holds, so a retry resumes in the right place. */
async function fetchUploadOffset(uploadUrl: string): Promise<number> {
  const response = await fetch(uploadUrl, {
    method: 'HEAD',
    headers: {
      'Tus-Resumable': '1.0.0',
      apikey: supabaseAnonKey,
      Authorization: `Bearer ${supabaseAnonKey}`,
    },
  });
  const offset = Number(response.headers.get('Upload-Offset'));
  return Number.isFinite(offset) && offset >= 0 ? offset : 0;
}

/** Sends one chunk with XHR so upload progress keeps working. */
function patchChunk(
  uploadUrl: string,
  chunk: Blob,
  offset: number,
  fileSize: number,
  onProgress?: (fraction: number) => void,
): Promise<number> {
  return new Promise<number>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PATCH', uploadUrl);
    xhr.setRequestHeader('Tus-Resumable', '1.0.0');
    xhr.setRequestHeader('Upload-Offset', String(offset));
    xhr.setRequestHeader('Content-Type', 'application/offset+octet-stream');
    xhr.setRequestHeader('apikey', supabaseAnonKey);
    xhr.setRequestHeader('Authorization', `Bearer ${supabaseAnonKey}`);

    if (onProgress) {
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) {
          onProgress(Math.min(1, (offset + event.loaded) / fileSize));
        }
      };
    }

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        const next = Number(xhr.getResponseHeader('Upload-Offset'));
        resolve(Number.isFinite(next) && next > 0 ? next : offset + chunk.size);
      } else {
        const message = readErrorMessage(xhr.responseText, `Upload failed (${xhr.status}).`);
        reject(new Error(isSizeLimitError(message) ? SIZE_LIMIT_MESSAGE : message));
      }
    };
    xhr.onerror = () => reject(new Error('Network error during upload. Please try again.'));
    xhr.onabort = () => reject(new Error('Upload was cancelled.'));

    xhr.send(chunk);
  });
}

/** Chunked upload for large files (e.g. iPhone 4K video), resuming after network errors. */
async function uploadResumable(
  key: string,
  file: File,
  onProgress?: (fraction: number) => void,
): Promise<string> {
  const uploadUrl = await createResumableUpload(key, file);
  let offset = 0;

  while (offset < file.size) {
    let attempt = 0;
    for (;;) {
      const chunk = file.slice(offset, Math.min(offset + RESUMABLE_CHUNK_BYTES, file.size));
      try {
        offset = await patchChunk(uploadUrl, chunk, offset, file.size, onProgress);
        break;
      } catch (err) {
        const message = err instanceof Error ? err.message : '';
        if (attempt >= RESUMABLE_MAX_RETRIES || !/network error/i.test(message)) throw err;
        attempt += 1;
        offset = await fetchUploadOffset(uploadUrl).catch(() => offset);
      }
    }
  }

  onProgress?.(1);
  return key;
}

/**
 * Uploads a file to the media bucket and resolves with its storage key.
 * Files larger than 6 MB upload in resumable chunks; smaller files use one request.
 * `onProgress` receives a fraction between 0 and 1 (useful for videos).
 */
export async function uploadToR2(
  folder: R2Folder,
  ownerId: string,
  file: File,
  onProgress?: (fraction: number) => void,
): Promise<string> {
  const key = buildKey(folder, ownerId, file);

  if (file.size > RESUMABLE_THRESHOLD_BYTES) {
    try {
      return await uploadResumable(key, file, onProgress);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Upload failed.';
      if (isSizeLimitError(message)) throw new Error(SIZE_LIMIT_MESSAGE);
      console.warn('Resumable upload failed, retrying as a single request:', message);
    }
  }

  return uploadSingle(key, file, onProgress);
}

/**
 * Resolves a stored value to a URL that can be used in <img>, <a> or fetch().
 * Order: absolute URL as-is -> signed URL from the media bucket -> public URL of
 * the legacy bucket the caller names.
 */
export async function resolveStoredUrl(path: string, legacyBucket: string): Promise<string> {
  if (!path) throw new Error('No file path provided.');
  if (isAbsoluteUrl(path)) return path;

  const cached = signedUrlCache.get(path);
  if (cached && cached.expires > Date.now()) return cached.url;

  const { data, error } = await supabase.storage
    .from(MEDIA_BUCKET)
    .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);

  if (!error && data?.signedUrl) {
    signedUrlCache.set(path, { url: data.signedUrl, expires: Date.now() + SIGNED_URL_CACHE_MS });
    return data.signedUrl;
  }

  return supabase.storage.from(legacyBucket).getPublicUrl(path).data.publicUrl;
}

/**
 * Resolves many stored values at once with a single signed-URL request, reusing
 * the shared cache. Anything the batch cannot sign falls back to the public URL
 * of the legacy bucket the caller names.
 */
export async function resolveStoredUrls(
  paths: string[],
  legacyBucket: string,
): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  const pending: string[] = [];

  for (const path of Array.from(new Set(paths.filter(Boolean)))) {
    if (isAbsoluteUrl(path)) {
      result[path] = path;
      continue;
    }
    const cached = signedUrlCache.get(path);
    if (cached && cached.expires > Date.now()) {
      result[path] = cached.url;
      continue;
    }
    pending.push(path);
  }

  if (pending.length === 0) return result;

  const signed = new Map<string, string>();
  try {
    const { data, error } = await supabase.storage
      .from(MEDIA_BUCKET)
      .createSignedUrls(pending, SIGNED_URL_TTL_SECONDS);
    if (!error && data) {
      for (const row of data) {
        if (row.signedUrl && row.path) {
          signed.set(row.path, row.signedUrl);
          signedUrlCache.set(row.path, { url: row.signedUrl, expires: Date.now() + SIGNED_URL_CACHE_MS });
        }
      }
    }
  } catch {
    /* fall through to legacy public URLs */
  }

  for (const path of pending) {
    result[path] =
      signed.get(path) || supabase.storage.from(legacyBucket).getPublicUrl(path).data.publicUrl;
  }
  return result;
}

/** URL for any attachment (new media bucket first, legacy `documents` bucket second). */
export function getR2DownloadUrl(path: string): Promise<string> {
  return resolveStoredUrl(path, 'documents');
}

/**
 * Removes a stored file from the media bucket and from the given legacy bucket.
 * Best effort: a failed delete is logged but never blocks the caller.
 */
export async function removeStoredFile(path: string, legacyBucket: string): Promise<void> {
  if (!path || isAbsoluteUrl(path)) return;
  signedUrlCache.delete(path);

  for (const bucket of [MEDIA_BUCKET, legacyBucket]) {
    const { error } = await supabase.storage.from(bucket).remove([path]);
    if (error) console.warn(`Could not remove "${path}" from "${bucket}":`, error.message);
  }
}

export function deleteFromR2(path: string): Promise<void> {
  return removeStoredFile(path, 'documents');
}

export function isPdfPath(path: string): boolean {
  return /\.pdf(\?.*)?$/i.test(path);
}

/** Downloads a URL and returns it as a data URL (used to embed images in PDFs). */
export async function fetchAsDataUrl(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load file (${response.status}).`);
  const blob = await response.blob();
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(blob);
  });
}
