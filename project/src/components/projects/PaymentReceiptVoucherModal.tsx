
import { useEffect, useRef, useState } from 'react';
import {
  Printer, BookmarkPlus, CheckCircle2, X, Eraser,
  PenTool, Upload, Stamp, FileImage
} from 'lucide-react';
import {
  supabase,
  type Project,
  type ProjectExpense,
  type ProjectPayment
} from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { logActivity } from '@/lib/activityLog';
import { formatDate } from '@/lib/format';
import Button from '@/components/ui/Button';

const methodLabels: Record<string, string> = {
  cash: 'Cash',
  bank_transfer: 'Bank Transfer',
  cheque: 'Cheque',
  online: 'Online',
  other: 'Other',
};

const HEADER_KEY = 'aurastone_voucher_header_url';
const SIGN_KEY = 'aurastone_voucher_sign_url';
const STAMP_KEY = 'aurastone_voucher_stamp_url';

type DragType = 'signature' | 'stamp';

type Position = {
  x: number;
  y: number;
};

type DragData = {
  type: DragType;
  startX: number;
  startY: number;
  initialX: number;
  initialY: number;
  sheetWidth: number;
  sheetHeight: number;
};

function DirhamSymbol({
  className = 'inline-block h-[0.95em] w-[0.95em] align-[-0.12em] mr-0.5'
}: {
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-label="AED"
    >
      <path d="M5 4h5.5a6.5 6.5 0 0 1 0 16H5V4z" />
      <path d="M3 10h14" />
      <path d="M3 14h14" />
    </svg>
  );
}

function fmtNum(val: number | string | null | undefined): string {
  const n = Number(val) || 0;
  return n.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2
  });
}

function cleanText(text: string): string {
  return text
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\b\w+/g, (w) =>
      w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()
    );
}

// Convert numbers into proper English words
function numberToEnglish(num: number): string {
  if (num === 0) return 'Zero';

  const ones = [
    '', 'One', 'Two', 'Three', 'Four',
    'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen',
    'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen'
  ];

  const tens = [
    '', '', 'Twenty', 'Thirty', 'Forty',
    'Fifty', 'Sixty', 'Seventy', 'Eighty',
    'Ninety'
  ];

  const convertHundreds = (n: number): string => {
    let result = '';

    if (n >= 100) {
      result += ones[Math.floor(n / 100)] + ' Hundred';
      n %= 100;

      if (n > 0) result += ' ';
    }

    if (n >= 20) {
      result += tens[Math.floor(n / 10)];
      n %= 10;

      if (n > 0) result += ' ' + ones[n];
    } else if (n > 0) {
      result += ones[n];
    }

    return result;
  };

  const units = [
    { value: 1000000000, name: 'Billion' },
    { value: 1000000, name: 'Million' },
    { value: 1000, name: 'Thousand' }
  ];

  let result = '';
  let remaining = Math.floor(num);

  for (const unit of units) {
    if (remaining >= unit.value) {
      const count = Math.floor(remaining / unit.value);

      result += convertHundreds(count) + ' ' + unit.name + ' ';
      remaining %= unit.value;
    }
  }

  if (remaining > 0) {
    result += convertHundreds(remaining);
  }

  return result.trim();
}

function amountToWordsDirham(amount: number): string {
  const safeAmount = Number.isFinite(amount) ? Math.abs(amount) : 0;
  const totalFils = Math.round(safeAmount * 100);

  const whole = Math.floor(totalFils / 100);
  const fils = totalFils % 100;

  let words = numberToEnglish(whole);

  words += whole === 1 ? ' Dirham' : ' Dirhams';

  if (fils > 0) {
    words += ' and ' + numberToEnglish(fils);
    words += fils === 1 ? ' Fil' : ' Fils';
  }

  return words + ' Only';
}

