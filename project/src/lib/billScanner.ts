export type ScannedBillData = {
  payee?: string;
  amount?: string;
  referenceNo?: string;
  date?: string;
  notes?: string;
  rawText?: string;
};

function toIsoDate(raw: string): string | undefined {
  const cleaned = raw.trim();
  const ymd = cleaned.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
  if (ymd) {
    return `${ymd[1]}-${ymd[2].padStart(2, '0')}-${ymd[3].padStart(2, '0')}`;
  }
  const dmy = cleaned.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (dmy) {
    const day = dmy[1].padStart(2, '0');
    const month = dmy[2].padStart(2, '0');
    const year = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    return `${year}-${month}-${day}`;
  }
  return undefined;
}

function parseBillText(text: string): ScannedBillData {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // 1. Invoice / Bill / Receipt / Reference Number
  let referenceNo: string | undefined;
  for (const line of lines) {
    const invMatch = line.match(
      /(?:tax\s*invoice|invoice|inv|bill|receipt|ref|reference|voucher)\s*(?:no\.?|num|number|#|:)?\s*([A-Z0-9/-]{3,25})/i,
    );
    if (invMatch?.[1]) {
      referenceNo = invMatch[1].trim();
      break;
    }
  }

  // 2. Date
  let date: string | undefined;
  for (const line of lines) {
    const dateMatch = line.match(/\b(\d{1,4}[/-]\d{1,2}[/-]\d{1,4})\b/);
    if (dateMatch?.[1]) {
      const parsed = toIsoDate(dateMatch[1]);
      if (parsed) {
        date = parsed;
        break;
      }
    }
  }

  // 3. Amount (Grand Total / Total / AED / decimal total)
  let amount: string | undefined;
  const priorityPatterns = [
    /(?:grand\s*total|total\s*amount|total\s*incl\.?\s*vat|total|net\s*total|amount\s*due|payable)[^\d]{0,18}(\d[\d,]*\.?\d{0,2})/i,
    /(?:aed|sar|usd|dhs)[^\d]{0,12}(\d[\d,]*\.?\d{0,2})/i,
    /(\d[\d,]*\.\d{2})\s*(?:aed|sar|usd|dhs)?/i,
  ];

  for (const pattern of priorityPatterns) {
    for (const line of [...lines].reverse()) {
      const match = line.match(pattern);
      if (match?.[1]) {
        const num = Number(match[1].replace(/,/g, ''));
        if (!Number.isNaN(num) && num > 0 && num < 10_000_000) {
          amount = String(num);
          break;
        }
      }
    }
    if (amount) break;
  }

  // 4. Bill / Vendor / Payee name
  const payee = lines.find(
    (line) =>
      line.length >= 3 &&
      line.length <= 60 &&
      !/^(tax\s*invoice|invoice|receipt|bill|date|total|subtotal|vat)/i.test(line) &&
      !/^\d+([.,/ -]\d+)*$/.test(line),
  );

  return {
    payee,
    amount,
    referenceNo,
    date,
    notes: lines.slice(0, 2).join(' · ') || undefined,
    rawText: text,
  };
}

async function runOcrIfAvailable(file: File): Promise<string> {
  try {
    const mod = await import(/* @vite-ignore */ 'tesseract.js');
    if (typeof mod?.recognize === 'function') {
      const result = await mod.recognize(file, 'eng');
      return result?.data?.text || '';
    }
  } catch {
    // Fallback if tesseract.js is not installed
  }
  return '';
}

export async function scanBillFile(file: File): Promise<ScannedBillData> {
  const ocrText = file.type.startsWith('image/') ? await runOcrIfAvailable(file) : '';
  const baseName = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
  const combinedSource = [ocrText, baseName].filter(Boolean).join('\n');
  const parsed = parseBillText(combinedSource);

  return {
    ...parsed,
    payee: parsed.payee || baseName || undefined,
  };
}