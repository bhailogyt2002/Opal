import { useEffect, useLayoutEffect, useRef, type ClipboardEvent, type KeyboardEvent, type MouseEvent } from 'react';
import { Bold, Highlighter, Italic, Underline } from 'lucide-react';
import PhoneticToggle from '@/components/vault/quote/PhoneticToggle';
import { RICH_HIGHLIGHTS, RICH_SIZES, richIsEmpty } from '@/lib/richText';
import { phoneticStep, resetPhoneticWord, transliterateText, type TypingMode, type WordBuffer } from '@/lib/urduPhonetic';

type Props = {
  lang: 'en' | 'ar';
  value: string;
  placeholder: string;
  onChange: (html: string) => void;
  typingMode?: TypingMode;
  onCycleMode?: () => void;
};

type InlineProp = 'fontSize' | 'backgroundColor';

const iconButton =
  'inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-white/15 hover:text-white';
const textButton =
  'inline-flex h-8 items-center rounded-lg px-2 text-xs font-medium text-slate-400 transition-colors hover:bg-white/15 hover:text-white';

const keepSelection = (event: MouseEvent<HTMLButtonElement>) => event.preventDefault();

function wrapRange(range: Range, prop: InlineProp, cssValue: string | null): Range {
  const fragment = range.extractContents();
  fragment.querySelectorAll<HTMLElement>('span').forEach((span) => {
    span.style[prop] = '';
  });
  const next = document.createRange();
  if (cssValue) {
    const span = document.createElement('span');
    span.style[prop] = cssValue;
    span.appendChild(fragment);
    range.insertNode(span);
    next.selectNodeContents(span);
    return next;
  }
  const first = fragment.firstChild;
  const last = fragment.lastChild;
  range.insertNode(fragment);
  if (first && last) {
    next.setStartBefore(first);
    next.setEndAfter(last);
  }
  return next;
}

/* The caret position inside a contenteditable, measured from the start of its
   text. The panel's formatting buttons use spans, so an offset that ignores
   the markup is what the phonetic word buffer can match against. */
function caretOffset(el: HTMLElement): number | null {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || !selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  if (!el.contains(range.startContainer)) return null;
  const before = range.cloneRange();
  before.selectNodeContents(el);
  before.setEnd(range.startContainer, range.startOffset);
  return before.toString().length;
}

/* Selects a run of plain text inside the editor, so the phonetic engine can
   overwrite the word it is still building. */
function selectTextRange(el: HTMLElement, start: number, end: number): boolean {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let offset = 0;
  let startNode: Text | null = null;
  let startOffset = 0;
  let endNode: Text | null = null;
  let endOffset = 0;
  let node = walker.nextNode() as Text | null;
  while (node) {
    const length = node.data.length;
    if (startNode === null && offset + length >= start) {
      startNode = node;
      startOffset = start - offset;
    }
    if (offset + length >= end) {
      endNode = node;
      endOffset = end - offset;
      break;
    }
    offset += length;
    node = walker.nextNode() as Text | null;
  }
  if (!startNode || !endNode) return false;
  const range = document.createRange();
  range.setStart(startNode, startOffset);
  range.setEnd(endNode, endOffset);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
  return true;
}

