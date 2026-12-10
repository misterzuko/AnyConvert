interface DocxAstNode {
  type?: string;
  isHeader?: boolean;
  children?: DocxAstNode[];
}

interface DomNumberingDef {
  id: string;
  level: number;
  start?: number;
  format?: string;
  levelText?: string;
  suff?: string;
  rStyle?: Record<string, string>;
}

export interface WordDocumentLike {
  documentPart?: {
    body?: {
      children?: DocxAstNode[];
    };
  };
  numberingPart?: {
    domNumberings?: DomNumberingDef[];
  };
}

function formatCounterValue(val: number, format: string | undefined): string {
  const lower = (format ?? 'decimal').toLowerCase();
  if (lower === 'lowerletter') {
    return String.fromCharCode(97 + ((Math.max(1, val) - 1) % 26));
  }
  if (lower === 'upperletter') {
    return String.fromCharCode(65 + ((Math.max(1, val) - 1) % 26));
  }
  if (lower === 'lowerroman' || lower === 'upperroman') {
    const numerals: Array<[number, string]> = [
      [1000, 'M'],
      [900, 'CM'],
      [500, 'D'],
      [400, 'CD'],
      [100, 'C'],
      [90, 'XC'],
      [50, 'L'],
      [40, 'XL'],
      [10, 'X'],
      [9, 'IX'],
      [5, 'V'],
      [4, 'IV'],
      [1, 'I'],
    ];
    let n = Math.max(1, val);
    let out = '';
    for (const [k, sym] of numerals) {
      while (n >= k) {
        out += sym;
        n -= k;
      }
    }
    return lower === 'lowerroman' ? out.toLowerCase() : out;
  }
  return String(val);
}

/**
 * Walk the parsed `docx-preview` AST to locate `w:tblHeader` rows and mark
 * corresponding DOM `<tr>` elements with `data-docx-tbl-header="true"`.
 */
export function annotateDocxTableHeaders(
  bodyContainer: HTMLElement,
  wordDoc: WordDocumentLike | null | undefined,
  fallbackHeaderFlagsPerTable?: readonly (readonly boolean[])[],
): void {
  const bodyChildren = wordDoc?.documentPart?.body?.children;
  const headerFlagsPerTable: boolean[][] = [];

  if (Array.isArray(bodyChildren)) {
    const collectTables = (nodes: readonly DocxAstNode[]) => {
      for (const node of nodes) {
        if (!node || typeof node !== 'object') continue;
        if (node.type === 'table' && Array.isArray(node.children)) {
          const rowFlags: boolean[] = [];
          for (const child of node.children) {
            if (child?.type === 'row') {
              rowFlags.push(Boolean(child.isHeader));
              if (Array.isArray(child.children)) {
                collectTables(child.children);
              }
            }
          }
          headerFlagsPerTable.push(rowFlags);
        } else if (Array.isArray(node.children)) {
          collectTables(node.children);
        }
      }
    };

    collectTables(bodyChildren);
  }

  const fallbackCount = fallbackHeaderFlagsPerTable?.length ?? 0;
  const maxTableFlagsCount = Math.max(headerFlagsPerTable.length, fallbackCount);
  if (maxTableFlagsCount === 0) return;

  const hasArticle = Boolean(bodyContainer.querySelector('article'));
  const domTables = Array.from(
    bodyContainer.querySelectorAll<HTMLTableElement>(
      hasArticle ? 'article table' : 'table',
    ),
  );
  const count = Math.min(domTables.length, maxTableFlagsCount);
  for (let t = 0; t < count; t++) {
    const astFlags = headerFlagsPerTable[t];
    const fbFlags = fallbackHeaderFlagsPerTable?.[t];
    const directRows = getDirectTableRows(domTables[t]);
    const flagLen = Math.max(astFlags?.length ?? 0, fbFlags?.length ?? 0);
    for (let r = 0; r < directRows.length && r < flagLen; r++) {
      if (Boolean(astFlags?.[r]) || Boolean(fbFlags?.[r])) {
        directRows[r].dataset.docxTblHeader = 'true';
      }
    }
  }
}

/**
 * Materialize CSS `p.docx-num-X-Y::before` markers as real DOM text spans so
 * Vector PDF extraction captures bullets/numbers and cross-page list splits
 * never reset CSS counters back to 1.
 */
