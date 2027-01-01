import { useCallback, useState } from 'react';
import { deleteFromR2, uploadToR2, type R2Folder } from '@/lib/r2';

export function useDraftAttachment(folder: R2Folder, ownerId: string) {
  const [path, setPath] = useState('');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  const select = useCallback(async (file: File) => {
    setError('');
    setUploading(true);
    try {
      const next = await uploadToR2(folder, ownerId, file);
      if (path) await deleteFromR2(path).catch(() => {});
      setPath(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed. Please try again.');
    } finally {
      setUploading(false);
    }
  }, [folder, ownerId, path]);

  const discard = useCallback(async () => {
    if (path) await deleteFromR2(path).catch(() => {});
    setPath('');
  }, [path]);

  return { path, uploading, error, setError, select, discard };
}
