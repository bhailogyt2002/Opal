import { useState, useEffect, useCallback, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { X, Download, Share2, Maximize2, ChevronLeft, ChevronRight, FileText } from 'lucide-react';

const SWIPE_COMMIT_PX = 60;
const SLIDE_MS = 220;
const SWIPE_START_PX = 8;

type Gesture = { id: number; x: number; y: number; horizontal: boolean };

function useSwipeNavigation({ canPrev, canNext, onPrev, onNext }: { canPrev: boolean; canNext: boolean; onPrev: () => void; onNext: () => void }) {
  const [offset, setOffset] = useState(0);
  const [animate, setAnimate] = useState(false);
  const gesture = useRef<Gesture | null>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const commit = (direction: 1 | -1, width: number) => {
    setAnimate(true);
    setOffset(-direction * width);
    timer.current = window.setTimeout(() => {
      setAnimate(false);
      setOffset(direction * width);
      if (direction === 1) onNext();
      else onPrev();
      timer.current = window.setTimeout(() => {
        setAnimate(true);
        setOffset(0);
      }, 20);
    }, SLIDE_MS);
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'touch') return;
    if ((e.target as HTMLElement).closest('video, iframe, button')) return;
    gesture.current = { id: e.pointerId, x: e.clientX, y: e.clientY, horizontal: false };
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g || e.pointerId !== g.id) return;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    if (!g.horizontal) {
      if (Math.abs(dx) < SWIPE_START_PX && Math.abs(dy) < SWIPE_START_PX) return;
      if (Math.abs(dy) > Math.abs(dx)) {
        gesture.current = null;
        return;
      }
      g.horizontal = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    const blocked = (dx > 0 && !canPrev) || (dx < 0 && !canNext);
    setAnimate(false);
    setOffset(blocked ? dx * 0.3 : dx);
  };

  const onPointerEnd = (e: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const g = gesture.current;
    if (!g || e.pointerId !== g.id) return;
    gesture.current = null;
    if (!g.horizontal) return;
    const dx = e.clientX - g.x;
    const width = e.currentTarget.clientWidth;
    if (!cancelled && dx <= -SWIPE_COMMIT_PX && canNext) commit(1, width);
    else if (!cancelled && dx >= SWIPE_COMMIT_PX && canPrev) commit(-1, width);
    else {
      setAnimate(true);
      setOffset(0);
    }
  };

  return {
    offset,
    animate,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: (e: ReactPointerEvent<HTMLDivElement>) => onPointerEnd(e, false),
      onPointerCancel: (e: ReactPointerEvent<HTMLDivElement>) => onPointerEnd(e, true),
    },
  };
}

export type PreviewItem = {
  url: string;
  type: 'image' | 'pdf' | 'video';
  name?: string;
};

export function usePreviewUrls() {
  const [previewItems, setPreviewItems] = useState<PreviewItem[]>([]);
  const [previewIndex, setPreviewIndex] = useState(0);
  const [previewOpen, setPreviewOpen] = useState(false);

  const openPreview = useCallback((items: PreviewItem[], index = 0) => {
    if (items.length === 0) return;
    setPreviewItems(items);
    setPreviewIndex(Math.max(0, Math.min(index, items.length - 1)));
    setPreviewOpen(true);
  }, []);

  const closePreview = useCallback(() => setPreviewOpen(false), []);

  return { previewItems, previewIndex, setPreviewIndex, previewOpen, openPreview, closePreview };
}

async function shareCurrent(item: PreviewItem) {
  const shareData: ShareData = {
    title: item.name || 'Project media',
    text: item.name || 'Check out this project media',
    url: item.url,
  };
  if (navigator.share) {
    try { await navigator.share(shareData); } catch { /* user cancelled */ }
  } else if (navigator.clipboard) {
    await navigator.clipboard.writeText(item.url);
    alert('Link copied to clipboard!');
  } else {
    window.open(`https://wa.me/?text=${encodeURIComponent(item.url)}`, '_blank');
  }
}

