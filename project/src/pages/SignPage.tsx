import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Eraser,
  Eye,
  FileDown,
  FileText,
  Loader2,
  Stamp,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import Button from '@/components/ui/Button';
import { bilingualLabel, computeQuoteTotals, formatAmount, QUOTE_KIND_NAMES } from '@/lib/quoteDocument';
import { formatDate } from '@/lib/format';
import { DEFAULT_HERO_IMAGES, loadHeroImageUrls } from '@/lib/showcase';
import { saveHtmlAsPdf } from '@/lib/signPdf';
import {
  fetchDocumentByToken,
  saveSignatureByToken,
  type VoucherDocumentRecord,
} from '@/lib/voucherDocuments';
import { previewRecord } from '@/lib/vaultRecordOutput';

type Phase = 'loading' | 'ready' | 'missing' | 'saving' | 'saved';

const CANVAS_WIDTH = 600;
const CANVAS_HEIGHT = 200;
const LOGO_SRC = '/icons/icon-192.jpeg';

const PEN_SIZES = [
  { id: 'sm', label: 'S', width: 1.5 },
  { id: 'md', label: 'M', width: 2.5 },
  { id: 'lg', label: 'L', width: 4.4 },
] as const;

const PEN_COLORS = [
  { id: 'navy', hex: '#0f172a', label: 'Navy' },
  { id: 'black', hex: '#000000', label: 'Black' },
  { id: 'gold', hex: '#92400e', label: 'Gold' },
] as const;const KIND_REASON: Record<string, { en: string; ar: string }> = {
  quotation: {
    en: 'This quotation is ready for your review — check the details, then sign below to approve.',
    ar: 'هذا العرض جاهز لمراجعتكم — تحققوا من التفاصيل ثم وقعوا أدناه للموافقة.',
  },
  invoice: {
    en: 'This invoice is ready for your review — check the details, then sign below to confirm.',
    ar: 'هذه الفاتورة جاهزة لمراجعتكم — تحققوا من التفاصيل ثم وقعوا أدناه للتأكيد.',
  },
  agreement: {
    en: 'This agreement is ready for your review — check the terms, then sign below to accept.',
    ar: 'هذه الاتفاقية جاهزة لمراجعتكم — تحققوا من الشروط ثم وقعوا أدناه للقبول.',
  },
};

function useLang() {
  const [lang, setLang] = useState<'en' | 'ar'>('en');
  return { lang, setLang, pick: <T,>(en: T, ar: T): T => (lang === 'en' ? en : ar) };
}

function readImageAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image'));
    reader.readAsDataURL(file);
  });
}

function readSession(key: string): string {
  try {
    return sessionStorage.getItem(key) || '';
  } catch {
    return '';
  }
}

function writeSession(key: string, value: string): void {
  try {
    if (value) sessionStorage.setItem(key, value);
    else sessionStorage.removeItem(key);
  } catch {
    // ignore storage errors
  }
}

