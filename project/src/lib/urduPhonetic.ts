import { useCallback, useEffect, useState } from 'react';

/*
 * Phonetic typing for the RTL ("بالعربية") fields.
 *
 * Latin keystrokes are turned into script so a document can be written without
 * switching the operating system keyboard. Three modes are available, cycled by
 * the pill inside the field:
 *
 *   ur  Urdu phonetic   — Nastaliq orthography (ہ، ی، ک، ٹ، ڈ، ڑ)
 *   ar  Arabic phonetic — Arabic orthography (ه، ي، ك، ة، ى، ث، ذ)
 *   en  English direct  — nothing is converted; the field types plain Latin
 *
 * Only Latin characters are ever converted. Anything arriving from a native
 * Urdu or Arabic keyboard is already script and is passed straight through.
 */

export type TypingMode = 'ur' | 'ar' | 'en';

const STORAGE_KEY = 'urdu-phonetic-input';

const LATIN_LETTER = /^[A-Za-z']$/;

type Rule = [latin: string, script: string];

/* Shared digraphs. Urdu keeps its retroflex/aspirate series; Arabic drops the
   letters Arabic does not have (پ چ ٹ ڈ ڑ) in favour of the closest Arabic
   sound, which is what a reader of Arabic expects to see. */
const DIGRAPHS: Rule[] = [
  ['kh', 'خ'],
  ['gh', 'غ'],
  ['ch', 'چ'],
  ['sh', 'ش'],
  ['th', 'ث'],
  ['ph', 'ف'],
  ['bh', 'ب'],
  ['dh', 'ذ'],
  ['jh', 'ج'],
  ['rh', 'ر'],
  ['aa', 'ا'],
  ['ee', 'ي'],
  ['ii', 'ي'],
  ['oo', 'و'],
  ['uu', 'و'],
  ['au', 'و'],
  ['ai', 'ي'],
  ['ay', 'ي'],
  ['ei', 'ي'],
  ['tt', 'ت'],
  ['dd', 'د'],
  ['rr', 'ر'],
  ['ss', 'س'],
  ['ll', 'ل'],
  ['mm', 'م'],
  ['nn', 'ن'],
  ['zz', 'ز'],
];

/* Single letters, written in each script's own orthography. */
const URDU_LETTERS: Rule[] = [
  ['a', 'ا'],
  ['b', 'ب'],
  ['c', 'ک'],
  ['d', 'د'],
  ['e', 'ی'],
  ['f', 'ف'],
  ['g', 'گ'],
  ['h', 'ہ'],
  ['i', 'ی'],
  ['j', 'ج'],
  ['k', 'ک'],
  ['l', 'ل'],
  ['m', 'م'],
  ['n', 'ن'],
  ['o', 'و'],
  ['p', 'پ'],
  ['q', 'ق'],
  ['r', 'ر'],
  ['s', 'س'],
  ['t', 'ت'],
  ['u', 'ا'],
  ['v', 'و'],
  ['w', 'و'],
  ['x', 'کس'],
  ['y', 'ی'],
  ['z', 'ز'],
];

const ARABIC_LETTERS: Rule[] = [
  ['a', 'ا'],
  ['b', 'ب'],
  ['c', 'ك'],
  ['d', 'د'],
  ['e', 'ي'],
  ['f', 'ف'],
  ['g', 'ج'],
  ['h', 'ه'],
  ['i', 'ي'],
  ['j', 'ج'],
  ['k', 'ك'],
  ['l', 'ل'],
  ['m', 'م'],
  ['n', 'ن'],
  ['o', 'و'],
  ['p', 'ب'],
  ['q', 'ق'],
  ['r', 'ر'],
  ['s', 'س'],
  ['t', 'ت'],
  ['u', 'و'],
  ['v', 'ف'],
  ['w', 'و'],
  ['x', 'كس'],
  ['y', 'ي'],
  ['z', 'ز'],
];

/* Whole words that letter-by-letter spelling would get wrong. */
const URDU_WORDS: Record<string, string> = {
  aap: 'آپ',
  ap: 'آپ',
  apka: 'آپ کا',
  apki: 'آپ کی',
  apke: 'آپ کے',
  hum: 'ہم',
  humara: 'ہمارا',
  tum: 'تم',
  tumhara: 'تمہارا',
  hai: 'ہے',
  hain: 'ہیں',
  he: 'ہے',
  aur: 'اور',
  or: 'اور',
  ka: 'کا',
  ki: 'کی',
  ke: 'کے',
  ko: 'کو',
  mein: 'میں',
  main: 'میں',
  mai: 'میں',
  se: 'سے',
  par: 'پر',
  per: 'پر',
  yeh: 'یہ',
  ye: 'یہ',
  woh: 'وہ',
  wo: 'وہ',
  nahi: 'نہیں',
  nahin: 'نہیں',
  kya: 'کیا',
  kuch: 'کچھ',
  sab: 'سب',
  bhi: 'بھی',
  ab: 'اب',
  ek: 'ایک',
  do: 'دو',
  din: 'دن',
  raat: 'رات',
  kaam: 'کام',
  kam: 'کم',
  zyada: 'زیادہ',
  theek: 'ٹھیک',
  achha: 'اچھا',
  acha: 'اچھا',
  bura: 'برا',
  naya: 'نیا',
  purana: 'پرانا',
  jaldi: 'جلدی',
  der: 'دیر',
  zaroor: 'ضرور',
  zaruri: 'ضروری',
  mumkin: 'ممکن',
  namak: 'نمک',
  paisa: 'پیسہ',
  paisay: 'پیسے',
  paise: 'پیسے',
  rupay: 'روپے',
  rate: 'ریٹ',
  total: 'ٹوٹل',
  amount: 'رقم',
  quantity: 'مقدار',
  quality: 'معیار',
  date: 'تاریخ',
  time: 'وقت',
  payment: 'ادائیگی',
  advance: 'ایڈوانس',
  balance: 'بقایا',
  bill: 'بل',
  invoice: 'انوائس',
  quotation: 'کوٹیشن',
  agreement: 'معاہدہ',
  contract: 'کنٹریکٹ',
  project: 'پراجیکٹ',
  client: 'کلائنٹ',
  customer: 'کسٹمر',
  supplier: 'سپلائر',
  company: 'کمپنی',
  address: 'ایڈریس',
  material: 'میٹریل',
  labour: 'لیبر',
  labor: 'لیبر',
  work: 'کام',
  site: 'سائٹ',
  plot: 'پلاٹ',
  villa: 'ولا',
  building: 'عمارت',
  room: 'کمرہ',
  door: 'دروازہ',
  window: 'کھڑکی',
  floor: 'فرش',
  roof: 'چھت',
  kitchen: 'کچن',
  garden: 'باغ',
  steel: 'سٹیل',
  cement: 'سیمنٹ',
  sand: 'ریت',
  brick: 'اینٹ',
  plaster: 'پلستر',
  paint: 'پینٹ',
  vehicle: 'گاڑی',
  driver: 'ڈرائیور',
  petrol: 'پٹرول',
  salary: 'تنخواہ',
  delivery: 'ڈیلیوری',
  description: 'تفصیل',
  remarks: 'ریمارکس',
  section: 'سیکشن',
  item: 'آئٹم',
  terms: 'شرائط',
  condition: 'شرط',
  signature: 'دستخط',
  stamp: 'مہر',
  thanks: 'شکریہ',
  thank: 'شکریہ',
  shukriya: 'شکریہ',
  salam: 'سلام',
  assalam: 'السلام',
  alaikum: 'علیکم',
  mubarak: 'مبارک',
  allah: 'اللہ',
  khan: 'خان',
  ali: 'علی',
  ahmed: 'احمد',
  ahmad: 'احمد',
  muhammad: 'محمد',
  mohammad: 'محمد',
  hussain: 'حسین',
  rashid: 'راشد',
  abdullah: 'عبداللہ',
  dubai: 'دبئی',
  sharjah: 'شارجہ',
  koi: 'کوئی',
  ho: 'ہو',
  hoga: 'ہوگا',
  kar: 'کر',
  karna: 'کرنا',
  karo: 'کرو',
  kiya: 'کیا',
  gaya: 'گیا',
  raha: 'رہا',
  rahe: 'رہے',
  tha: 'تھا',
  thi: 'تھی',
  the: 'تھے',
  hoon: 'ہوں',
  hun: 'ہوں',
  saal: 'سال',
  mahina: 'مہینہ',
  hafte: 'ہفتے',
  gari: 'گاڑی',
  sakta: 'سکتا',
  chahiye: 'چاہیے',
  lena: 'لینا',
  dena: 'دینا',
  diya: 'دیا',
  liya: 'لیا',
  wala: 'والا',
  wali: 'والی',
  mujhe: 'مجھے',
  tumhe: 'تمہیں',
  unhe: 'انہیں',
  uska: 'اس کا',
  uski: 'اس کی',
  iske: 'اس کے',
  hamara: 'ہمارا',
  hamari: 'ہماری',
  hamare: 'ہمارے',
  apna: 'اپنا',
  apni: 'اپنی',
  apne: 'اپنے',
  abdul: 'عبدل',
  abdur: 'عبدالر',
  rahman: 'رحمٰن',
  raheem: 'رحیم',
  karim: 'کریم',
  yousaf: 'یوسف',
  yusuf: 'یوسف',
  bilal: 'بلال',
  usman: 'عثمان',
  umar: 'عمر',
  omar: 'عمر',
  saeed: 'سعید',
  saad: 'سعد',
  fatima: 'فاطمہ',
  ayesha: 'عائشہ',
  zainab: 'زینب',
  mariam: 'مریم',
  maryam: 'مریم',
  noor: 'نور',
  nadeem: 'ندیم',
  tariq: 'طارق',
  imran: 'عمران',
  adnan: 'عدنان',
  faisal: 'فیصل',
  salman: 'سلمان',
  javed: 'جاوید',
  iqbal: 'اقبال',
  mahmood: 'محمود',
  mehmood: 'محمود',
  aslam: 'اسلم',
  akram: 'اکرم',
  anwar: 'انور',
  asif: 'آصف',
  shahid: 'شاہد',
  waseem: 'وسیم',
  naseem: 'نسیم',
  riaz: 'ریاض',
  nawaz: 'نواز',
  raza: 'رضا',
  mirza: 'مرزا',
  sheikh: 'شیخ',
  shaikh: 'شیخ',
  malik: 'ملک',
  chaudhry: 'چوہدری',
  chaudhary: 'چوہدری',
};

/*
 * Arabic words a document actually needs: names, places, greetings and the
 * everyday document nouns. Values are real Arabic words, so typing "muhammad"
 * or "company" produces script a reader recognises rather than a phonetic
 * approximation.
 */
const ARABIC_WORDS: Record<string, string> = {
  allah: 'الله',
  bismillah: 'بسم الله',
  alhamdulillah: 'الحمد لله',
  inshallah: 'إن شاء الله',
  mashallah: 'ما شاء الله',
  muhammad: 'محمد',
  mohammad: 'محمد',
  ahmad: 'أحمد',
  ahmed: 'أحمد',
  ali: 'علي',
  khan: 'خان',
  hassan: 'حسن',
  hussain: 'حسين',
  hussein: 'حسين',
  omar: 'عمر',
  umar: 'عمر',
  usman: 'عثمان',
  othman: 'عثمان',
  khalid: 'خالد',
  saeed: 'سعيد',
  saad: 'سعد',
  salem: 'سالم',
  salim: 'سليم',
  nasser: 'ناصر',
  rashid: 'راشد',
  abdullah: 'عبد الله',
  abdul: 'عبد',
  rahman: 'الرحمن',
  raheem: 'رحيم',
  aziz: 'عزيز',
  karim: 'كريم',
  majid: 'ماجد',
  faisal: 'فيصل',
  sultan: 'سلطان',
  hamdan: 'حمدان',
  mansour: 'منصور',
  mariam: 'مريم',
  maryam: 'مريم',
  fatima: 'فاطمة',
  aisha: 'عائشة',
  ayesha: 'عائشة',
  noor: 'نور',
  noura: 'نورة',
  layla: 'ليلى',
  salma: 'سلمى',
  huda: 'هدى',
  amal: 'أمل',
  zainab: 'زينب',
  jameela: 'جميلة',
  samira: 'سميرة',
  dubai: 'دبي',
  sharjah: 'شارجه',
  abudhabi: 'أبوظبي',
  ajman: 'عجمان',
  doha: 'الدوحة',
  riyadh: 'الرياض',
  jeddah: 'جدة',
  makkah: 'مكة',
  madinah: 'المدينة',
  shukran: 'شكرا',
  ahlan: 'أهلا',
  marhaba: 'مرحبا',
  salam: 'سلام',
  assalam: 'السلام',
  alaikum: 'عليكم',
  mubarak: 'مبارك',
  company: 'شركة',
  client: 'عميل',
  customer: 'عميل',
  supplier: 'مورد',
  project: 'مشروع',
  invoice: 'فاتورة',
  quotation: 'عرض سعر',
  contract: 'عقد',
  agreement: 'اتفاقية',
  price: 'سعر',
  total: 'المجموع',
  amount: 'مبلغ',
  payment: 'دفعة',
  advance: 'مقدم',
  balance: 'رصيد',
  date: 'تاريخ',
  quantity: 'كمية',
  description: 'وصف',
  address: 'عنوان',
  phone: 'هاتف',
  email: 'بريد',
  name: 'اسم',
  number: 'رقم',
  terms: 'شروط',
  signature: 'توقيع',
  stamp: 'ختم',
  work: 'عمل',
  material: 'مواد',
  materials: 'مواد',
  labour: 'عمال',
  labor: 'عمال',
  site: 'موقع',
  building: 'مبنى',
  villa: 'فيلا',
  room: 'غرفة',
  door: 'باب',
  window: 'نافذة',
  floor: 'أرضية',
  kitchen: 'مطبخ',
  garden: 'حديقة',
  delivery: 'تسليم',
  day: 'يوم',
  month: 'شهر',
  year: 'سنة',
  week: 'أسبوع',
  today: 'اليوم',
  tomorrow: 'غدا',
  meter: 'متر',
  square: 'مربع',
};

const SORTED_URDU = [...DIGRAPHS, ...URDU_LETTERS].sort((a, b) => b[0].length - a[0].length);
const SORTED_ARABIC = [...DIGRAPHS, ...ARABIC_LETTERS].sort((a, b) => b[0].length - a[0].length);

const MODE_RULES: Record<'ur' | 'ar', { sorted: Rule[]; words: Record<string, string>; madda: string }> = {
  ur: { sorted: SORTED_URDU, words: URDU_WORDS, madda: 'آ' },
  ar: { sorted: SORTED_ARABIC, words: ARABIC_WORDS, madda: 'آ' },
};

function mapLetters(latin: string, script: 'ur' | 'ar'): string {
  const { sorted, madda } = MODE_RULES[script];
  let out = '';
  let index = 0;
  while (index < latin.length) {
    let matched = false;
    for (const [source, value] of sorted) {
      if (source.length <= latin.length - index && latin.startsWith(source, index)) {
        /* Word-initial "aa" carries the madda (آپ); elsewhere it is a plain
           alif, as in باپ. */
        out += source === 'aa' && index === 0 ? madda : value;
        index += source.length;
        matched = true;
        break;
      }
    }
    if (!matched) {
      out += latin[index];
      index += 1;
    }
  }
  return out;
}

export function isLatinLetter(key: string): boolean {
  return LATIN_LETTER.test(key);
}

export function transliterateWord(word: string, script: 'ur' | 'ar'): string {
  if (!word) return '';
  const latin = word.toLowerCase();
  return MODE_RULES[script].words[latin] ?? mapLetters(latin, script);
}

export function transliterateText(text: string, script: 'ur' | 'ar'): string {
  return text.replace(/[A-Za-z']+/g, (word) => transliterateWord(word, script));
}

export type WordBuffer = { latin: string; urdu: string; script: 'ur' | 'ar' } | null;

export type PhoneticStep = {
  /** The script text the typed word now spells. */
  urdu: string;
  /** How many characters before the caret it replaces. */
  replaceLength: number;
};

type KeyLike = {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  preventDefault(): void;
};

/*
 * Works out what one Latin keystroke should become. The word typed so far is
 * remembered in the buffer and re-transliterated on every key, so digraphs
 * (kh, sh, ch) and the word lists resolve as the word is finished. Any other
 * key ends the word, which is what lets a space or a full stop break it up.
 * Returns null when the keystroke is not ours to handle.
 */
export function phoneticStep(
  event: KeyLike,
  text: string,
  caret: number,
  buffer: { current: WordBuffer },
  script: 'ur' | 'ar',
): PhoneticStep | null {
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  if (!isLatinLetter(event.key)) {
    buffer.current = null;
    return null;
  }

  const previous = buffer.current;
  /* A word only continues while the buffer was built in the same script; the
     pill can be switched mid-word. */
  const inProgress =
    previous &&
    previous.script === script &&
    caret >= previous.urdu.length &&
    text.slice(caret - previous.urdu.length, caret) === previous.urdu
      ? previous
      : { latin: '', urdu: '', script };

  const latin = inProgress.latin + event.key.toLowerCase();
  const urdu = transliterateWord(latin, script);
  buffer.current = { latin, urdu, script };
  return { urdu, replaceLength: inProgress.urdu.length };
}

/* The same step, applied to a plain input's value: returns the new text and
   where the caret belongs, or null when the keystroke is not ours. */
export function phoneticInputValue(
  event: KeyLike,
  value: string,
  caret: number,
  buffer: { current: WordBuffer },
  script: 'ur' | 'ar',
): { value: string; caret: number } | null {
  const step = phoneticStep(event, value, caret, buffer, script);
  if (!step) return null;
  const from = caret - step.replaceLength;
  return { value: value.slice(0, from) + step.urdu + value.slice(caret), caret: from + step.urdu.length };
}

export function resetPhoneticWord(buffer: { current: WordBuffer }): void {
  buffer.current = null;
}

/* ------------------------------------------------------------------
   Preference: one mode for every RTL field in the document, kept in
   storage so it survives a reload. Defaults to Urdu phonetic typing.
   ------------------------------------------------------------------ */
const listeners = new Set<(mode: TypingMode) => void>();

function normaliseMode(value: string | null): TypingMode {
  return value === 'ar' || value === 'en' ? value : 'ur';
}

export function readTypingMode(): TypingMode {
  try {
    return normaliseMode(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return 'ur';
  }
}

function publish(mode: TypingMode) {
  try {
    window.localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    /* storage unavailable — the mode still applies for this session */
  }
  listeners.forEach((listener) => listener(mode));
}

export function useTypingMode() {
  const [mode, setMode] = useState<TypingMode>(readTypingMode);

  useEffect(() => {
    const listener = (next: TypingMode) => setMode(next);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  const set = useCallback((next: TypingMode) => publish(next), []);

  const cycleMode = useCallback(() => {
    const current = readTypingMode();
    const next: TypingMode = current === 'ur' ? 'ar' : current === 'ar' ? 'en' : 'ur';
    publish(next);
  }, []);

  return { mode, setMode: set, cycleMode };
}
