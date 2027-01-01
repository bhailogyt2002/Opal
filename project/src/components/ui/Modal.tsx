import { X } from 'lucide-react';
import { useEffect } from 'react';
import { createPortal } from 'react-dom';

type ModalProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  /** Action buttons. They live outside the scrolling body so they stay visible. */
  footer?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
};

const widths = { sm: 'max-w-md', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl' };

export default function Modal({ open, onClose, title, children, footer, size = 'md' }: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.body.classList.add('modal-open');
    return () => {
      document.body.style.overflow = previous;
      document.body.classList.remove('modal-open');
    };
  }, [open]);

  if (!open) return null;

  return createPortal(
    <div
      className="modal-overlay fixed inset-0 z-[9999] flex items-start justify-center overflow-y-auto bg-black/75 p-3 sm:p-6 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className={`modal-panel relative my-auto flex max-h-[90vh] w-full ${widths[size]} flex-col overflow-hidden rounded-3xl border border-white/15 bg-slate-900 text-slate-100 shadow-2xl animate-[fadeIn_0.25s_cubic-bezier(0.22,1,0.36,1)]`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header flex shrink-0 items-center justify-between gap-3 border-b border-white/10 bg-slate-950/70 px-4 sm:px-6 py-4">
          <h2 className="modal-title text-lg font-bold text-white min-w-0 truncate">{title}</h2>
          <button
            onClick={onClose}
            aria-label="Close"
            className="modal-close shrink-0 p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 active:scale-[0.94] transition-all"
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body min-h-0 flex-1 overflow-y-auto overscroll-contain bg-slate-900 px-4 sm:px-6 py-5">
          {children}
        </div>

        {footer ? (
          <div className="modal-footer shrink-0 border-t border-white/10 bg-slate-950/70 px-4 sm:px-6 py-4">
            {footer}
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}