export default function RichTextEditor({
  lang,
  value,
  placeholder,
  onChange,
  typingMode = 'ur',
  onCycleMode,
}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const lastEmittedRef = useRef<string | null>(null);
  const savedRange = useRef<Range | null>(null);
  const buffer = useRef<WordBuffer>(null);
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const empty = richIsEmpty(value);
  /* English direct typing only applies to the RTL field; the English box never
     converts anything. */
  const converts = lang === 'ar' && typingMode !== 'en';
  const script: 'ur' | 'ar' = typingMode === 'ar' ? 'ar' : 'ur';

  /* Load the saved/external HTML once per document; skip re-writes caused by
     this editor's own commits so formatting is never restomped on re-render. */
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || el === document.activeElement) return;
    if (lastEmittedRef.current === value && el.innerHTML === value) return;
    el.innerHTML = value;
  }, [value]);

  useEffect(() => {
    const onSelectionChange = () => {
      const el = ref.current;
      const selection = window.getSelection();
      if (!el || !selection || selection.isCollapsed || selection.rangeCount === 0) return;
      if (el.contains(selection.anchorNode) && el.contains(selection.focusNode)) {
        savedRange.current = selection.getRangeAt(0).cloneRange();
      }
    };
    document.addEventListener('selectionchange', onSelectionChange);
    return () => document.removeEventListener('selectionchange', onSelectionChange);
  }, []);

  const commit = () => {
    const el = ref.current;
    if (!el) return;
    const html = richIsEmpty(el.innerHTML) ? '' : el.innerHTML;
    lastEmittedRef.current = html;
    onChange(html);
  };

  const focusWithSelection = (): Range | null => {
    const el = ref.current;
    if (!el) return null;
    el.focus();
    const range = savedRange.current;
    if (range) {
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    }
    return range;
  };

  const toggleFormat = (command: 'bold' | 'italic' | 'underline') => {
    focusWithSelection();
    document.execCommand(command);
    commit();
  };

  const applyInline = (prop: InlineProp, cssValue: string | null) => {
    const range = focusWithSelection();
    if (!range || range.collapsed) return;
    const next = wrapRange(range, prop, cssValue);
    savedRange.current = next;
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(next);
    commit();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el || !converts) {
      resetPhoneticWord(buffer);
      return;
    }
    const offset = caretOffset(el);
    if (offset === null) {
      resetPhoneticWord(buffer);
      return;
    }
    const step = phoneticStep(event, el.textContent ?? '', offset, buffer, script);
    if (!step) return;
    event.preventDefault();
    const start = offset - step.replaceLength;
    if (step.replaceLength > 0) selectTextRange(el, start, offset);
    document.execCommand('insertText', false, step.urdu);
    commit();
  };

  const onPaste = (event: ClipboardEvent<HTMLDivElement>) => {
    if (!converts) return;
    const pasted = event.clipboardData.getData('text');
    if (!pasted || !/[A-Za-z]/.test(pasted)) return;
    event.preventDefault();
    document.execCommand('insertText', false, transliterateText(pasted, script));
    commit();
  };

  return (
    <div className="overflow-hidden rounded-xl border border-white/10 glass bg-white/[0.055] transition-all focus-within:border-amber-400 focus-within:ring-2 focus-within:ring-amber-400/20">
      <div className="flex flex-wrap items-center gap-1 border-b border-white/10 bg-white/[0.03] px-2 py-1.5">
        <button type="button" title="Bold" aria-label="Bold" className={iconButton} onMouseDown={keepSelection} onClick={() => toggleFormat('bold')}>
          <Bold size={14} />
        </button>
        <button type="button" title="Italic" aria-label="Italic" className={iconButton} onMouseDown={keepSelection} onClick={() => toggleFormat('italic')}>
          <Italic size={14} />
        </button>
        <button type="button" title="Underline" aria-label="Underline" className={iconButton} onMouseDown={keepSelection} onClick={() => toggleFormat('underline')}>
          <Underline size={14} />
        </button>
        <span className="mx-1 h-5 w-px bg-white/[0.08]" aria-hidden="true" />
        <select
          aria-label="Font size"
          value=""
          onChange={(event) => {
            const pt = Number(event.target.value);
            if (pt) applyInline('fontSize', `${pt}pt`);
          }}
          className="h-8 rounded-lg border border-white/10 glass bg-white/[0.055] px-2 text-xs text-slate-200 outline-none focus:border-amber-400"
        >
          <option value="">Size</option>
          {RICH_SIZES.map((pt) => (
            <option key={pt} value={pt}>
              {pt} pt
            </option>
          ))}
        </select>
        <span className="mx-1 h-5 w-px bg-white/[0.08]" aria-hidden="true" />
        <Highlighter size={14} className="mx-0.5 text-slate-400" aria-hidden="true" />
        {RICH_HIGHLIGHTS.map((highlight) => (
          <button
            key={highlight.hex}
            type="button"
            title={`${highlight.label} highlight`}
            aria-label={`${highlight.label} highlight`}
            onMouseDown={keepSelection}
            onClick={() => applyInline('backgroundColor', `#${highlight.hex}`)}
            className="h-5 w-5 rounded-full border border-white/15 transition-transform hover:scale-110"
            style={{ backgroundColor: `#${highlight.hex}` }}
          />
        ))}
        <button
          type="button"
          title="Remove highlight"
          aria-label="Remove highlight"
          onMouseDown={keepSelection}
          onClick={() => applyInline('backgroundColor', null)}
          className={textButton}
        >
          None
        </button>
        {onCycleMode ? (
          <PhoneticToggle mode={typingMode} onCycle={onCycleMode} className="ms-auto" />
        ) : null}
      </div>
      <div className="relative">
        {empty && (
          <span dir={dir} className="pointer-events-none absolute inset-x-3.5 top-2.5 text-start text-sm text-slate-400">
            {placeholder}
          </span>
        )}
        <div
          ref={ref}
          lang={lang === 'ar' ? (typingMode === 'en' ? 'en' : typingMode === 'ar' ? 'ar' : 'ur') : 'en'}
          dir={dir}
          role="textbox"
          aria-multiline="true"
          aria-label={placeholder}
          contentEditable
          suppressContentEditableWarning
          onInput={commit}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          className={`min-h-[88px] px-3.5 py-2.5 text-sm leading-normal text-slate-100 outline-none ${
            lang === 'ar' ? (typingMode === 'en' ? 'text-latin' : typingMode === 'ar' ? 'arabic-text' : 'urdu-text') : 'text-left'
          }`}
          style={{ textAlign: lang === 'ar' ? 'right' : 'left' }}
        />
      </div>
    </div>
  );
}
