import { useEffect } from 'react';
import { createPortal } from 'react-dom';

/**
 * Full-screen image lightbox used by the expense, stock and payment pages.
 *
 * Portalled into document.body: these pages render inside a wrapper that keeps
 * a transform after its entry animation, and a transformed ancestor becomes the
 * containing block for `fixed` children — which would clip the overlay to the
 * page content box instead of the viewport.
 */
export default function ModalPreviewOverlay({ url, onClose }: { url: string | null; onClose: () => void }) {
  useEffect(() => {
    if (!url) return;
    const handler = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.body.classList.add('modal-open');
    window.addEventListener('keydown', handler);
    return () => {
      window.removeEventListener('keydown', handler);
      document.body.style.overflow = previous;
      document.body.classList.remove('modal-open');
    };
  }, [url, onClose]);

  if (!url) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" onClick={onClose}>
      <img src={url} alt="Attachment" className="max-w-full max-h-full rounded-xl" />
    </div>,
    document.body,
  );
}