function isItemizedPricing(doc: VoucherDocumentRecord['document'] | undefined): boolean {
  const meta = doc as
    | { pricingType?: string; pricing_type?: string; mode?: string; kindMode?: string }
    | undefined;
  if (!doc) return true;
  const raw = (meta?.pricingType || meta?.pricing_type || meta?.mode || meta?.kindMode || '').toLowerCase();
  if (raw.includes('item')) return true;
  return computeQuoteTotals(doc).total <= 0;
}export default function SignPage({ token }: { token: string }) {
  const { lang, setLang, pick } = useLang();
  const [record, setRecord] = useState<VoucherDocumentRecord | null>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  const [errorMessage, setErrorMessage] = useState('');
  const [signerName, setSignerName] = useState('');
  const [hasInk, setHasInk] = useState(false);
  const [penWidth, setPenWidth] = useState<number>(2.5);
  const [penColor, setPenColor] = useState<string>('#0f172a');
  const [uploadedSig, setUploadedSig] = useState<string>('');
  const [uploadedStamp, setUploadedStamp] = useState<string>('');
  const [signatureUrl, setSignatureUrl] = useState<string>('');
  const [busy, setBusy] = useState<'pdf' | 'view' | 'signedPdf' | null>(null);
  const [heroImages, setHeroImages] = useState<string[]>(DEFAULT_HERO_IMAGES);
  const [previewModal, setPreviewModal] = useState<{ title: string; html: string; signed: boolean } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sigInputRef = useRef<HTMLInputElement | null>(null);
  const stampInputRef = useRef<HTMLInputElement | null>(null);
  const drawing = useRef(false);
  const lastPoint = useRef<{ x: number; y: number } | null>(null);
  const historyRef = useRef<ImageData[]>([]);

  useEffect(() => {
    let cancelled = false;
    loadHeroImageUrls()
      .then((urls) => {
        if (!cancelled && urls.length) setHeroImages(urls);
      })
      .catch(() => undefined);
    fetchDocumentByToken(token)
      .then((data) => {
        if (cancelled) return;
        if (!data) {
          setPhase('missing');
          return;
        }
        setRecord(data);
        const existingSig =
          (data as unknown as { signature_data_url?: string; signature_url?: string }).signature_data_url ||
          (data as unknown as { signature_data_url?: string; signature_url?: string }).signature_url ||
          data.signature_data ||
          readSession(`aurastone_sig_${token}`) ||
          '';
        const existingStamp = data.signer_stamp || readSession(`aurastone_stamp_${token}`) || '';
        if (existingSig) setSignatureUrl(existingSig);
        if (existingStamp) setUploadedStamp(existingStamp);
        if (data.signer_name) setSignerName(data.signer_name);
        setPhase(data.signed_status === 'signed' ? 'saved' : 'ready');
      })
      .catch(() => {
        if (!cancelled) setPhase('missing');
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || phase !== 'ready') return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = CANVAS_WIDTH * ratio;
    canvas.height = CANVAS_HEIGHT * ratio;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    historyRef.current = [];
  }, [phase]);const posOf = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * CANVAS_WIDTH,
      y: ((event.clientY - rect.top) / rect.height) * CANVAS_HEIGHT,
    };
  };

  const startDraw = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    historyRef.current.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
    if (historyRef.current.length > 25) historyRef.current.shift();

    event.currentTarget.setPointerCapture(event.pointerId);
    drawing.current = true;
    lastPoint.current = posOf(event);
  };

  const moveDraw = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const ctx = canvasRef.current?.getContext('2d');
    const from = lastPoint.current;
    if (!ctx || !from) return;
    const to = posOf(event);
    ctx.strokeStyle = penColor;
    ctx.lineWidth = penWidth;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
    lastPoint.current = to;
    setHasInk(true);
  };

  const endDraw = () => {
    drawing.current = false;
    lastPoint.current = null;
  };

  const undoStroke = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || !historyRef.current.length) return;
    const prev = historyRef.current.pop()!;
    ctx.putImageData(prev, 0, 0);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let nonEmpty = false;
    for (let i = 3; i < pixels.length; i += 4) {
      if (pixels[i] > 0) {
        nonEmpty = true;
        break;
      }
    }
    setHasInk(nonEmpty);
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    historyRef.current = [];
    setHasInk(false);
  };

  const handleAssetUpload = async (
    event: React.ChangeEvent<HTMLInputElement>,
    setter: (val: string) => void,
    storageKey?: string,
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMessage(pick('Please select a PNG, JPG, or WEBP image.', 'يرجى اختيار صورة PNG أو JPG أو WEBP.'));
      return;
    }
    try {
      const dataUrl = await readImageAsDataUrl(file);
      setter(dataUrl);
      if (storageKey) writeSession(storageKey, dataUrl);
      setErrorMessage('');
    } catch {
      setErrorMessage(pick('Could not read the uploaded image.', 'تعذر قراءة الصورة المرفوعة.'));
    } finally {
      event.target.value = '';
    }
  };const guard = (value: boolean, message: string): boolean => {
    if (!value) {
      setErrorMessage(message);
      return false;
    }
    return true;
  };

  const acceptAndSign = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas || !record) return;
    const hasSignature = hasInk || Boolean(uploadedSig);
    if (!guard(Boolean(signerName.trim()), pick('Please type your name before signing.', 'يرجى كتابة اسمك قبل التوقيع.'))) return;
    if (!guard(hasSignature, pick('Please draw or upload your signature.', 'يرجى رسم التوقيع أو رفعه.'))) return;

    setPhase('saving');
    setErrorMessage('');
    try {
      const canvasSig = hasInk ? canvas.toDataURL('image/png') : '';
      const finalSig = uploadedSig || canvasSig;
      const saved = await saveSignatureByToken(token, {
        signerName: signerName.trim(),
        signatureDataUrl: finalSig,
        stampDataUrl: uploadedStamp || null,
      });
      setSignatureUrl(finalSig);
      writeSession(`aurastone_sig_${token}`, finalSig);
      if (uploadedStamp) writeSession(`aurastone_stamp_${token}`, uploadedStamp);
      setRecord(
        saved
          ? { ...record, ...saved }
          : {
              ...record,
              signed_status: 'signed',
              signer_name: signerName.trim(),
              signed_at: new Date().toISOString(),
              signature_data: finalSig,
              signer_stamp: uploadedStamp || null,
            },
      );
      setPhase('saved');
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : pick('Could not save the signature. Please try again.', 'تعذر حفظ التوقيع. يرجى المحاولة مرة أخرى.'),
      );
      setPhase('ready');
    }
  }, [hasInk, pick, record, signerName, token, uploadedSig, uploadedStamp]);

  const withSignature = (rec: VoucherDocumentRecord): VoucherDocumentRecord => ({
    ...rec,
    signed_status: 'signed',
    signature_data: signatureUrl || rec.signature_data || readSession(`aurastone_sig_${token}`) || null,
    signer_stamp: uploadedStamp || rec.signer_stamp || readSession(`aurastone_stamp_${token}`) || null,
    signer_name: rec.signer_name || signerName.trim(),
  });

  const buildUnsignedHtml = (rec: VoucherDocumentRecord) => previewRecord(rec);
  const buildSignedHtml = (rec: VoucherDocumentRecord) => previewRecord(withSignature(rec));

  const viewFull = async () => {
    if (!record) return;
    setBusy('view');
    setErrorMessage('');
    try {
      const isSignedView = phase === 'saved';
      const html = isSignedView ? await buildSignedHtml(record) : await buildUnsignedHtml(record);
      // In-page modal (iframe srcDoc): window.open / new-tab navigations are
      // blocked inside WhatsApp and mobile WebViews, so never rely on them.
      setPreviewModal({
        title: isSignedView ? pick('Signed Copy', 'النسخة الموقعة') : record.title,
        html,
        signed: isSignedView,
      });
    } catch {
      setErrorMessage(pick('Could not open the document. Please try again.', 'تعذر فتح المستند. يرجى المحاولة مرة أخرى.'));
    } finally {
      setBusy(null);
    }
  };

  const downloadConsultationPdf = async () => {
    if (!record) return;
    setBusy('pdf');
    setErrorMessage('');
    try {
      const unsignedHtml = await buildUnsignedHtml(record);
      await saveHtmlAsPdf(
        unsignedHtml,
        `unsigned_${record.document.kind}_${record.document.number.trim() || 'draft'}`.replace(/[^\w-]+/g, '_'),
      );
    } catch {
      setErrorMessage(pick('Could not download the PDF. Please try again.', 'تعذر تنزيل ملف PDF. يرجى المحاولة مرة أخرى.'));
    } finally {
      setBusy(null);
    }
  };

  const downloadSignedPdf = async () => {
    if (!record) return;
    setBusy('signedPdf');
    setErrorMessage('');
    try {
      const fresh = await fetchDocumentByToken(token);
      const target = fresh ?? record;
      const signedHtml = await buildSignedHtml(target);
      await saveHtmlAsPdf(
        signedHtml,
        `signed_${target.document.kind}_${target.document.number.trim() || 'draft'}`.replace(/[^\w-]+/g, '_'),
      );
    } catch {
      setErrorMessage(pick('Could not download the PDF. Please try again.', 'تعذر تنزيل ملف PDF. يرجى المحاولة مرة أخرى.'));
    } finally {
      setBusy(null);
    }
  };const kindLabel = record ? bilingualLabel(QUOTE_KIND_NAMES[record.kind]) : '';
  const reason = record ? KIND_REASON[record.kind] ?? KIND_REASON.quotation : null;
  const showPerItemPricing = record ? isItemizedPricing(record.document) : false;

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#0c0f14]" dir={lang === 'ar' ? 'rtl' : 'ltr'} style={{ color: '#f8fafc' }}>
      <style>{`
        @keyframes auraCheckCircle { 0% { stroke-dashoffset: 150; opacity: 0.3; } 100% { stroke-dashoffset: 0; opacity: 1; } }
        @keyframes auraCheckMark { 0% { stroke-dashoffset: 48; opacity: 0; } 55% { opacity: 1; } 100% { stroke-dashoffset: 0; opacity: 1; } }
        @keyframes auraPulseGlow {
          0%, 100% { box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.35), 0 0 28px rgba(245, 158, 11, 0.25); }
          50% { box-shadow: 0 0 0 12px rgba(16, 185, 129, 0), 0 0 38px rgba(245, 158, 11, 0.45); }
        }
        .aura-check-circle { stroke: #10b981; stroke-width: 3.5; stroke-dasharray: 150; animation: auraCheckCircle 0.65s ease-out forwards; }
        .aura-check-mark { stroke: #fbbf24; stroke-width: 4; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 48; animation: auraCheckMark 0.7s ease-out forwards; }
        .aura-check-ring { border-radius: 9999px; animation: auraPulseGlow 2.2s ease-in-out infinite; }
      `}</style>
      <div className="fixed inset-0" aria-hidden="true">
        {heroImages.map((image, index) => (
          <img key={image} src={image} alt="" className={`sign-hero-img absolute inset-0 h-full w-full object-cover ${index === 0 ? '' : 'opacity-0'}`} style={{ animationDelay: `${index * 7}s` }} />
        ))}
        <div className="absolute inset-0 bg-gradient-to-b from-black/75 via-black/65 to-black/85 backdrop-blur-[6px]" />
      </div>
      <div className="relative z-10 flex min-h-screen items-start justify-center p-3 sm:p-8">
        <div className="sign-sweep w-full max-w-2xl">
          <div className="overflow-hidden rounded-2xl border border-amber-500/30 bg-[#0d1219] shadow-2xl" style={{ color: '#f8fafc' }}>
            <div className="flex items-center justify-between gap-3 border-b border-amber-500/20 bg-[#080b10] px-4 py-3 sm:px-5">
              <div className="flex min-w-0 items-center gap-3">
                <img src={LOGO_SRC} alt="Aura Stone UAE" onError={(e) => { (e.currentTarget as HTMLImageElement).src = '/Mono_White_BG.jpeg'; }} className="h-10 w-10 shrink-0 rounded-lg border border-amber-400/30 bg-white object-contain p-0.5" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold" style={{ color: '#ffffff' }}>Aura Stone UAE</p>
                  <p className="flex items-center gap-1.5 text-xs font-medium" style={{ color: '#fde68a' }}>
                    <span>UAE · Certified Quality</span>
                    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-sky-400" fill="currentColor" aria-label="Verified"><path d="M12 1.5l2.6 2.1 3.3-.4 1 3.2 2.9 1.7-1 3.2 1 3.2-2.9 1.7-1 3.2-3.3-.4L12 22.5l-2.6-2.1-3.3.4-1-3.2L2.2 15.9l1-3.2-1-3.2L5.1 7.8l1-3.2 3.3.4L12 1.5zm-1.2 13.6l5.3-5.3-1.4-1.4-3.9 3.9-2-2-1.4 1.4 3.4 3.4z" /></svg>
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 rounded-full border border-amber-400/30 bg-[#131a24] p-0.5 text-xs font-semibold">
                {(['en', 'ar'] as const).map((code) => (
                  <button key={code} type="button" onClick={() => setLang(code)} className="rounded-full px-3 py-1 transition-colors" style={{ backgroundColor: lang === code ? '#f59e0b' : 'transparent', color: lang === code ? '#090d13' : '#f8fafc' }}>
                    {code === 'en' ? 'EN' : 'AR'}
                  </button>
                ))}
              </div>
            </div>
            {reason && phase !== 'missing' && (
              <div className="sign-marquee border-b border-amber-500/20 bg-amber-500/15">
                <div className="sign-marquee-track flex w-max whitespace-nowrap py-2 text-xs font-medium" style={{ color: '#fef3c7' }}>
                  {[0, 1].map((copy) => (
                    <span key={copy} className="flex"><span className="px-6" dir="ltr">{reason.en}</span><span className="px-6" dir="rtl">{reason.ar}</span></span>
                  ))}
                </div>
              </div>
            )}
            <div className="p-4 sm:p-7">
              {phase === 'loading' && <div className="flex justify-center py-12"><Loader2 size={30} className="animate-spin text-amber-400" /></div>}
              {phase === 'missing' && (
                <div className="py-8 text-center">
                  <AlertCircle size={32} className="mx-auto text-amber-400" />
                  <h1 className="mt-3 text-lg font-bold" style={{ color: '#ffffff' }}>{pick('Link not found', 'الرابط غير موجود')}</h1>
                  <p className="mt-2 text-sm" style={{ color: '#cbd5e1' }}>{pick('This signing link is invalid or was already replaced by a newer one. Please ask the sender for a fresh link.', 'رابط التوقيع غير صالح أو تم استبداله برابط أحدث. يرجى طلب رابط جديد من المرسل.')}</p>
                </div>
              )}
              {record && phase === 'saved' && (
                <div className="py-4 text-center">
                  <SuccessCheck />
                  <h1 className="mt-4 text-xl font-bold" style={{ color: '#ffffff' }}>{pick('Document Signed & Saved', 'تم توقيع وحفظ المستند')}</h1>
                  <p className="mt-2 text-sm" style={{ color: '#e2e8f0' }}>{pick(`Thank you${record.signer_name ? `, ${record.signer_name}` : ''}. Your signed ${kindLabel} has been recorded in Voucher Vault and sent to Aura Stone UAE.`, `شكراً${record.signer_name ? ` ${record.signer_name}` : ''}. تم حفظ ${kindLabel} الموقع في أرشيف المستندات وإرساله إلى أورا ستون الإمارات.`)}</p>
                  <p className="mt-1 text-xs" style={{ color: '#94a3b8' }}>{record.signed_at ? formatDate(record.signed_at) : '—'} · {record.title}</p>
                  {(signatureUrl || uploadedStamp) && (
                    <div className="mx-auto mt-4 flex max-w-sm flex-wrap items-center justify-center gap-3 rounded-xl border border-emerald-500/30 bg-white p-2.5">
                      {signatureUrl && <img src={signatureUrl} alt="Saved signature" className="max-h-16 object-contain" />}
                      {uploadedStamp && <img src={uploadedStamp} alt="Digital stamp" className="max-h-16 object-contain" />}
                    </div>
                  )}
                  <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
                    <Button variant="secondary" icon={<Eye size={16} />} onClick={() => void viewFull()} loading={busy === 'view'}>{pick('View Signed Copy', 'عرض النسخة الموقعة')}</Button>
                    <Button variant="secondary" icon={<Download size={16} className="text-emerald-400" />} onClick={() => void downloadSignedPdf()} loading={busy === 'signedPdf'}>{pick('Download Signed PDF', 'تنزيل النسخة الموقعة PDF')}</Button>
                  </div>
                </div>
              )}{record && (phase === 'ready' || phase === 'saving') && (
                <div className="space-y-5">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider" style={{ color: '#fbbf24' }}>{kindLabel}</p>
                    <h1 className="mt-1 text-lg font-bold leading-snug sm:text-xl" style={{ color: '#ffffff' }}>{record.title}</h1>
                    <dl className="mt-3 space-y-2 rounded-xl border border-white/15 bg-[#121923] p-3.5 text-sm">
                      {[record.document?.client?.en, record.document?.client?.ar].filter(Boolean).length > 0 && (
                        <SummaryRow label={pick('Client', 'العميل')} value={[record.document?.client?.en, record.document?.client?.ar].filter(Boolean).join(' / ')} />
                      )}
                      {record.project?.name && <SummaryRow label={pick('Project', 'المشروع')} value={record.project.name} />}
                      <SummaryRow label={pick('Date', 'التاريخ')} value={formatDate(record.created_at)} />
                      <div className="flex flex-col gap-1 border-t border-white/15 pt-2 sm:flex-row sm:items-center sm:justify-between">
                        <dt className="font-semibold" style={{ color: '#e2e8f0' }}>{pick('Total', 'الإجمالي')}</dt>
                        <dd className="text-base font-bold" style={{ color: '#fbbf24' }}>
                          {showPerItemPricing ? pick('Per-Item Pricing', 'حسب البنود') : `AED ${formatAmount(computeQuoteTotals(record.document).total)}`}
                        </dd>
                      </div>
                    </dl>
                  </div>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <Button variant="secondary" icon={<Eye size={16} />} onClick={() => void viewFull()} loading={busy === 'view'}>{pick('View Full Quotation', 'عرض المستند كاملاً')}</Button>
                    <Button variant="secondary" icon={<FileDown size={16} />} onClick={() => void downloadConsultationPdf()} loading={busy === 'pdf'}>{pick('Download PDF (Unsigned)', 'تنزيل PDF (غير موقع)')}</Button>
                  </div>
                  <div className="border-t border-white/15 pt-4">
                    <p className="text-sm font-semibold" style={{ color: '#ffffff' }}>{pick('Accept, Save & Send Document', 'قبول وحفظ وإرسال المستند')}</p>
                    <p className="mt-1 text-xs" style={{ color: '#cbd5e1' }}>{pick('Type your full name, sign below, or optionally upload a digital signature / stamp.', 'اكتب اسمك الكامل ووقّع أدناه، أو ارفع توقيعاً رقمياً / ختماً بشكل اختياري.')}</p>
                    <input type="text" value={signerName} onChange={(event) => setSignerName(event.target.value)} placeholder={pick('Your full name', 'اسمك الكامل')} className="mt-3 w-full rounded-xl border border-white/20 bg-[#121923] px-3.5 py-2.5 text-sm focus:border-amber-400 focus:outline-none" style={{ color: '#ffffff' }} />
                    <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                      <div className="rounded-xl border border-white/15 bg-[#121923] p-2.5">
                        <input ref={sigInputRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => void handleAssetUpload(e, setUploadedSig, `aurastone_sig_${token}`)} />
                        <div className="flex items-center justify-between gap-2">
                          <button type="button" onClick={() => sigInputRef.current?.click()} className="inline-flex items-center gap-1.5 text-xs font-medium" style={{ color: '#fde68a' }}><Upload size={14} />{pick('Upload Digital Sign (Optional)', 'رفع توقيع رقمي (اختياري)')}</button>
                          {uploadedSig && <button type="button" onClick={() => { setUploadedSig(''); writeSession(`aurastone_sig_${token}`, ''); }} aria-label="Remove signature"><X size={14} className="text-red-300" /></button>}
                        </div>
                        {uploadedSig && <img src={uploadedSig} alt="Uploaded signature" className="mt-2 max-h-12 rounded bg-white p-1 object-contain" />}
                      </div>
                      <div className="rounded-xl border border-white/15 bg-[#121923] p-2.5">
                        <input ref={stampInputRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => void handleAssetUpload(e, setUploadedStamp, `aurastone_stamp_${token}`)} />
                        <div className="flex items-center justify-between gap-2">
                          <button type="button" onClick={() => stampInputRef.current?.click()} className="inline-flex items-center gap-1.5 text-xs font-medium" style={{ color: '#fde68a' }}><Stamp size={14} />{pick('Upload Digital Stamp (Optional)', 'رفع ختم رقمي (اختياري)')}</button>
                          {uploadedStamp && <button type="button" onClick={() => { setUploadedStamp(''); writeSession(`aurastone_stamp_${token}`, ''); }} aria-label="Remove stamp"><X size={14} className="text-red-300" /></button>}
                        </div>
                        {uploadedStamp && <img src={uploadedStamp} alt="Uploaded stamp" className="mt-2 max-h-12 rounded bg-white p-1 object-contain" />}
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/15 bg-[#121923] px-3 py-2 text-xs">
                      <div className="flex items-center gap-1.5">
                        <span style={{ color: '#94a3b8' }}>{pick('Size:', 'السمك:')}</span>
                        {PEN_SIZES.map((s) => (
                          <button key={s.id} type="button" onClick={() => setPenWidth(s.width)} className="rounded-md px-2 py-1 font-semibold" style={{ backgroundColor: penWidth === s.width ? '#f59e0b' : 'rgba(255,255,255,0.12)', color: penWidth === s.width ? '#090d13' : '#f8fafc' }}>{s.label}</button>
                        ))}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span style={{ color: '#94a3b8' }}>{pick('Color:', 'اللون:')}</span>
                        {PEN_COLORS.map((c) => (
                          <button key={c.id} type="button" aria-label={c.label} onClick={() => setPenColor(c.hex)} className={`h-5 w-5 rounded-full border ${penColor === c.hex ? 'scale-110 border-amber-300 ring-2 ring-amber-400/50' : 'border-white/30'}`} style={{ backgroundColor: c.hex }} />
                        ))}
                      </div>
                      <button type="button" onClick={undoStroke} className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2 py-1 hover:bg-white/15" style={{ color: '#f8fafc' }}><Undo2 size={13} /> {pick('Undo', 'تراجع')}</button>
                    </div>
                    <div className="mt-2.5 rounded-xl border border-white/20 bg-white p-1">
                      <canvas ref={canvasRef} style={{ width: '100%', height: `${CANVAS_HEIGHT}px`, touchAction: 'none' }} onPointerDown={startDraw} onPointerMove={moveDraw} onPointerUp={endDraw} onPointerLeave={endDraw} />
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <Button variant="secondary" size="sm" icon={<Eraser size={14} />} onClick={clearCanvas}>{pick('Clear', 'مسح')}</Button>
                      <Button icon={<FileText size={15} />} onClick={() => void acceptAndSign()} loading={phase === 'saving'} disabled={!signerName.trim() || (!hasInk && !uploadedSig)}>{pick('Accept, Save & Send', 'قبول وحفظ وإرسال')}</Button>
                    </div>
                    {errorMessage && <div className="mt-3 flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/15 p-3 text-sm text-red-200"><AlertCircle size={16} className="shrink-0" /> {errorMessage}</div>}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>{previewModal && (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-black/85 p-2 sm:p-5"
          role="dialog"
          aria-modal="true"
          style={{
            paddingTop: 'max(0.5rem, env(safe-area-inset-top))',
            paddingRight: 'max(0.5rem, env(safe-area-inset-right))',
            paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))',
            paddingLeft: 'max(0.5rem, env(safe-area-inset-left))',
          }}
        >
          <div className="mx-auto flex h-full w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-amber-500/30 bg-[#0d1219]">
            <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-white/15 bg-[#080b10] px-3 py-2.5 shadow-lg sm:px-4 sm:py-3">
              <p className="min-w-0 flex-1 truncate text-sm font-bold text-white">{previewModal.title}</p>
              <div className="flex shrink-0 items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<Download size={14} />}
                  loading={busy === (previewModal.signed ? 'signedPdf' : 'pdf')}
                  onClick={() => void (previewModal.signed ? downloadSignedPdf() : downloadConsultationPdf())}
                >
                  {pick('Download PDF', 'تنزيل PDF')}
                </Button>
                <button
                  type="button"
                  onClick={() => setPreviewModal(null)}
                  aria-label="Close preview"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-slate-900 shadow-md active:scale-95"
                >
                  <X size={22} strokeWidth={2.5} />
                </button>
              </div>
            </div>
            <iframe
              title={previewModal.title}
              srcDoc={previewModal.html}
              className="h-full w-full flex-1 bg-white"
            />
          </div>
        </div>
      )}
    </div>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
      <dt className="shrink-0 font-medium" style={{ color: '#94a3b8' }}>{label}</dt>
      <dd className="break-words sm:text-end" style={{ color: '#ffffff' }}>{value}</dd>
    </div>
  );
}

function SuccessCheck() {
  return (
    <span className="aura-check-ring relative inline-flex h-20 w-20 items-center justify-center bg-emerald-500/15">
      <svg viewBox="0 0 52 52" className="h-16 w-16">
        <circle className="aura-check-circle" cx="26" cy="26" r="23" fill="none" />
        <path className="aura-check-mark" fill="none" d="M14 27l8 8 16-16" />
      </svg>
      <CheckCircle2 className="sr-only" />
    </span>
  );
}