export function materializeListMarkers(
  bodyContainer: HTMLElement,
  wordDoc: WordDocumentLike | null | undefined,
  className = 'docx',
): void {
  const defs = wordDoc?.numberingPart?.domNumberings;
  if (!Array.isArray(defs) || defs.length === 0) return;

  const defMap = new Map<string, DomNumberingDef>();
  for (const d of defs) {
    defMap.set(`${d.id}:${d.level}`, d);
  }

  const counters = new Map<string, number>();
  const numClassRe = new RegExp(`^${className}-num-(.+)-(\\d+)$`);
  const paragraphs = Array.from(bodyContainer.querySelectorAll('p'));

  for (const p of paragraphs) {
    let matchedId: string | null = null;
    let matchedLevel = 0;
    for (const cls of Array.from(p.classList)) {
      const m = numClassRe.exec(cls);
      if (m) {
        matchedId = m[1];
        matchedLevel = Number(m[2]) || 0;
        break;
      }
    }
    if (!matchedId) continue;

    const def = defMap.get(`${matchedId}:${matchedLevel}`);
    if (!def) continue;

    const key = `${matchedId}:${matchedLevel}`;
    const nextVal = (counters.get(key) ?? (def.start ?? 1) - 1) + 1;
    counters.set(key, nextVal);

    // Reset deeper sub-levels for the same numbering list
    for (const existingKey of Array.from(counters.keys())) {
      const [eid, elvl] = existingKey.split(':');
      if (eid === matchedId && Number(elvl) > matchedLevel) {
        counters.delete(existingKey);
      }
    }

    let markerText = '';
    const fmtLower = (def.format ?? '').toLowerCase();
    if (fmtLower === 'bullet' || !def.levelText) {
      markerText = def.levelText && def.levelText !== '%1' ? def.levelText : '•';
    } else {
      markerText = def.levelText.replace(/%(\d+)/g, (_m, lvlToken) => {
        const refLvl = Math.max(0, Number(lvlToken) - 1);
        const refDef = defMap.get(`${matchedId}:${refLvl}`);
        const refVal =
          counters.get(`${matchedId}:${refLvl}`) ?? refDef?.start ?? 1;
        return formatCounterValue(refVal, refDef?.format ?? def.format);
      });
    }

    const suffix =
      def.suff === 'nothing' ? '' : def.suff === 'space' ? ' ' : '\u00A0 ';

    const markerSpan = document.createElement('span');
    markerSpan.dataset.docxListMarker = 'true';
    markerSpan.textContent = `${markerText}${suffix}`;
    if (def.rStyle) {
      for (const [prop, val] of Object.entries(def.rStyle)) {
        if (typeof val === 'string') {
          markerSpan.style.setProperty(prop, val);
        }
      }
    }
    p.classList.add('docx-marker-materialized');
    p.insertBefore(markerSpan, p.firstChild);
  }
}

export function getDirectTableRows(tableEl: HTMLTableElement): HTMLTableRowElement[] {
  const rows: HTMLTableRowElement[] = [];
  for (let i = 0; i < tableEl.children.length; i++) {
    const child = tableEl.children[i];
    const tag = child.tagName.toUpperCase();
    if (tag === 'TR') {
      rows.push(child as HTMLTableRowElement);
    } else if (tag === 'THEAD' || tag === 'TBODY' || tag === 'TFOOT') {
      for (let j = 0; j < child.children.length; j++) {
        const sub = child.children[j];
        if (sub.tagName.toUpperCase() === 'TR') {
          rows.push(sub as HTMLTableRowElement);
        }
      }
    }
  }
  return rows;
}

function getElementHeightPx(el: HTMLElement): number {
  const rectH = el.getBoundingClientRect().height;
  return rectH > 0 ? rectH : el.offsetHeight || el.scrollHeight || 0;
}

interface AtomicRowGroup {
  rows: HTMLTableRowElement[];
  heightPx: number;
  isHeader: boolean;
}

