import html2canvas from 'html2canvas';
import jsPDF from 'jspdf';

// A4 at 96dpi — matches the width renderQuoteHtml pages are laid out at.
const A4_W_PX = 794;
const A4_H_PX = 1123;
const LAYOUT_TIMEOUT_MS = 12000;

type LayoutWindow = Window & { __quoteLayout?: 'done' | 'failed' };

function waitForLayout(win: LayoutWindow | null): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!win) return reject(new Error('PDF frame unavailable'));
    const started = Date.now();
    const check = () => {
      if (win.__quoteLayout === 'done') return resolve();
      if (win.__quoteLayout === 'failed') return reject(new Error('Document layout failed'));
      if (Date.now() - started > LAYOUT_TIMEOUT_MS) return reject(new Error('Document layout timed out'));
      setTimeout(check, 60);
    };
    check();
  });
}

function waitForAssets(doc: Document): Promise<void> {
  const images = Array.from(doc.images);
  const imageReady = images.map((image) => {
    if (image.complete) return image.decode?.().catch(() => undefined) ?? Promise.resolve();
    return new Promise<void>((resolve) => {
      image.addEventListener('load', () => resolve(), { once: true });
      image.addEventListener('error', () => resolve(), { once: true });
    });
  });
  return Promise.all([doc.fonts.ready, ...imageReady]).then(() => undefined);
}

function removeExportLocks(doc: Document): void {
  doc.querySelectorAll<HTMLElement>('*').forEach((element) => {
    const computed = doc.defaultView?.getComputedStyle(element);
    if (computed?.position === 'fixed' || computed?.position === 'sticky') {
      element.style.position = 'static';
      element.style.top = 'auto';
      element.style.right = 'auto';
      element.style.bottom = 'auto';
      element.style.left = 'auto';
    }
  });

  doc.querySelectorAll<HTMLElement>('.page-body, .sig, .sig-band, .sig-footer, .mat-block, .summary').forEach((element) => {
    element.style.minHeight = '0';
    element.style.maxHeight = 'none';
    element.style.height = 'auto';
  });
}

function repackA4Pages(doc: Document): HTMLElement[] {
  const pages = Array.from(doc.querySelectorAll<HTMLElement>('.page'));
  const container = pages[0]?.parentElement;
  if (!container || pages.length === 0) return pages;

  const firstTemplate = pages[0];
  const nextTemplate = pages[1] ?? pages[0];
  const content = pages.flatMap((page) => {
    const body = page.querySelector<HTMLElement>('.page-body');
    return body ? Array.from(body.children).map((node) => node.cloneNode(true)) : [];
  });
  if (content.length === 0) return [];

  const units: Node[][] = [];
  for (let index = 0; index < content.length; index += 1) {
    const node = content[index];
    if (node.nodeType === 1 && (node as Element).classList.contains('h') && content[index + 1]) {
      units.push([node, content[index + 1]]);
      index += 1;
    } else {
      units.push([node]);
    }
  }

  const makePage = (index: number): { page: HTMLElement; body: HTMLElement } => {
    const template = index === 0 ? firstTemplate : nextTemplate;
    const page = template.cloneNode(false) as HTMLElement;
    page.style.width = `${A4_W_PX}px`;
    page.style.height = `${A4_H_PX}px`;
    page.style.minHeight = '0';
    page.style.maxHeight = 'none';
    page.style.margin = '0';
    page.style.overflow = 'hidden';

    const background = template.querySelector<HTMLElement>('.page-bg');
    if (background) page.appendChild(background.cloneNode(true));

    const bodyTemplate = template.querySelector<HTMLElement>('.page-body');
    const body = bodyTemplate?.cloneNode(false) as HTMLElement ?? doc.createElement('div');
    body.className = 'page-body';
    body.style.height = 'auto';
    body.style.minHeight = '0';
    body.style.maxHeight = 'none';
    body.replaceChildren();
    page.appendChild(body);

    const band = template.querySelector<HTMLElement>('.band');
    if (band) page.appendChild(band.cloneNode(true));
    container.appendChild(page);
    return { page, body };
  };

  pages.forEach((page) => page.remove());
  const created: HTMLElement[] = [];
  let current = makePage(0);
  created.push(current.page);

  const fits = (page: HTMLElement, body: HTMLElement): boolean => {
    const pageTop = page.getBoundingClientRect().top;
    const bodyBottom = body.getBoundingClientRect().bottom - pageTop;
    const band = page.querySelector<HTMLElement>('.band');
    const pageBottom = page.getBoundingClientRect().bottom - pageTop;
    const bandTop = band ? band.getBoundingClientRect().top - pageTop : pageBottom;
    const gap = band ? 16 : (16 * 96) / 25.4;
    return bodyBottom <= bandTop - gap;
  };

  units.forEach((unit) => {
    const hadContent = current.body.children.length > 0;
    unit.forEach((node) => current.body.appendChild(node));
    if (!hadContent || fits(current.page, current.body)) return;

    unit.forEach((node) => node.parentNode?.removeChild(node));
    current = makePage(created.length);
    created.push(current.page);
    unit.forEach((node) => current.body.appendChild(node));
  });

  return created;
}

/**
 * Renders paginated A4 HTML (as produced by renderQuoteHtml) into a real PDF file
 * and saves it directly — works on mobile browsers where window.print() only
 * produces clipped screenshots. Each `.page` element becomes one PDF page.
 */
export async function saveHtmlAsPdf(html: string, fileBase: string): Promise<void> {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = `position:fixed;left:-10000px;top:0;border:0;width:${A4_W_PX}px;height:${A4_H_PX}px;`;

  try {
    await new Promise<void>((resolve, reject) => {
      frame.onload = () => {
        const win = frame.contentWindow as (LayoutWindow & { location: Location }) | null;
        if (!win || win.location.href === 'about:blank') return;
        waitForLayout(win).then(resolve, reject);
      };
      frame.srcdoc = html;
      document.body.appendChild(frame);
    });

    const frameDoc = frame.contentDocument;
    if (!frameDoc) throw new Error('PDF frame unavailable');
    await waitForAssets(frameDoc);
    removeExportLocks(frameDoc);
    const pages = repackA4Pages(frameDoc);
    if (pages.length === 0) throw new Error('Nothing to export');

    const pdf = new jsPDF({ format: 'a4', unit: 'mm', orientation: 'portrait' });
    for (let i = 0; i < pages.length; i++) {
      const canvas = await html2canvas(pages[i], {
        scale: 2,
        backgroundColor: '#ffffff',
        useCORS: true,
        logging: false,
        windowWidth: A4_W_PX,
      });
      if (i > 0) pdf.addPage();
      pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
    }
    pdf.save(`${fileBase}.pdf`);
  } finally {
    setTimeout(() => frame.remove(), 500);
  }
}
