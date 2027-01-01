import { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, RotateCcw, Square } from 'lucide-react';
import { useI18n } from '@/i18n';
import { audioFileName, supportedAudioMime } from '@/components/ui/AudioProofPlayer';

const pad = (value: number) => String(value).padStart(2, '0');

/** Records a voice note in the browser, or takes one already recorded on the phone. */
export default function VoiceRecorder({
  file,
  onRecorded,
  onClear,
}: {
  file: File | null;
  onRecorded: (file: File, mime: string) => void;
  onClear: () => void;
}) {
  const { t } = useI18n();
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const cancelledRef = useRef(false);

  const stopTracks = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => () => {
    cancelledRef.current = true;
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
    stopTracks();
  }, [stopTracks]);

  useEffect(() => {
    if (!file) { setPreviewUrl(''); return; }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const start = async () => {
    setError('');
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setError(t('dl.recUnsupported'));
      return;
    }

    const mime = supportedAudioMime();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      cancelledRef.current = false;

      const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      recorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) chunksRef.current.push(event.data);
      };

      recorder.onstop = () => {
        stopTracks();
        setRecording(false);
        if (cancelledRef.current) return;
        const type = recorder.mimeType || mime || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type });
        if (blob.size === 0) { setError(t('dl.recEmpty')); return; }
        onRecorded(new File([blob], audioFileName(type), { type }), type);
      };

      recorder.start();
      setSeconds(0);
      setRecording(true);
      timerRef.current = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    } catch (err) {
      stopTracks();
      setRecording(false);
      const name = err instanceof Error ? err.name : '';
      setError(name === 'NotAllowedError' || name === 'SecurityError' ? t('dl.recDenied') : t('dl.recFailed'));
    }
  };

  const stop = () => {
    const recorder = recorderRef.current;
    if (recorder && recorder.state === 'recording') recorder.stop();
  };

  const cancel = () => {
    cancelledRef.current = true;
    const recorder = recorderRef.current;
    if (recorder && recorder.state === 'recording') recorder.stop();
    stopTracks();
    setRecording(false);
    setSeconds(0);
  };

  if (recording) {
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-rose-400/30 bg-rose-500/10 p-3">
        <span className="inline-flex h-3 w-3 flex-shrink-0 animate-pulse rounded-full bg-rose-400" />
        <span className="flex-1 text-sm font-semibold tabular-nums text-rose-200">
          {t('dl.recording')} {pad(Math.floor(seconds / 60))}:{pad(seconds % 60)}
        </span>
        <button
          type="button"
          onClick={stop}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-rose-500 px-4 text-sm font-semibold text-white transition-transform active:scale-95 motion-reduce:transition-none"
        >
          <Square size={15} /> {t('dl.stop')}
        </button>
        <button
          type="button"
          onClick={cancel}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/10 bg-white/[0.06] px-4 text-sm font-semibold text-slate-200 transition-transform active:scale-95 motion-reduce:transition-none"
        >
          {t('dl.cancel')}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={start}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/10 bg-white/[0.06] px-4 text-sm font-semibold text-slate-100 transition-all hover:bg-white/12 active:scale-95 motion-reduce:transition-none"
        >
          <Mic size={16} className="text-amber-300" /> {file ? t('dl.recordAgain') : t('dl.record')}
        </button>
        {file && (
          <button
            type="button"
            onClick={() => { setError(''); onClear(); }}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/10 bg-white/[0.06] px-4 text-sm font-semibold text-red-300 transition-all hover:bg-red-500/15 active:scale-95 motion-reduce:transition-none"
          >
            <RotateCcw size={15} /> {t('dl.removeAudio')}
          </button>
        )}
      </div>

      {previewUrl && (
        <audio controls src={previewUrl} className="w-full">
          {t('dl.audioUnavailable')}
        </audio>
      )}

      {error && <p className="text-xs text-amber-300">{error}</p>}
    </div>
  );
}