function groupAtomicTableRows(tableEl: HTMLTableElement): {
  headerGroups: AtomicRowGroup[];
  bodyGroups: AtomicRowGroup[];
} {
  const allRows = getDirectTableRows(tableEl);
  const groups: AtomicRowGroup[] = [];
  let idx = 0;

  while (idx < allRows.length) {
    let spanEnd = idx;
    // Extend group while any cell's rowSpan reaches further down
    for (let r = idx; r <= spanEnd && r < allRows.length; r++) {
      const cells = Array.from(allRows[r].cells);
      for (const cell of cells) {
        const rs = Math.max(1, cell.rowSpan || 1);
        if (r + rs - 1 > spanEnd) {
          spanEnd = Math.min(allRows.length - 1, r + rs - 1);
        }
      }
    }

    const slice = allRows.slice(idx, spanEnd + 1);
    const heightPx = slice.reduce((sum, row) => sum + Math.max(1, getElementHeightPx(row)), 0);
    const isHeader = slice.every(
      (row) =>
        row.dataset.docxTblHeader === 'true' ||
        row.parentElement?.tagName.toUpperCase() === 'THEAD',
    );
    groups.push({ rows: slice, heightPx, isHeader });
    idx = spanEnd + 1;
  }

  // Leading header groups repeat across continuation pages
  const headerGroups: AtomicRowGroup[] = [];
  let bodyStart = 0;
  while (bodyStart < groups.length && groups[bodyStart].isHeader) {
    headerGroups.push(groups[bodyStart]);
    bodyStart++;
  }

  return {
    headerGroups,
    bodyGroups: groups.slice(bodyStart),
  };
}

function cloneTableShell(sourceTable: HTMLTableElement): {
  table: HTMLTableElement;
  tbody: HTMLTableSectionElement;
} {
  const table = sourceTable.cloneNode(false) as HTMLTableElement;
  for (let i = 0; i < sourceTable.children.length; i++) {
    const child = sourceTable.children[i];
    if (child.tagName.toUpperCase() === 'COLGROUP') {
      table.appendChild(child.cloneNode(true));
    }
  }
  const tbody = document.createElement('tbody');
  table.appendChild(tbody);
  return { table, tbody };
}

export interface SectionPaginationMetrics {
  nominalHeightPx?: number;
  padTopPx?: number;
  padBottomPx?: number;
}

/**
 * Split an overflowing `docx-preview` `<section class="docx">` into discrete
 * page-sized `<section>` elements at block and `<tr>` boundaries (never
 * slicing rows mid-cell, cloning `tblHeader` rows, and preserving headers/footers).
 */
