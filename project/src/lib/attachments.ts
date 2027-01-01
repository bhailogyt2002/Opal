import { getR2DownloadUrl } from '@/lib/r2';

export async function openStoredFile(path: string): Promise<void> {
  const url = await getR2DownloadUrl(path);
  window.open(url, '_blank', 'noopener,noreferrer');
}