function downloadCurrent(item: PreviewItem) {
  const a = document.createElement('a');
  a.href = item.url;
  a.download = item.name || 'download';
  a.target = '_blank';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export default function MediaPreview({
  items,
  index,
  setIndex,
  open,
  onClose,
  protectMedia = false,
}: {
  items: PreviewItem[];
  index: number;
  setIndex: (i: number) => void;
  open: boolean;
  onClose: () => void;
  protectMedia?: boolean;
}) {
  const item = items[index];

  const blockContextMenu = useCallback((e: Event) => { e.preventDefault(); }, []);

  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft' && index > 0) setIndex(index - 1);
      if (e.key === 'ArrowRight' && index < items.length - 1) setIndex(index + 1);
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handler);
    if (protectMedia) document.addEventListener('contextmenu', blockContextMenu);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handler);
      if (protectMedia) document.removeEventListener('contextmenu', blockContextMenu);
    };
  }, [open, index, items.length, onClose, setIndex, protectMedia, blockContextMenu]);

  const canPrev = index > 0;
  const canNext = index < items.length - 1;
  const swipe = useSwipeNavigation({
    canPrev,
    canNext,
    onPrev: () => setIndex(index - 1),
    onNext: () => setIndex(index + 1),
  });

  if (!open || !item) return null;

  return createPortal(
    <div className="fixed inset-0 z-[60] flex flex-col bg-black/90" onClick={onClose}>
      {/* Top bar */}
      <div className="flex items-center justify-between px-4 py-3 text-white" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 min-w-0">
          {items.length > 1 && <span className="text-xs text-white/50">{index + 1} / {items.length}</span>}
        </div>
        <div className="flex items-center gap-1 sm:gap-2">
          {!protectMedia && (
            <button onClick={() => downloadCurrent(item)} className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-sm transition-colors" title="Download">
              <Download size={16} /> <span className="hidden sm:inline">Download</span>
            </button>
          )}
          <button onClick={() => shareCurrent(item)} className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-sm transition-colors" title="Share via WhatsApp / AirDrop / Native share">
            <Share2 size={16} /> <span className="hidden sm:inline">Share</span>
          </button>
          <button onClick={onClose} className="p-2 rounded-lg bg-white/10 hover:bg-white/20 transition-colors" title="Close">
            <X size={18} />
          </button>
        </div>
      </div>

      {/* Content area */}
      <div className="flex-1 flex items-center justify-center relative px-4 pb-4 overflow-hidden touch-pan-y select-none" onClick={(e) => e.stopPropagation()} {...swipe.handlers}>
        {canPrev && (
          <button onClick={() => setIndex(index - 1)} className="absolute left-2 sm:left-4 p-2.5 rounded-full bg-white/10 hover:bg-white/25 text-white transition-colors z-10" title="Previous">
            <ChevronLeft size={24} />
          </button>
        )}

        <div
          className="max-w-full max-h-full flex items-center justify-center will-change-transform"
          style={{ transform: `translateX(${swipe.offset}px)`, transition: swipe.animate ? `transform ${SLIDE_MS}ms ease-out` : 'none' }}
        >
          {item.type === 'image' && (
            <img src={item.url} alt="" className="max-w-full max-h-[75vh] object-contain rounded-lg shadow-2xl" onContextMenu={protectMedia ? (e) => e.preventDefault() : undefined} draggable={!protectMedia} />
          )}
          {item.type === 'pdf' && (
            <iframe src={item.url} title="Preview" className="w-full max-w-4xl h-[75vh] rounded-lg bg-white/[0.055]" />
          )}
          {item.type === 'video' && (
            <video src={item.url} controls autoPlay controlsList={protectMedia ? 'nodownload noplaybackrate nopictureinpicture' : undefined} disablePictureInPicture={protectMedia} className="max-w-full max-h-[75vh] rounded-lg shadow-2xl" onContextMenu={protectMedia ? (e) => e.preventDefault() : undefined} />
          )}
        </div>

        {canNext && (
          <button onClick={() => setIndex(index + 1)} className="absolute right-2 sm:right-4 p-2.5 rounded-full bg-white/10 hover:bg-white/25 text-white transition-colors z-10" title="Next">
            <ChevronRight size={24} />
          </button>
        )}
      </div>

      {/* Thumbnail strip (when multiple items) */}
      {items.length > 1 && (
        <div className="flex items-center justify-center gap-2 px-4 py-3 overflow-x-auto" onClick={(e) => e.stopPropagation()}>
          {items.map((it, i) => (
            <button
              key={i}
              onClick={() => setIndex(i)}
              className={`flex-shrink-0 w-14 h-14 rounded-lg overflow-hidden border-2 transition-all ${i === index ? 'border-amber-400 scale-105' : 'border-white/20 opacity-60 hover:opacity-100'}`}
            >
              {it.type === 'image' ? (
                <img src={it.url} alt="" className="w-full h-full object-cover" />
              ) : it.type === 'video' ? (
                <div className="w-full h-full bg-slate-700 flex items-center justify-center"><video src={it.url} className="w-full h-full object-cover" /></div>
              ) : (
                <div className="w-full h-full bg-white/10 flex items-center justify-center"><FileText size={20} className="text-white/60" /></div>
              )}
            </button>
          ))}
        </div>
      )}
    </div>,
    document.body,
  );
}
