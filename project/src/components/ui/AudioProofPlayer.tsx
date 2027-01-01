import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Download, Pause, Play } from 'lucide-react';
import { useI18n } from '@/i18n';

const pad = (value: number) => String(value).padStart(2, '0');

function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${pad(whole % 60)}`;
}

function containerFor(mime: string): string {
  const value = (mime || '').toLowerCase();
  if (value.includes('webm')) return 'audio/webm;codecs=opus';
  if (value.includes('ogg') || value.includes('opus')) return 'audio/ogg;codecs=opus';
  if (value.includes('mp4') || value.includes('m4a') || value.includes('aac')) return 'audio/mp4';
  if (value.includes('mpeg') || value.includes('mp3')) return 'audio/mpeg';
  if (value.includes('wav')) return 'audio/wav';
  return '';
}

function extensionFor(mime: string): string {
  const value = (mime || '').toLowerCase();
  if (value.includes('webm')) return 'webm';
  if (value.includes('ogg') || value.includes('opus')) return 'ogg';
  if (value.includes('mp4') || value.includes('m4a') || value.includes('aac')) return 'm4a';
  if (value.includes('mpeg') || value.includes('mp3')) return 'mp3';
  if (value.includes('wav')) return 'wav';
  return '';
}

/** Picks the first audio type this device can actually decode. */
export function supportedAudioMime(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  for (const candidate of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(candidate)) return candidate;
    } catch {
      /* keep trying */
    }
  }
  return '';
}

export function audioFileName(mime: string, prefix = 'voice-note'): string {
  const ext = extensionFor(mime) || 'webm';
  return `${prefix}-${Date.now().toString(36)}.${ext}`;
}

/**
 * Plays a voice note through a single <audio> element.
 *
 * iPhone Safari will not decode an .opus/.ogg file when the response has no
 * content type it trusts, so before playing we read the file as a Blob and hand
 * the element a blob URL typed from the stored MIME (falling back to the file
 * extension). That also makes the recording work offline once loaded.
 */
export default function AudioProofPlayer({
  url,
  mime = '',
  name = '',
  fallbackExt = '',
}: {
  url: string;
  mime?: string;
  name?: string;
  fallbackExt?: string;
}) {
  const { t } = useI18n();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [blobUrl, setBlobUrl] = useState('');
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    let created = '';
    setBlobUrl('');
    setPlaying(false);
    setCurrent(0);
    setDuration(0);
    setError('');
    setLoading(true);

    if (!url) {
      setError(t('dl.audioUnavailable'));
      setLoading(false);
      return;
    }

    (async () => {
      try {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Could not load the voice note (${response.status}).`);
        const raw = await response.blob();
        const ext = extensionFor(mime) || fallbackExt || extensionFor(url);
        const type = containerFor(mime) || containerFor(`x.${ext}`) || raw.type || 'audio/mpeg';
        const typed = new Blob([raw], { type });
        created = URL.createObjectURL(typed);
        if (!active) { URL.revokeObjectURL(created); return; }
        setBlobUrl(created);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : t('dl.audioUnavailable'));
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
      if (created) URL.revokeObjectURL(created);
    };
  }, [url, mime, fallbackExt, t]);

  const toggle = useCallback(() => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play().catch(() => setError(t('dl.audioUnavailable')));
    } else {
      el.pause();
    }
  }, [t]);

  const seek = (value: number) => {
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = value;
    setCurrent(value);
  };

  const total = duration || 0;

  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3 space-y-2">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={toggle}
          disabled={loading || Boolean(error) || !blobUrl}
          aria-label={playing ? t('dl.pause') : t('dl.play')}
          className="grid h-11 w-11 flex-shrink-0 place-items-center rounded-full bg-amber-500 text-white shadow-sm transition-transform active:scale-95 disabled:opacity-50 motion-reduce:transition-none"
        >
          {loading ? (
            <span className="h-4 w-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
          ) : playing ? (
            <Pause size={17} />
          ) : (
            <Play size={17} />
          )}
        </button>

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <p className="truncate text-xs font-semibold text-slate-200">{name || t('dl.voiceNote')}</p>
            <span className="flex-shrink-0 text-[11px] tabular-nums text-slate-400">
              {formatClock(current)} / {total > 0 ? formatClock(total) : '--:--'}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={total > 0 ? total : 0}
            step={0.1}
            value={current}
            onChange={(e) => seek(Number(e.target.value))}
            disabled={total <= 0}
            aria-label={t('dl.seek')}
            className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/15 accent-amber-500 disabled:opacity-50"
          />
        </div>

        <a
          href={url}
          download={name || undefined}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={t('dl.download')}
          className="grid h-11 w-11 flex-shrink-0 place-items-center rounded-xl border border-white/10 bg-white/[0.04] text-slate-300 transition-colors hover:bg-white/10 hover:text-white active:scale-95 motion-reduce:transition-none"
        >
          <Download size={16} />
        </a>
      </div>

      {error && (
        <p className="flex items-start gap-1.5 text-xs text-amber-300">
          <AlertCircle size={13} className="mt-0.5 flex-shrink-0" /> {error}
        </p>
      )}

      {blobUrl && (
        <audio
          ref={audioRef}
          src={blobUrl}
          preload="metadata"
          className="hidden"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => { setPlaying(false); setCurrent(0); }}
          onTimeUpdate={(e) => setCurrent(e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => {
            const value = e.currentTarget.duration;
            if (Number.isFinite(value) && value > 0) setDuration(value);
          }}
          onError={() => setError(t('dl.audioUnavailable'))}
        />
      )}
    </div>
  );
}