export function paginateSectionElement(
  sectionEl: HTMLElement,
  metrics?: SectionPaginationMetrics,
): HTMLElement[] {
  const computed =
    typeof window !== 'undefined' ? window.getComputedStyle(sectionEl) : null;
  const widthPx = sectionEl.offsetWidth || parseFloat(sectionEl.style.width || '794') || 794;
  const nominalHeightPx =
    metrics?.nominalHeightPx ??
    (parseFloat(computed?.minHeight ?? '') ||
      parseFloat(computed?.height ?? '') ||
      parseFloat(sectionEl.style.minHeight || '') ||
      Math.round(widthPx * (841.89 / 595.28)));
  const padTopPx = metrics?.padTopPx ?? (parseFloat(computed?.paddingTop ?? '') || 48);
  const padBottomPx =
    metrics?.padBottomPx ?? (parseFloat(computed?.paddingBottom ?? '') || 48);

  const totalHeightPx = Math.max(
    sectionEl.offsetHeight || 0,
    sectionEl.scrollHeight || 0,
    getElementHeightPx(sectionEl),
  );

  // Already fits cleanly on 1 page
  if (totalHeightPx <= Math.round(nominalHeightPx * 1.03)) {
    return [sectionEl];
  }

  const headerEl = sectionEl.querySelector<HTMLElement>(':scope > header');
  const footerEl = sectionEl.querySelector<HTMLElement>(':scope > footer');
  const headerH = headerEl ? getElementHeightPx(headerEl) : 0;
  const footerH = footerEl ? getElementHeightPx(footerEl) : 0;

  const maxBodyHeightPx = Math.max(
    100,
    nominalHeightPx - padTopPx - padBottomPx - headerH - footerH,
  );

  const getVerticalMargins = (el: HTMLElement): { top: number; bottom: number } => {
    if (typeof window === 'undefined') return { top: 0, bottom: 0 };
    const st = window.getComputedStyle(el);
    return {
      top: Math.max(0, parseFloat(st.marginTop) || 0),
      bottom: Math.max(0, parseFloat(st.marginBottom) || 0),
    };
  };

  // Collect flow blocks from all <article> containers (or direct non-header/footer children)
  const articles = Array.from(
    sectionEl.querySelectorAll<HTMLElement>(':scope > article'),
  );
  const flowContainers = articles.length > 0 ? articles : [sectionEl];
  const flowBlocks: Array<{ block: HTMLElement; articleStyle: string }> = [];
  for (const container of flowContainers) {
    const articleStyle =
      container === sectionEl ? '' : (container.getAttribute('style') ?? '');
    for (let i = 0; i < container.children.length; i++) {
      const child = container.children[i] as HTMLElement;
      const tag = child.tagName.toUpperCase();
      if (container === sectionEl && (tag === 'HEADER' || tag === 'FOOTER')) {
        continue;
      }
      flowBlocks.push({ block: child, articleStyle });
    }
  }

  if (flowBlocks.length === 0) {
    return [sectionEl];
  }

  const pages: HTMLElement[] = [];

  const createPageShell = (initialArticleStyle: string) => {
    const pageSec = sectionEl.cloneNode(false) as HTMLElement;
    pageSec.style.height = `${nominalHeightPx}px`;
    pageSec.style.minHeight = `${nominalHeightPx}px`;
    pageSec.style.position = 'relative';

    if (headerEl) {
      pageSec.appendChild(headerEl.cloneNode(true));
    }
    const article = document.createElement('article');
    if (initialArticleStyle) {
      article.setAttribute('style', initialArticleStyle);
    }
    pageSec.appendChild(article);

    return {
      pageSec,
      article,
      currentArticleStyle: initialArticleStyle,
      usedHeightPx: 0,
      lastMarginBottomPx: 0,
    };
  };

  let active = createPageShell(flowBlocks[0].articleStyle);

  const ensureArticleForStyle = (articleStyle: string) => {
    if (articleStyle !== active.currentArticleStyle) {
      if (active.article.children.length === 0) {
        if (articleStyle) {
          active.article.setAttribute('style', articleStyle);
        } else {
          active.article.removeAttribute('style');
        }
      } else {
        const nextArticle = document.createElement('article');
        if (articleStyle) {
          nextArticle.setAttribute('style', articleStyle);
        }
        active.pageSec.appendChild(nextArticle);
        active.article = nextArticle;
      }
      active.currentArticleStyle = articleStyle;
    }
  };

  const finalizePage = (pageState: typeof active) => {
    if (footerEl) {
      const fClone = footerEl.cloneNode(true) as HTMLElement;
      pageState.pageSec.appendChild(fClone);
    }
    pages.push(pageState.pageSec);
  };

  const startNextPage = (nextStyle = active.currentArticleStyle) => {
    finalizePage(active);
    active = createPageShell(nextStyle);
  };

  for (const { block, articleStyle } of flowBlocks) {
    const blockH = Math.max(1, getElementHeightPx(block));
    const { top: topM, bottom: bottomM } = getVerticalMargins(block);
    const collapsedGap =
      active.usedHeightPx === 0
        ? topM
        : Math.max(active.lastMarginBottomPx, topM);
    const neededH = collapsedGap + blockH;
    const remaining = maxBodyHeightPx - active.usedHeightPx;

    if (neededH <= remaining) {
      ensureArticleForStyle(articleStyle);
      active.article.appendChild(block.cloneNode(true));
      active.usedHeightPx += neededH;
      active.lastMarginBottomPx = bottomM;
      continue;
    }

    if (block.tagName.toUpperCase() === 'TABLE') {
      const tableEl = block as HTMLTableElement;
      const { headerGroups, bodyGroups } = groupAtomicTableRows(tableEl);
      const headerHeightPx = headerGroups.reduce((s, g) => s + g.heightPx, 0);

      if (bodyGroups.length === 0) {
        if (active.usedHeightPx > 0 && topM + blockH <= maxBodyHeightPx) {
          startNextPage(articleStyle);
        }
        ensureArticleForStyle(articleStyle);
        const gap =
          active.usedHeightPx === 0
            ? topM
            : Math.max(active.lastMarginBottomPx, topM);
        active.article.appendChild(block.cloneNode(true));
        active.usedHeightPx += gap + blockH;
        active.lastMarginBottomPx = bottomM;
        continue;
      }

      // If current page cannot fit header + first row group, push table to next page
      const firstNeeded = collapsedGap + headerHeightPx + bodyGroups[0].heightPx;
      if (active.usedHeightPx > 0 && firstNeeded > remaining) {
        startNextPage(articleStyle);
      }

      let bodyIdx = 0;
      while (bodyIdx < bodyGroups.length) {
        ensureArticleForStyle(articleStyle);
        const { table: chunkTable, tbody } = cloneTableShell(tableEl);
        for (const hg of headerGroups) {
          for (const hr of hg.rows) {
            tbody.appendChild(hr.cloneNode(true));
          }
        }
        const startGap =
          active.usedHeightPx === 0
            ? topM
            : Math.max(active.lastMarginBottomPx, topM);
        let chunkHeight = startGap + headerHeightPx;
        const pageAvail = maxBodyHeightPx - active.usedHeightPx;
        let addedDataGroups = 0;

        while (bodyIdx < bodyGroups.length) {
          const grp = bodyGroups[bodyIdx];
          if (addedDataGroups > 0 && chunkHeight + grp.heightPx > pageAvail) {
            break;
          }
          for (const row of grp.rows) {
            tbody.appendChild(row.cloneNode(true));
          }
          chunkHeight += grp.heightPx;
          addedDataGroups++;
          bodyIdx++;
        }

        active.article.appendChild(chunkTable);
        active.usedHeightPx += chunkHeight;
        active.lastMarginBottomPx = bodyIdx >= bodyGroups.length ? bottomM : 0;

        if (bodyIdx < bodyGroups.length) {
          startNextPage(articleStyle);
        }
      }
      continue;
    }

    // Non-table block overflowing remaining space
    if (active.usedHeightPx > 0) {
      startNextPage(articleStyle);
    }
    ensureArticleForStyle(articleStyle);
    const splitParts = splitOversizedBlockByLines(block, maxBodyHeightPx);
    if (splitParts.length > 1) {
      for (let sIdx = 0; sIdx < splitParts.length; sIdx++) {
        const part = splitParts[sIdx];
        ensureArticleForStyle(articleStyle);
        active.article.appendChild(part);
        active.usedHeightPx += Math.max(1, getElementHeightPx(part));
        active.lastMarginBottomPx = sIdx === splitParts.length - 1 ? bottomM : 0;
        if (sIdx < splitParts.length - 1) {
          startNextPage(articleStyle);
        }
      }
    } else {
      active.article.appendChild(block.cloneNode(true));
      active.usedHeightPx += topM + blockH;
      active.lastMarginBottomPx = bottomM;
    }
  }

  if (active.article.children.length > 0 || pages.length === 0) {
    finalizePage(active);
  }

  return pages;
}

