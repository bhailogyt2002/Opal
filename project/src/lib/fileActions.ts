import { getR2DownloadUrl, isPdfPath } from '@/lib/r2';

function mimeFor(path: string): string {
  const lower = path.toLowerCase();
  if (isPdfPath(path)) return 'application/pdf';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  return 'image/jpeg';
}

function fileNameFor(path: string, title?: string): string {
  const base = title?.trim() || path.split('/').pop() || 'document';
  return base.includes('.') ? base : `${base}${isPdfPath(path) ? '.pdf' : '.jpg'}`;
}

export async function printStoredFile(path: string): Promise<void> {
  const url = await getR2DownloadUrl(path);
  const frame = document.createElement('iframe');
  frame.style.position = 'fixed';
  frame.style.right = '0';
  frame.style.bottom = '0';
  frame.style.width = '0';
  frame.style.height = '0';
  frame.style.border = '0';
  frame.src = url;
  frame.onload = () => {
    try {
      frame.contentWindow?.focus();
      frame.contentWindow?.print();
    } finally {
      setTimeout(() => frame.remove(), 60_000);
    }
  };
  document.body.appendChild(frame);
}

export async function shareStoredFile(path: string, title?: string): Promise<'shared' | 'copied'> {
  const url = await getR2DownloadUrl(path);
  const name = fileNameFor(path, title);

  if (navigator.canShare && navigator.share) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        const blob = await res.blob();
        const file = new File([blob], name, { type: blob.type || mimeFor(path) });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: name });
          return 'shared';
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
    }
    await navigator.share({ title: name, url });
    return 'shared';
  }

  await navigator.clipboard.writeText(url);
  return 'copied';
}
