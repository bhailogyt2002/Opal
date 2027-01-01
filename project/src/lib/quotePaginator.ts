export type PaginateConfig = {
  first: string | null;
  next: string | null;
  firstTopMm: number;
  nextTopMm: number;
  bottomMm: number;
  pageHeightMm: number;
  bandHtml: string;
};

type PageWindow = Window & { __quoteLayout?: 'done' | 'failed' };

// Self-contained: serialized into the generated document, so it must not reference module scope.
export function paginateQuote(config: PaginateConfig): void {
  const PX_PER_MM = 96 / 25.4;
  type Page = { body: HTMLElement; capacityPx: number };
  type TableState = { src: HTMLTableElement; tbody: HTMLTableSectionElement };
  type Unit = { nodes: Node[]; table: HTMLTableElement | null };

  const pages: Page[] = [];
  let tableState: TableState | null = null;

  const startPage = (): Page => {
    const first = pages.length === 0;
    const el = document.createElement('section');
    el.className = 'page';
    const bg = document.createElement('div');
    bg.className = 'page-bg';
    const background = first ? config.first : config.next;
    if (background) bg.style.backgroundImage = `url("${background}")`;
    const body = document.createElement('div');
    body.className = 'page-body';
    const topMm = first ? config.firstTopMm : config.nextTopMm;
    body.style.top = `${topMm}mm`;
    el.append(bg, body);
    if (config.bandHtml) {
      const band = document.createElement('div');
      band.className = 'band';
      band.innerHTML = config.bandHtml;
      el.appendChild(band);
    }
    document.getElementById('pages')?.appendChild(el);
    tableState = null;
    const page = { body, capacityPx: (config.pageHeightMm - topMm - config.bottomMm) * PX_PER_MM };
    pages.push(page);
    return page;
  };

  const insert = (unit: Unit): Node[] => {
    const page = pages[pages.length - 1];
    const added: Node[] = [];
    if (!unit.table) {
      tableState = null;
      unit.nodes.forEach((node) => {
        page.body.appendChild(node);
        added.push(node);
      });
      return added;
    }
    let state: TableState | null = tableState;
    if (!state || state.src !== unit.table) {
      const table = unit.table.cloneNode(false) as HTMLTableElement;
      const thead = unit.table.querySelector('thead');
      if (thead) table.appendChild(thead.cloneNode(true));
      const tbody = document.createElement('tbody');
      table.appendChild(tbody);
      page.body.appendChild(table);
      added.push(table);
      state = { src: unit.table, tbody };
      tableState = state;
    }
    const target = state.tbody;
    unit.nodes.forEach((node) => {
      target.appendChild(node);
      added.push(node);
    });
    return added;
  };

  /* Builds one line clone that preserves the wrapper chain's classes/styles. */
  const makeLine = (wrapper: HTMLElement, ancestors: HTMLElement[], group: Node[]): HTMLElement => {
    const inner = wrapper.cloneNode(false) as HTMLElement;
    if (group.length === 0) inner.appendChild(document.createElement('br'));
    else group.forEach((child) => inner.appendChild(child));
    let current: HTMLElement = inner;
    for (let i = ancestors.length - 1; i >= 0; i--) {
      const shell = ancestors[i].cloneNode(false) as HTMLElement;
      shell.appendChild(current);
      current = shell;
    }
    return current;
  };

  /* Distributes a wrapper's children line by line so a block taller than a
     page (long Scope/Terms text) flows across pages instead of being pushed
     wholesale to the next page or clipped. */
  const splitLines = (wrapper: HTMLElement, ancestors: HTMLElement[]): void => {
    const groups: Node[][] = [[]];
    Array.from(wrapper.childNodes).forEach((child) => {
      if (child instanceof HTMLBRElement) groups.push([]);
      else groups[groups.length - 1].push(child);
    });
    groups.forEach((group) => {
      const only = group.length === 1 && group[0] instanceof HTMLElement ? (group[0] as HTMLElement) : null;
      if (only && only.tagName !== 'TABLE') {
        const selfLines = only.querySelectorAll(':scope > br').length > 0;
        const nestedLines = Array.from(only.children).some((c) => c.querySelectorAll(':scope > br').length > 0);
        if (selfLines || nestedLines) {
          splitLines(only, [...ancestors, wrapper]);
          return;
        }
      }
      if (group.every((node) => node.nodeType === Node.TEXT_NODE && !(node.textContent ?? '').trim())) return;
      const page = pages[pages.length - 1];
      const hadContent = page.body.childNodes.length > 0;
      const line = makeLine(wrapper, ancestors, group);
      page.body.appendChild(line);
      if (page.body.offsetHeight <= page.capacityPx || !hadContent) return;
      page.body.removeChild(line);
      startPage();
      pages[pages.length - 1].body.appendChild(line);
    });
  };

  /* Keeps heading(s) attached to their block; splits the block by lines when
     it cannot fit any single page. */
  const splitFlowUnit = (nodes: Node[]): void => {
    tableState = null;
    const page = pages[pages.length - 1];
    nodes.forEach((node) => page.body.appendChild(node));
    if (page.body.offsetHeight <= page.capacityPx) return;
    nodes.forEach((node) => node.parentNode?.removeChild(node));
    startPage();
    const fresh = pages[pages.length - 1];
    nodes.forEach((node) => fresh.body.appendChild(node));
    if (fresh.body.offsetHeight <= fresh.capacityPx) return;
    nodes.forEach((node) => node.parentNode?.removeChild(node));
    nodes.forEach((node, index) => {
      if (index < nodes.length - 1) {
        pages[pages.length - 1].body.appendChild(node);
        return;
      }
      if (node instanceof HTMLElement && node.tagName !== 'TABLE' && node.children.length > 0) {
        splitLines(node, []);
      } else {
        pages[pages.length - 1].body.appendChild(node);
      }
    });
  };

  const layout = () => {
    const flow = document.getElementById('flow');
    if (!flow) return;

    const units: Unit[] = [];
    let pendingHeading: Node[] = [];
    Array.from(flow.children).forEach((child) => {
      if (child instanceof HTMLTableElement && child.classList.contains('items')) {
        let group: Node[] = [];
        Array.from(child.querySelectorAll('tbody > tr')).forEach((row) => {
          group.push(row.cloneNode(true));
          if (!row.classList.contains('sec')) {
            units.push({ nodes: group, table: child });
            group = [];
          }
        });
        if (group.length) units.push({ nodes: group, table: child });
        return;
      }
      if (child.classList.contains('h')) {
        pendingHeading.push(child.cloneNode(true));
        return;
      }
      units.push({ nodes: [...pendingHeading, child.cloneNode(true)], table: null });
      pendingHeading = [];
    });
    if (pendingHeading.length) units.push({ nodes: pendingHeading, table: null });
    flow.remove();

    startPage();
    units.forEach((unit) => {
      const current = pages[pages.length - 1];
      const hadContent = current.body.childNodes.length > 0;
      const added = insert(unit);
      if (current.body.offsetHeight <= current.capacityPx || !hadContent) {
        // A unit taller than a whole fresh page: distribute its lines instead
        // of clipping it.
        if (!hadContent && current.body.offsetHeight > current.capacityPx && !unit.table) {
          added.forEach((node) => node.parentNode?.removeChild(node));
          splitFlowUnit(unit.nodes);
        }
        return;
      }
      added.forEach((node) => node.parentNode?.removeChild(node));
      if (unit.table) {
        startPage();
        insert(unit);
        return;
      }
      splitFlowUnit(unit.nodes);
    });
  };

  const run = () => {
    try {
      layout();
      (window as PageWindow).__quoteLayout = 'done';
    } catch (err) {
      console.error('Quote layout failed', err);
      (window as PageWindow).__quoteLayout = 'failed';
    }
  };

  void document.fonts.ready.then(run, run);
}

export function paginateScript(config: PaginateConfig): string {
  const payload = JSON.stringify(config).replace(/</g, '\\u003c');
  return `<script>(${paginateQuote.toString()})(${payload});</script>`;
}