function splitOversizedBlockByLines(
  block: HTMLElement,
  maxBodyHeightPx: number,
): HTMLElement[] {
  const totalH = getElementHeightPx(block);
  if (totalH <= maxBodyHeightPx || block.querySelector('table')) {
    return [block.cloneNode(true) as HTMLElement];
  }
  if (typeof document.createTreeWalker !== 'function' || typeof document.createRange !== 'function') {
    return [block.cloneNode(true) as HTMLElement];
  }

  const blockRect = block.getBoundingClientRect();
  if (blockRect.height <= 0) {
    return [block.cloneNode(true) as HTMLElement];
  }

  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  let splitTarget: { node: Text; offset: number } | null = null;
  let node: Node | null;

  while ((node = walker.nextNode())) {
    const textNode = node as Text;
    const len = textNode.data.length;
    if (len === 0) continue;
    const range = document.createRange();
    range.selectNodeContents(textNode);
    const rects = range.getClientRects();
    if (rects.length === 0) continue;
    const lastRect = rects[rects.length - 1];
    if (lastRect.bottom - blockRect.top <= maxBodyHeightPx) continue;

    // Binary search first character whose line bottom exceeds maxBodyHeightPx
    let lo = 0;
    let hi = len;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      range.setStart(textNode, 0);
      range.setEnd(textNode, Math.max(1, mid));
      const r = range.getClientRects();
      const bottom = r.length > 0 ? r[r.length - 1].bottom - blockRect.top : 0;
      if (bottom <= maxBodyHeightPx) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }
    const safeOffset = Math.max(0, lo - 1);
    if (safeOffset > 0) {
      splitTarget = { node: textNode, offset: safeOffset };
    }
    break;
  }

  if (!splitTarget) {
    return [block.cloneNode(true) as HTMLElement];
  }

  // Extract first part via Range clone/extract so inline spans remain intact
  const working = block.cloneNode(true) as HTMLElement;
  const origWalker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  const workWalker = document.createTreeWalker(working, NodeFilter.SHOW_TEXT);
  let targetWorkNode: Text | null = null;
  while (origWalker.nextNode() && workWalker.nextNode()) {
    if (origWalker.currentNode === splitTarget.node) {
      targetWorkNode = workWalker.currentNode as Text;
      break;
    }
  }
  if (!targetWorkNode) {
    return [working];
  }

  const headShell = block.cloneNode(false) as HTMLElement;
  const extractRange = document.createRange();
  extractRange.setStart(working, 0);
  extractRange.setEnd(targetWorkNode, splitTarget.offset);
  headShell.appendChild(extractRange.extractContents());

  return [headShell, working];
}
