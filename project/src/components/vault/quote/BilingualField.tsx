import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { Field } from '@/components/ui/FormField';
import PhoneticToggle from '@/components/vault/quote/PhoneticToggle';
import RichTextEditor from '@/components/vault/quote/RichTextEditor';
import {
  phoneticInputValue,
  resetPhoneticWord,
  transliterateText,
  useTypingMode,
  type TypingMode,
  type WordBuffer,
} from '@/lib/urduPhonetic';
import type { Bi } from '@/lib/quoteDocument';

type Props = {
  label: string;
  value: Bi;
  onChange: (value: Bi) => void;
  multiline?: boolean;
  className?: string;
};

function stripHtml(input: string): string {
  return input
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function polishFormalArabic(raw: string): string {
  return raw
    .replace(/\s+/g, ' ')
    .replace(/\s+([،.؛:])/g, '$1')
    .replace(/مقاولات عامة/g, 'المقاولات العامة')
    .replace(/صيانة عامة/g, 'الصيانة العامة')
    .replace(/ذ\.م\.م/g, 'ذ.م.م.')
    .trim();
}

async function translateViaGoogle(plain: string): Promise<string> {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=ar&dt=t&q=${encodeURIComponent(plain)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('Google translate failed');
  const data = await res.json();
  const segments = Array.isArray(data?.[0]) ? data[0] : [];
  const joined = segments
    .map((item: unknown) => (Array.isArray(item) && typeof item[0] === 'string' ? item[0] : ''))
    .join('')
    .trim();
  return joined ? polishFormalArabic(joined) : '';
}

async function translateViaMyMemory(plain: string): Promise<string> {
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(plain)}&langpair=en|ar`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('MyMemory failed');
  const data = await res.json();
  const translated = typeof data?.responseData?.translatedText === 'string' ? data.responseData.translatedText : '';
  if (!translated || /MYMEMORY WARNING|QUERY LENGTH LIMIT|INVALID LANGUAGE PAIR/i.test(translated)) {
    return '';
  }
  return polishFormalArabic(translated);
}

async function translateToFormalArabic(englishText: string): Promise<string> {
  const plain = stripHtml(englishText);
  if (!plain) return '';

  try {
    const gResult = await translateViaGoogle(plain);
    if (gResult) return gResult;
  } catch {
    // Fallback to MyMemory
  }

  try {
    const mmResult = await translateViaMyMemory(plain);
    if (mmResult) return mmResult;
  } catch {
    // Both failed
  }

  return '';
}

export default function BilingualField({ label, value, onChange, multiline = false, className = 'sm:col-span-2' }: Props) {
  const { mode, cycleMode } = useTypingMode();
  const [forceArMode, setForceArMode] = useState(false);
  const enRef = useRef<HTMLTextAreaElement>(null);
  const urRef = useRef<HTMLTextAreaElement>(null);

  const valueRef = useRef<Bi>(value);
  valueRef.current = value;

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  /* Arabic that arrives with the document (saved AR or user edits) is locked
     against auto-translation; the lock lifts only when the user clears AR. */
  const manualOverrideRef = useRef<boolean>(value.ar.trim() !== '');
  const lastAutoArRef = useRef<string>(value.ar.trim());
  const lastTranslatedPlainRef = useRef<string>('');

  const fit = () => {
    const en = enRef.current;
    const ur = urRef.current;
    if (!en || !ur) return;
    en.style.height = 'auto';
    ur.style.height = 'auto';
    const height = Math.max(en.scrollHeight, ur.scrollHeight);
    en.style.height = `${height}px`;
    ur.style.height = `${height}px`;
  };

  useEffect(fit);

  useEffect(() => {
    const plainEn = stripHtml(value.en);
    if (!plainEn) {
      lastTranslatedPlainRef.current = '';
      return;
    }

    if (manualOverrideRef.current) return;
    if (plainEn === lastTranslatedPlainRef.current) return;

    const timer = window.setTimeout(async () => {
      const currentPlain = stripHtml(valueRef.current.en);
      if (!currentPlain || currentPlain !== plainEn || manualOverrideRef.current) return;

      const arabic = await translateToFormalArabic(valueRef.current.en);
      if (!arabic) return;

      const latest = valueRef.current;
      if (stripHtml(latest.en) !== currentPlain || manualOverrideRef.current) return;

      lastTranslatedPlainRef.current = currentPlain;
      lastAutoArRef.current = arabic.trim();
      setForceArMode(true);
      onChangeRef.current({ ...latest, ar: arabic });
    }, 550);

    return () => window.clearTimeout(timer);
  }, [value.en]);

  const handleEnglishChange = (en: string) => {
    if (!stripHtml(en)) {
      lastTranslatedPlainRef.current = '';
    }
    onChangeRef.current({ ...valueRef.current, en });
  };

  const handleArabicChange = (ar: string) => {
    const trimmed = ar.trim();
    if (trimmed && trimmed !== lastAutoArRef.current) {
      manualOverrideRef.current = true;
    } else if (!trimmed) {
      manualOverrideRef.current = false;
    }
    onChangeRef.current({ ...valueRef.current, ar });
  };

  const effectiveMode: TypingMode = forceArMode && mode === 'en' ? 'ar' : mode;

  return (
    <Field label={label} className={className}>
      <div dir="ltr" className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <EnglishControl
          ref={enRef}
          multiline={multiline}
          value={value.en}
          onChange={handleEnglishChange}
          onFit={fit}
        />
        <UrduControl
          ref={urRef}
          multiline={multiline}
          mode={effectiveMode}
          onCycleMode={() => {
            setForceArMode(false);
            cycleMode();
          }}
          value={value.ar}
          onChange={handleArabicChange}
          onFit={fit}
        />
      </div>
    </Field>
  );
}

type ControlProps = {
  multiline: boolean;
  value: string;
  onChange: (value: string) => void;
  onFit: () => void;
  ref?: RefObject<HTMLTextAreaElement>;
};

function EnglishControl({ ref, multiline, value, onChange, onFit }: ControlProps) {
  const lockDirection = () => {
    const el = ref?.current;
    if (!el) return;
    el.dir = 'ltr';
    el.lang = 'en';
    el.style.textAlign = 'left';
  };

  if (multiline) {
    return <RichTextEditor lang="en" placeholder="In English" value={value} onChange={onChange} />;
  }

  return (
    <textarea
      ref={ref}
      dir="ltr"
      lang="en"
      rows={1}
      placeholder="In English"
      value={value}
      onFocus={lockDirection}
      onChange={(e) => {
        onChange(e.target.value);
        onFit();
      }}
      className="bilingual-line field-glass w-full resize-none text-left"
      style={{ textAlign: 'left' }}
    />
  );
}

type UrduControlProps = ControlProps & {
  mode: TypingMode;
  onCycleMode: () => void;
};

function UrduControl({ ref, multiline, value, onChange, mode, onCycleMode, onFit }: UrduControlProps) {
  const buffer = useRef<WordBuffer>(null);
  const caret = useRef<number | null>(null);

  useEffect(() => {
    const el = ref?.current;
    if (!el || caret.current === null) return;
    el.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  }, [value, ref]);

  const lockDirection = () => {
    const el = ref?.current;
    if (!el) return;
    el.dir = 'rtl';
    el.lang = mode === 'en' ? 'en' : mode === 'ar' ? 'ar' : 'ur';
    el.style.textAlign = 'right';
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const el = event.currentTarget;
    if (mode === 'en' || el.selectionStart !== el.selectionEnd) {
      resetPhoneticWord(buffer);
      return;
    }
    const next = phoneticInputValue(event, el.value, el.selectionStart ?? el.value.length, buffer, mode);
    if (!next) return;
    event.preventDefault();
    caret.current = next.caret;
    onChange(next.value);
    onFit();
  };

  const onPaste = (event: React.ClipboardEvent<HTMLTextAreaElement>) => {
    if (mode === 'en') return;
    const el = event.currentTarget;
    const pasted = event.clipboardData.getData('text');
    if (!pasted || !/[A-Za-z]/.test(pasted)) return;
    event.preventDefault();
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? start;
    const converted = transliterateText(pasted, mode);
    caret.current = start + converted.length;
    onChange(el.value.slice(0, start) + converted + el.value.slice(end));
    onFit();
  };

  if (multiline) {
    return (
      <RichTextEditor
        lang="ar"
        placeholder="بالعربية"
        value={value}
        onChange={onChange}
        typingMode={mode}
        onCycleMode={onCycleMode}
      />
    );
  }

  return (
    <div className="relative">
      <textarea
        ref={ref}
        dir="rtl"
        lang={mode === 'en' ? 'en' : mode === 'ar' ? 'ar' : 'ur'}
        rows={1}
        placeholder="بالعربية"
        value={value}
        onFocus={lockDirection}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        onChange={(e) => {
          onChange(e.target.value);
          onFit();
        }}
        className={`bilingual-line urdu-text-inline field-glass w-full resize-none pl-12 pr-3.5 text-right ${
          mode === 'en' ? 'text-latin' : mode === 'ar' ? 'arabic-text' : 'urdu-text'
        }`}
        style={{ textAlign: 'right' }}
      />
      <PhoneticToggle mode={mode} onCycle={onCycleMode} className="absolute left-2 top-1/2 -translate-y-1/2" />
    </div>
  );
}