function makeVoucherNo(
  payment: ProjectPayment,
  mode: 'single' | 'full'
): string {
  const shortId = String(payment.id || '')
    .replace(/-/g, '')
    .slice(-6)
    .toUpperCase() || 'AUTO';

  const datePart = String(payment.payment_date || '')
    .replace(/-/g, '');

  return `${mode === 'full' ? 'SV' : 'RV'}-${datePart}-${shortId}`;
}

export default function PaymentReceiptVoucherModal({
  open,
  onClose,
  project,
  payment,
  payments = [],
  expenses: _expenses = [],
  onSavedToVault,
}: {
  open: boolean;
  onClose: () => void;
  project: Project;
  payment: ProjectPayment | null;
  payments?: ProjectPayment[];
  expenses?: ProjectExpense[];
  onSavedToVault?: () => void;
}) {
  const { user } = useAuth();

  const [mode, setMode] = useState<'single' | 'full'>('single');
  const [useLetterheadBg, setUseLetterheadBg] = useState(true);
  const [showStamp, setShowStamp] = useState(true);

  const [signScale, setSignScale] = useState(100);
  const [stampScale, setStampScale] = useState(100);

  const [signaturePos, setSignaturePos] = useState<Position>({
    x: 52,
    y: 77
  });

  const [stampPos, setStampPos] = useState<Position>({
    x: 75,
    y: 77
  });

  const [savingVault, setSavingVault] = useState(false);
  const [vaultDone, setVaultDone] = useState(false);
  const [vaultError, setVaultError] = useState('');

  const [headerImg, setHeaderImg] = useState<string>(
    () => localStorage.getItem(HEADER_KEY) || '/rv.jpeg'
  );

  const [signImg, setSignImg] = useState<string>(
    () => localStorage.getItem(SIGN_KEY) || ''
  );

  const [stampImg, setStampImg] = useState<string>(
    () => localStorage.getItem(STAMP_KEY) || ''
  );

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragData | null>(null);

  const [drawing, setDrawing] = useState(false);
  const [hasCanvasSig, setHasCanvasSig] = useState(false);

  useEffect(() => {
    setVaultDone(false);
    setVaultError('');
    setHasCanvasSig(false);

    const ctx = canvasRef.current?.getContext('2d');

    if (canvasRef.current && ctx) {
      ctx.clearRect(
        0,
        0,
        canvasRef.current.width,
        canvasRef.current.height
      );
    }
  }, [open, payment?.id, mode]);

  // Save uploaded images
  const saveAsset = (
    file: File,
    key: string,
    setter: (v: string) => void
  ) => {
    const reader = new FileReader();

    reader.onload = () => {
      const url = typeof reader.result === 'string'
        ? reader.result
        : '';

      setter(url);

      try {
        localStorage.setItem(key, url);
      } catch {
        // Ignore storage errors
      }
    };

    reader.readAsDataURL(file);
  };

  // Start dragging signature or stamp
  const startDrag = (
    e: React.PointerEvent<HTMLButtonElement>,
    type: DragType
  ) => {
    e.preventDefault();
    e.stopPropagation();

    const sheet = sheetRef.current;

    if (!sheet) return;

    const rect = sheet.getBoundingClientRect();
    const currentPosition =
      type === 'signature' ? signaturePos : stampPos;

    dragRef.current = {
      type,
      startX: e.clientX,
      startY: e.clientY,
      initialX: currentPosition.x,
      initialY: currentPosition.y,
      sheetWidth: rect.width,
      sheetHeight: rect.height
    };

    e.currentTarget.setPointerCapture(e.pointerId);
  };

  // Move the selected object freely
  const moveDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;

    if (!drag) return;

    const deltaX =
      ((e.clientX - drag.startX) / drag.sheetWidth) * 100;

    const deltaY =
      ((e.clientY - drag.startY) / drag.sheetHeight) * 100;

    const newPosition = {
      x: Math.max(0, Math.min(95, drag.initialX + deltaX)),
      y: Math.max(0, Math.min(95, drag.initialY + deltaY))
    };

    if (drag.type === 'signature') {
      setSignaturePos(newPosition);
    } else {
      setStampPos(newPosition);
    }
  };

  const endDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    dragRef.current = null;

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  // Signature drawing coordinates
  const getPt = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = canvasRef.current!;
    const r = c.getBoundingClientRect();

    return {
      x: ((e.clientX - r.left) / r.width) * c.width,
      y: ((e.clientY - r.top) / r.height) * c.height
    };
  };

  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = canvasRef.current;
    const ctx = c?.getContext('2d');

    if (!c || !ctx) return;

    c.setPointerCapture(e.pointerId);

    const pt = getPt(e);

    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);

    setDrawing(true);
    setHasCanvasSig(true);
  };

  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing || !canvasRef.current) return;

    const ctx = canvasRef.current.getContext('2d');

    if (!ctx) return;

    const pt = getPt(e);

    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  };

  const onUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing) return;

    setDrawing(false);

    if (canvasRef.current?.hasPointerCapture(e.pointerId)) {
      canvasRef.current.releasePointerCapture(e.pointerId);
    }
  };

  const clearSig = () => {
    const c = canvasRef.current;

    c?.getContext('2d')?.clearRect(0, 0, c.width, c.height);

    setHasCanvasSig(false);
    setSignImg('');

    localStorage.removeItem(SIGN_KEY);
  };

  const handleSaveToVault = async () => {
    setSavingVault(true);
    setVaultError('');

    try {
      const signatureDataUrl = (
        hasCanvasSig
          ? canvasRef.current?.toDataURL('image/png')
          : ''
      ) || signImg || null;

      const voucherNo = makeVoucherNo(payment!, mode);
      const currency = payment!.currency || project.currency || 'AED';
      const totalPayments = payments.reduce(
        (s, p) => s + Number(p.amount || 0),
        0
      );

      const displayAmount = mode === 'full'
        ? totalPayments
        : Number(payment!.amount) || 0;

      const { error } = await supabase
        .from('voucher_documents')
        .insert({
          voucher_no: voucherNo,
          voucher_type: mode === 'full' ? 'statement' : 'receipt',
          title: `${mode === 'full' ? 'Full Detail Receipt' : 'Receipt Voucher'} - ${project.name}`,
          party_name: project.client_name || 'Client',
          project_id: project.id,
          payment_id: payment!.id,
          amount: displayAmount,
          currency,
          payment_method: payment!.payment_method,
          reference_no: payment!.reference_no || '',
          voucher_date: payment!.payment_date,
          notes: mode === 'full'
            ? `Payments received: ${payments.length}, total ${currency} ${fmtNum(totalPayments)}`
            : payment!.notes || '',
          signature_data: signatureDataUrl,
          created_by: user?.id ?? null,
        });

      if (error) {
        setVaultError(`Vault save failed: ${error.message}`);
        return;
      }

      void logActivity({
        actor: user,
        module: 'payments',
        action: 'save_receipt_voucher',
        entityId: payment!.id,
        summary: `Saved ${mode} voucher ${voucherNo} to Vault`,
        meta: { voucher_no: voucherNo, mode },
      });

      setVaultDone(true);
      onSavedToVault?.();

    } catch (err) {
      setVaultError(
        err instanceof Error
          ? err.message
          : 'Unable to save voucher.'
      );
    } finally {
      setSavingVault(false);
    }
  };

  if (!open || !payment) return null;

  const voucherNo = makeVoucherNo(payment, mode);
  const currency = payment.currency || project.currency || 'AED';

  const totalPayments = payments.reduce(
    (s, p) => s + Number(p.amount || 0),
    0
  );

  const displayAmount = mode === 'full'
    ? totalPayments
    : Number(payment.amount) || 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm print:static print:bg-white print:p-0">

      <style>{`
        @media print {
          body * {
            visibility: hidden !important;
          }

          #rv-sheet,
          #rv-sheet * {
            visibility: visible !important;
          }

          #rv-sheet {
            position: fixed !important;
            inset: 0 !important;
            width: 210mm !important;
            height: 297mm !important;
            margin: 0 auto !important;
            box-shadow: none !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }

          .rv-drag-handle {
            display: none !important;
          }
        }

        .rv-drag-handle {
          touch-action: none;
          user-select: none;
          cursor: grab;
        }

        .rv-drag-handle:active {
          cursor: grabbing;
        }
      `}</style>

      <div className="w-full max-w-3xl max-h-[94vh] flex flex-col rounded-2xl border border-white/15 bg-slate-950 text-slate-100 shadow-2xl overflow-hidden print:max-h-none print:overflow-visible print:border-0">

        {/* TOP HEADER */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3 print:hidden">

          <div>
            <h3 className="text-sm font-bold">
              Receipt Voucher
            </h3>

            <p className="text-[11px] text-slate-400">
              {voucherNo}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">

            <div className="flex rounded-lg bg-white/10 p-0.5 text-xs">

              <button
                type="button"
                onClick={() => setMode('single')}
                className={`px-2.5 py-1 rounded-md ${
                  mode === 'single'
                    ? 'bg-amber-400 text-slate-950 font-semibold'
                    : 'text-slate-300'
                }`}
              >
                Single
              </button>

              <button
                type="button"
                onClick={() => setMode('full')}
                className={`px-2.5 py-1 rounded-md ${
                  mode === 'full'
                    ? 'bg-amber-400 text-slate-950 font-semibold'
                    : 'text-slate-300'
                }`}
              >
                Full Detail
              </button>

            </div>

            <Button
              size="sm"
              variant="secondary"
              icon={
                vaultDone
                  ? <CheckCircle2 size={14} />
                  : <BookmarkPlus size={14} />
              }
              onClick={handleSaveToVault}
              loading={savingVault}
              disabled={vaultDone}
            >
              {vaultDone ? 'Saved' : 'Save Vault'}
            </Button>

            <Button
              size="sm"
              icon={<Printer size={14} />}
              onClick={() => window.print()}
            >
              Print / PDF
            </Button>

            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <X size={16} />
            </button>

          </div>
        </div>

        {/* TOOLBAR */}
        <div className="flex flex-wrap items-center gap-2 border-b border-white/10 bg-white/[0.03] px-4 py-2 text-xs print:hidden">

          {/* HEADER BACKGROUND */}
          <label className="inline-flex items-center gap-1 cursor-pointer rounded-lg border border-white/15 px-2 py-1 hover:bg-white/10">

            <FileImage size={12} />
            Header/BG

            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];

                if (f) {
                  saveAsset(f, HEADER_KEY, setHeaderImg);
                }

                e.target.value = '';
              }}
            />
          </label>

          {/* TEMPLATE FIT */}
          <button
            type="button"
            onClick={() => setUseLetterheadBg((v) => !v)}
            className={`rounded-lg border px-2 py-1 ${
              useLetterheadBg
                ? 'border-amber-400/50 bg-amber-400/15 text-amber-200'
                : 'border-white/15 text-slate-300'
            }`}
          >
            {useLetterheadBg
              ? 'Template Fit: ON'
              : 'Template Fit: OFF'}
          </button>

          {/* SIGNATURE UPLOAD */}
          <label className="inline-flex items-center gap-1 cursor-pointer rounded-lg border border-white/15 px-2 py-1 hover:bg-white/10">

            <Upload size={12} />
            Signature

            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];

                if (f) {
                  setHasCanvasSig(false);
                  saveAsset(f, SIGN_KEY, setSignImg);
                }

                e.target.value = '';
              }}
            />
          </label>

          {/* STAMP UPLOAD */}
          <label className="inline-flex items-center gap-1 cursor-pointer rounded-lg border border-white/15 px-2 py-1 hover:bg-white/10">

            <Stamp size={12} />
            Stamp

            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];

                if (f) {
                  saveAsset(f, STAMP_KEY, setStampImg);
                  setShowStamp(true);
                }

                e.target.value = '';
              }}
            />
          </label>

          {/* STAMP VISIBILITY */}
          {stampImg && (
            <button
              type="button"
              onClick={() => setShowStamp((v) => !v)}
              className="rounded-lg border border-white/15 px-2 py-1 text-slate-300"
            >
              Stamp: {showStamp ? 'ON' : 'OFF'}
            </button>
          )}

          {/* SIGNATURE SIZE */}
          <div className="flex items-center gap-1.5 ml-auto">

            <PenTool size={12} className="text-slate-400" />

            <span className="text-slate-400">
              Sign:
            </span>

            <input
              type="range"
              min={50}
              max={160}
              value={signScale}
              onChange={(e) => setSignScale(Number(e.target.value))}
              className="w-16 accent-amber-400"
            />

            <span className="w-9 text-right text-slate-300">
              {signScale}%
            </span>

          </div>

          {/* STAMP SIZE */}
          <div className="flex items-center gap-1.5">

            <Stamp size={12} className="text-slate-400" />

            <span className="text-slate-400">
              Stamp:
            </span>

            <input
              type="range"
              min={50}
              max={160}
              value={stampScale}
              onChange={(e) => setStampScale(Number(e.target.value))}
              className="w-16 accent-amber-400"
            />

            <span className="w-9 text-right text-slate-300">
              {stampScale}%
            </span>

          </div>

        </div>

        {/* ERROR MESSAGE */}
        {vaultError && (
          <div className="mx-4 mt-2 rounded-lg bg-red-500/15 px-3 py-1.5 text-xs text-red-300 print:hidden">
            {vaultError}
          </div>
        )}

        {/* VOUCHER PREVIEW */}
        <div className="overflow-y-auto p-4 bg-slate-900 flex justify-center print:p-0 print:bg-white print:overflow-visible">

          <div
            id="rv-sheet"
            ref={sheetRef}
            className="relative w-full max-w-[595px] aspect-[1/1.414] bg-white text-slate-900 shadow-lg overflow-hidden select-none"
          >

            {/* RECEIPT BACKGROUND */}
            {useLetterheadBg && headerImg && (
              <img
                src={headerImg}
                alt="Letterhead"
                onError={() => setHeaderImg('/Letterhead.jpg')}
                className="pointer-events-none absolute inset-0 h-full w-full object-fill"
              />
            )}

            {/* DEFAULT HEADER */}
            {!useLetterheadBg && (
              <div className="relative z-10 flex items-center justify-between border-b-2 border-blue-600 px-8 pt-7 pb-3">

                <div>
                  <h2 className="text-xl font-extrabold text-blue-700">
                    {mode === 'full'
                      ? 'FULL PAYMENT STATEMENT'
                      : 'Received voucher'}
                  </h2>

                  <p className="text-xs text-slate-500">
                    {project.name}
                  </p>
                </div>

                <div className="text-right text-xs tabular-nums">
                  <p>
                    <b>Receipt no:</b> {voucherNo}
                  </p>

                  <p>
                    <b>Date:</b> {formatDate(payment.payment_date)}
                  </p>
                </div>

              </div>
            )}

            {/* MAIN RECEIPT CONTENT */}
            <div className="relative z-10 h-full w-full text-slate-900">

              {/* RECEIPT NUMBER AND DATE */}
              {useLetterheadBg && (
                <div className="absolute right-[7%] top-[33.5%] text-right text-[11px] leading-5 tabular-nums">

                  <p>
                    <span className="font-semibold">
                      Receipt no:
                    </span>{' '}
                    {voucherNo}
                  </p>

                  <p>
                    <span className="font-semibold">
                      Date:
                    </span>{' '}
                    {formatDate(payment.payment_date)}
                  </p>

                </div>
              )}

              {/* RECEIVED FROM */}
              <div className="absolute left-[6.5%] top-[33%] w-[42%]">

                <p className="text-[10px] font-bold text-slate-700">
                  Received From
                </p>

                <p className="text-xs font-extrabold text-slate-950 mt-0.5">
                  {project.client_name || 'Client'}
                </p>

                <p className="text-[10px] text-slate-600">
                  {cleanText(project.name)}
                  {project.location
                    ? ` · ${cleanText(project.location)}`
                    : ''}
                </p>

              </div>

              {/* FULL PAYMENT DETAILS */}
              {mode === 'full' ? (
                <>
                  <div className="absolute left-[6.5%] right-[6.5%] top-[42.5%] rounded-lg border border-slate-200 bg-white/95 p-2.5 text-[10px]">

                    <div className="flex items-center justify-between font-bold mb-1.5 border-b border-slate-200 pb-1">

                      <span className="text-slate-700">
                        Payments Received ({payments.length})
                      </span>

                      <span className="text-emerald-700 inline-flex items-center tabular-nums">
                        Total Received:
                        <DirhamSymbol />
                        {fmtNum(totalPayments)}
                      </span>

                    </div>

                    <div className="max-h-44 overflow-y-auto">

                      <table className="w-full text-left tabular-nums">

                        <thead>
                          <tr className="border-b text-slate-600">
                            <th className="py-0.5">Date</th>
                            <th className="py-0.5">Method</th>
                            <th className="py-0.5">Notes</th>
                            <th className="py-0.5 text-right">
                              Amount
                            </th>
                          </tr>
                        </thead>

                        <tbody>
                          {payments.map((p) => (
                            <tr
                              key={p.id}
                              className="border-b border-slate-100"
                            >
                              <td className="py-0.5">
                                {formatDate(p.payment_date)}
                              </td>

                              <td className="py-0.5">
                                {methodLabels[p.payment_method] ||
                                  p.payment_method}
                              </td>

                              <td className="py-0.5">
                                {p.notes || '—'}
                              </td>

                              <td className="py-0.5 text-right font-semibold whitespace-nowrap">
                                <DirhamSymbol />
                                {fmtNum(p.amount)}
                              </td>
                            </tr>
                          ))}
                        </tbody>

                      </table>
                    </div>
                  </div>

                  {/* FULL DETAIL AMOUNT IN WORDS */}
                  <div className="absolute left-[6.5%] top-[68%] w-[75%]">

                    <p className="text-[10px] font-bold text-slate-700">
                      Total Amount In Words
                    </p>

                    <p className="text-xs font-semibold text-slate-900 mt-0.5">
                      {amountToWordsDirham(displayAmount)}
                    </p>

                  </div>
                </>
              ) : (
                <>
                  {/* DESCRIPTION */}
                  <div className="absolute left-[6.5%] top-[43.5%] w-[36%]">

                    <p className="text-[10px] font-bold text-slate-700">
                      Description
                    </p>

                    <p className="text-[11px] text-slate-900 mt-1 leading-snug">
                      {payment.notes ||
                        `Payment received via ${
                          methodLabels[payment.payment_method] ||
                          payment.payment_method
                        }.`}
                    </p>

                  </div>

                  {/* RECEIVED METHOD */}
                  <div className="absolute left-[43.5%] top-[43.5%] w-[24%]">

                    <p className="text-[10px] font-bold text-slate-700">
                      Received
                    </p>

                    <p className="text-[10px] text-slate-600 mt-2.5">
                      For:{' '}
                      {methodLabels[payment.payment_method] ||
                        payment.payment_method}
                    </p>

                  </div>

                  {/* AMOUNT */}
                  <div className="right-[6.5%] top-[43.5%] w-[24%] absolute text-right tabular-nums">

                    <p className="text-sm font-extrabold text-slate-950 inline-flex items-center justify-end">

                      <DirhamSymbol />
                      {fmtNum(displayAmount)}

                    </p>

                    {payment.reference_no && (
                      <p className="text-[10px] text-slate-600">
                        Ref: {payment.reference_no}
                      </p>
                    )}

                  </div>

                  {/* AUTOMATIC AMOUNT IN WORDS */}
                  <div className="absolute left-[6.5%] top-[55.5%] w-[75%]">

                    <p className="text-[10px] font-bold text-slate-700">
                      Amount In Words
                    </p>

                    <p className="text-xs font-semibold text-slate-900 mt-0.5">
                      {amountToWordsDirham(displayAmount)}
                    </p>

                  </div>
                </>
              )}

              {/* ================================== */}
              {/* DRAGGABLE SIGNATURE */}
              {/* ================================== */}

              <div
                className="absolute z-20 flex flex-col items-center"
                style={{
                  left: `${signaturePos.x}%`,
                  top: `${signaturePos.y}%`,
                  width: '23%',
                  height: '13%',
                  transform: `scale(${signScale / 100})`,
                  transformOrigin: 'top left'
                }}
              >

                {/* SIGNATURE DRAG HANDLE */}
                <button
                  type="button"
                  className="rv-drag-handle absolute -top-5 right-0 z-50 rounded bg-blue-600 px-2 py-1 text-[9px] font-bold text-white shadow print:hidden"
                  title="Drag to move signature"
                  onPointerDown={(e) => startDrag(e, 'signature')}
                  onPointerMove={moveDrag}
                  onPointerUp={endDrag}
                  onPointerCancel={endDrag}
                >
                  <span className="inline-flex items-center gap-1">
                    <PenTool size={10} />
                    MOVE SIGN
                  </span>
                </button>

                {/* SIGNATURE IMAGE AND DRAWING */}
                <div className="relative h-full w-full flex items-center justify-center border-b border-slate-400">

                  {signImg && !hasCanvasSig && (
                    <img
                      src={signImg}
                      alt="Signature"
                      draggable={false}
                      className="pointer-events-none absolute inset-0 h-full w-full object-contain"
                    />
                  )}

                  <canvas
                    ref={canvasRef}
                    width={220}
                    height={90}
                    onPointerDown={onDown}
                    onPointerMove={onMove}
                    onPointerUp={onUp}
                    onPointerCancel={onUp}
                    className="relative z-10 w-full h-full touch-none cursor-crosshair"
                  />

                </div>

                {/* SIGNATURE LABEL */}
                <div className="mt-1 w-full text-center text-[10px] font-semibold text-slate-700">
                  Authorized Signatory
                </div>

                {/* CLEAR SIGN */}
                {(hasCanvasSig || signImg) && (
                  <button
                    type="button"
                    onClick={clearSig}
                    className="mt-1 inline-flex items-center gap-1 text-[9px] text-red-600 hover:underline print:hidden"
                  >
                    <Eraser size={10} />
                    Clear Sign
                  </button>
                )}

              </div>

              {/* ================================== */}
              {/* DRAGGABLE STAMP */}
              {/* ================================== */}

              {showStamp && stampImg && (
                <div
                  className="absolute z-20 flex items-center justify-center"
                  style={{
                    left: `${stampPos.x}%`,
                    top: `${stampPos.y}%`,
                    width: '18%',
                    height: '13%',
                    transform: `scale(${stampScale / 100})`,
                    transformOrigin: 'top left'
                  }}
                >

                  {/* STAMP IMAGE */}
                  <img
                    src={stampImg}
                    alt="Company Stamp"
                    draggable={false}
                    className="pointer-events-none h-full w-full object-contain opacity-90"
                  />

                  {/* STAMP DRAG HANDLE */}
                  <button
                    type="button"
                    className="rv-drag-handle absolute -top-5 right-0 z-50 rounded bg-pink-600 px-2 py-1 text-[9px] font-bold text-white shadow print:hidden"
                    title="Drag to move stamp"
                    onPointerDown={(e) => startDrag(e, 'stamp')}
                    onPointerMove={moveDrag}
                    onPointerUp={endDrag}
                    onPointerCancel={endDrag}
                  >
                    <span className="inline-flex items-center gap-1">
                      <Stamp size={10} />
                      MOVE STAMP
                    </span>
                  </button>

                </div>
              )}

            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
