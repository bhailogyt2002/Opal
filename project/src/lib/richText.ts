export type RichStyle = {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  sizePt?: number;
  highlight?: string;
};

export type RichRun = RichStyle & { text: string };
export type RichLine = RichRun[];

export const RICH_SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24];

export const RICH_HIGHLIGHTS = [
  { label: 'Yellow', hex: 'FFF176' },
  { label: 'Green', hex: 'B9F6CA' },
  { label: 'Blue', hex: 'BBDEFB' },
  { label: 'Rose', hex: 'F8BBD0' },
];

const MARK_HIGHLIGHT = 'FFF176';
const BLOCK_TAGS = new Set(['DIV', 'P', 'LI']);
const SKIPPED_TAGS = new Set(['SCRIPT', 'STYLE']);

const ALLOWED_TAGS = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'S', 'BR', 'P', 'DIV', 'SPAN', 'MARK', 'UL', 'OL', 'LI']);
const ALLOWED_STYLES = new Set(['font-size', 'font-weight', 'font-style', 'text-decoration', 'background-color', 'text-align']);

export function hasRichMarkup(html: string): boolean {
  return /<\/?(?:b|strong|i|em|u|s|br|p|div|span|mark|ul|ol|li)\b/i.test(html);
}

/* Old records stored scope/note fields as plain text with newline characters;
   the editor needs those as <br> to show the same line breaks. */
export function plainTextToRichHtml(text: string): string {
  const escaped = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return escaped.split(/\r?\n/).join('<br>');
}

/* Keeps only the formatting the editor itself produces (bold, italic,
   underline, size, highlight, line breaks) and drops scripts, handlers and
   unknown markup, so saved voucher_documents hold safe rich HTML. */
export function sanitizeRichHtml(html: string): string {
  const trimmed = html.trim();
  if (!trimmed) return '';
  if (!hasRichMarkup(trimmed)) return plainTextToRichHtml(trimmed);

  const source = new DOMParser().parseFromString(trimmed, 'text/html').body;
  const out = document.createElement('div');
  const copy = (from: Node, to: Node) => {
    for (const child of Array.from(from.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        to.appendChild(document.createTextNode(child.textContent ?? ''));
        continue;
      }
      if (!(child instanceof HTMLElement)) continue;
      const tag = child.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE') continue;
      if (tag === 'BR') {
        to.appendChild(document.createElement('br'));
        continue;
      }
      if (!ALLOWED_TAGS.has(tag)) {
        copy(child, to);
        continue;
      }
      const next = document.createElement(tag);
      const style = child.getAttribute('style');
      if (style) {
        const probe = document.createElement('span');
        probe.style.cssText = style;
        for (const prop of Array.from(probe.style)) {
          const value = probe.style.getPropertyValue(prop);
          if (ALLOWED_STYLES.has(prop) && value) next.style.setProperty(prop, value);
        }
      }
      copy(child, next);
      to.appendChild(next);
    }
  };
  copy(source, out);
  return out.innerHTML;
}

export function richToLines(html: string): RichLine[] {
  const body = new DOMParser().parseFromString(html, 'text/html').body;
  const lines: RichLine[] = [[]];
  const current = () => lines[lines.length - 1];

  const walk = (node: Node, inherited: RichStyle) => {
    if (node.nodeType === Node.TEXT_NODE) {
      (node.textContent ?? '')
        .replace(/\u00a0/g, ' ')
        .split('\n')
        .forEach((part, index) => {
          if (index > 0) lines.push([]);
          if (part) current().push({ ...inherited, text: part });
        });
      return;
    }
    if (!(node instanceof HTMLElement) || SKIPPED_TAGS.has(node.tagName)) return;
    if (node.tagName === 'BR') {
      lines.push([]);
      return;
    }
    if (BLOCK_TAGS.has(node.tagName) && current().length > 0) lines.push([]);
    const style = { ...inherited, ...styleOf(node) };
    node.childNodes.forEach((child) => walk(child, style));
  };

  body.childNodes.forEach((child) => walk(child, {}));
  while (lines.length > 1 && current().length === 0) lines.pop();
  return lines;
}

export function richIsEmpty(html: string): boolean {
  return richToLines(html).every((line) => line.every((run) => !run.text.trim()));
}

function styleOf(el: HTMLElement): RichStyle {
  const { tagName, style: css } = el;
  const result: RichStyle = {};
  if (tagName === 'B' || tagName === 'STRONG' || css.fontWeight === 'bold' || Number(css.fontWeight) >= 600) {
    result.bold = true;
  }
  if (tagName === 'I' || tagName === 'EM' || css.fontStyle === 'italic') result.italic = true;
  if (tagName === 'U' || css.textDecoration.includes('underline')) result.underline = true;
  if (tagName === 'MARK') result.highlight = MARK_HIGHLIGHT;
  const sizePt = parseSizePt(css.fontSize);
  if (sizePt) result.sizePt = sizePt;
  const highlight = parseHex(css.backgroundColor);
  if (highlight) result.highlight = highlight;
  return result;
}

function parseSizePt(value: string): number | undefined {
  const match = /^([\d.]+)(px|pt)?$/.exec(value.trim());
  if (!match) return undefined;
  const size = Number(match[1]) * (match[2] === 'px' ? 0.75 : 1);
  return size > 0 ? Math.round(size * 2) / 2 : undefined;
}

function parseHex(value: string): string | undefined {
  const trimmed = value.trim();
  const hex = /^#([0-9a-f]{6})$/i.exec(trimmed);
  if (hex) return hex[1].toUpperCase();
  const rgb = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/.exec(trimmed);
  if (!rgb || (rgb[4] !== undefined && Number(rgb[4]) === 0)) return undefined;
  return rgb
    .slice(1, 4)
    .map((channel) => Number(channel).toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}
