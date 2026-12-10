import type { StructTreeContent, StructTreeNode } from 'pdfjs-dist/types/src/display/api';

export interface McidTableCellContext {
  tableId: number;
  rowIndex: number;
  colIndex: number;
  isHeader: boolean;
  colSpan: number;
  rowSpan: number;
  cellOrder: number;
}

export interface McidListContext {
  ordered: boolean;
  level: number;
  isLabel: boolean;
  itemId: string;
}

export interface McidSemanticInfo {
  headingLevel?: 1 | 2 | 3;
  listInfo?: McidListContext;
  tableCell?: McidTableCellContext;
  paragraphKey?: string;
}

export interface PdfLinkBox {
  xMin: number;
  yMin: number;
  xMax: number;
  yMax: number;
  url: string;
}

const HEADING_ROLE_RE = /^H([1-6])?$/i;
const SAFE_LINK_PROTOCOL_RE = /^(https?:|mailto:|tel:)/i;

function isStructTreeNode(
  node: StructTreeNode | StructTreeContent,
): node is StructTreeNode {
  return 'role' in node && Array.isArray(node.children);
}

function isStructTreeContent(
  node: StructTreeNode | StructTreeContent,
): node is StructTreeContent {
  return 'id' in node && typeof node.id === 'string' && !('role' in node);
}

function parseHeadingRole(role: string): 1 | 2 | 3 | undefined {
  const m = HEADING_ROLE_RE.exec(role.trim());
  if (!m) return undefined;
  const level = m[1] ? Number(m[1]) : 1;
  if (level <= 1) return 1;
  if (level === 2) return 2;
  return 3;
}

interface TraversalState {
  headingLevel?: 1 | 2 | 3;
  listDepth: number;
  listOrdered: boolean;
  listItemId?: string;
  isListLabel: boolean;
  tableCell?: McidTableCellContext;
  paragraphKey?: string;
}

/**
 * Walk a PDF page's accessibility structure tree (`getStructTree()`) and map
 * each `StructTreeContent.id` (matching `TextMarkedContent.id`) to its nearest
 * semantic block roles (heading, list, paragraph, table cell with span).
 */
export function mapStructTreeToMcids(
  structTree: StructTreeNode | null | undefined,
): Map<string, McidSemanticInfo> {
  const mcidMap = new Map<string, McidSemanticInfo>();
  if (!structTree) return mcidMap;

  let nextTableId = 1;
  let nextParagraphId = 1;
  let nextListItemId = 1;
  let nextCellOrder = 1;

  // Per-table row/col occupancy to keep column indices accurate with rowSpan
  const tableStateMap = new Map<
    number,
    { rowIndex: number; occupied: Map<string, boolean> }
  >();

  const walk = (node: StructTreeNode | StructTreeContent, state: TraversalState): void => {
    if (isStructTreeContent(node)) {
      if (node.id) {
        mcidMap.set(node.id, {
          headingLevel: state.headingLevel,
          listInfo: state.listItemId
            ? {
                ordered: state.listOrdered,
                level: Math.max(0, state.listDepth - 1),
                isLabel: state.isListLabel,
                itemId: state.listItemId,
              }
            : undefined,
          tableCell: state.tableCell,
          paragraphKey: state.paragraphKey,
        });
      }
      return;
    }

    if (!isStructTreeNode(node)) return;

    const role = (node.role ?? '').trim();
    const upperRole = role.toUpperCase();
    const nextState: TraversalState = { ...state };

    const heading = parseHeadingRole(role);
    if (heading !== undefined) {
      nextState.headingLevel = heading;
      nextState.paragraphKey = `h-${nextParagraphId++}`;
    } else if (upperRole === 'P' || upperRole === 'CAPTION' || upperRole === 'BLOCKQUOTE') {
      nextState.paragraphKey = `p-${nextParagraphId++}`;
    } else if (upperRole === 'L') {
      nextState.listDepth = state.listDepth + 1;
      // Default unordered; ordered list items may still be detected by marker regex
      nextState.listOrdered = false;
    } else if (upperRole === 'LI') {
      nextState.listItemId = `li-${nextListItemId++}`;
      nextState.paragraphKey = nextState.listItemId;
    } else if (upperRole === 'LBL') {
      nextState.isListLabel = true;
    } else if (upperRole === 'LBODY') {
      nextState.isListLabel = false;
    } else if (upperRole === 'TABLE') {
      const tableId = nextTableId++;
      tableStateMap.set(tableId, { rowIndex: -1, occupied: new Map() });
      nextState.tableCell = {
        tableId,
        rowIndex: 0,
        colIndex: 0,
        isHeader: false,
        colSpan: 1,
        rowSpan: 1,
        cellOrder: 0,
      };
    } else if (upperRole === 'TR' && state.tableCell) {
      const tState = tableStateMap.get(state.tableCell.tableId);
      if (tState) {
        tState.rowIndex += 1;
        nextState.tableCell = {
          ...state.tableCell,
          rowIndex: tState.rowIndex,
          colIndex: 0,
        };
      }
    } else if ((upperRole === 'TH' || upperRole === 'TD') && state.tableCell) {
      const tState = tableStateMap.get(state.tableCell.tableId);
      if (tState) {
        const r = tState.rowIndex >= 0 ? tState.rowIndex : 0;
        let col = 0;
        while (tState.occupied.get(`${r}:${col}`)) {
          col++;
        }
        const colSpan = Math.max(1, Number(node.colSpan ?? 1) || 1);
        const rowSpan = Math.max(1, Number(node.rowSpan ?? 1) || 1);
        for (let dr = 0; dr < rowSpan; dr++) {
          for (let dc = 0; dc < colSpan; dc++) {
            tState.occupied.set(`${r + dr}:${col + dc}`, true);
          }
        }
        nextState.tableCell = {
          tableId: state.tableCell.tableId,
          rowIndex: r,
          colIndex: col,
          isHeader: upperRole === 'TH',
          colSpan,
          rowSpan,
          cellOrder: nextCellOrder++,
        };
        nextState.paragraphKey = `cell-${nextState.tableCell.cellOrder}`;
      }
    }

    for (const child of node.children) {
      walk(child, nextState);
    }
  };

  walk(structTree, {
    listDepth: 0,
    listOrdered: false,
    isListLabel: false,
  });

  return mcidMap;
}

/**
 * Extract safe clickable external link annotations (`Subtype === 'Link'`)
 * in PDF user-space coordinates.
 */
export function extractLinkAnnotations(
  annotations: readonly unknown[],
): PdfLinkBox[] {
  const links: PdfLinkBox[] = [];

  for (const raw of annotations) {
    if (!raw || typeof raw !== 'object') continue;
    const annot = raw as Record<string, unknown>;
    const subtype = typeof annot.subtype === 'string' ? annot.subtype : '';
    const isLink = subtype === 'Link' || annot.annotationType === 2;
    if (!isLink) continue;

    const url = typeof annot.url === 'string' ? annot.url.trim() : '';
    if (!url || !SAFE_LINK_PROTOCOL_RE.test(url)) continue;

    const rect = annot.rect;
    if (!Array.isArray(rect) || rect.length < 4) continue;
    const x1 = Number(rect[0]);
    const y1 = Number(rect[1]);
    const x2 = Number(rect[2]);
    const y2 = Number(rect[3]);
    if (
      !Number.isFinite(x1) ||
      !Number.isFinite(y1) ||
      !Number.isFinite(x2) ||
      !Number.isFinite(y2)
    ) {
      continue;
    }

    links.push({
      xMin: Math.min(x1, x2),
      yMin: Math.min(y1, y2),
      xMax: Math.max(x1, x2),
      yMax: Math.max(y1, y2),
      url,
    });
  }

  return links;
}

/**
 * Match a positioned text box to the best overlapping link annotation, if any.
 */
export function findMatchingLinkUrl(
  box: { x: number; y: number; width: number; height: number },
  links: readonly PdfLinkBox[],
): string | undefined {
  if (links.length === 0) return undefined;

  const boxLeft = box.x;
  const boxRight = box.x + Math.max(1, box.width);
  const boxBottom = box.y - box.height * 0.25;
  const boxTop = box.y + box.height * 0.95;
  const centerX = (boxLeft + boxRight) / 2;
  const centerY = (boxBottom + boxTop) / 2;

  for (const link of links) {
    if (
      centerX >= link.xMin - 2 &&
      centerX <= link.xMax + 2 &&
      centerY >= link.yMin - 2 &&
      centerY <= link.yMax + 2
    ) {
      return link.url;
    }

    const overlapX = Math.max(0, Math.min(boxRight, link.xMax) - Math.max(boxLeft, link.xMin));
    const overlapY = Math.max(0, Math.min(boxTop, link.yMax) - Math.max(boxBottom, link.yMin));
    const widthRatio = overlapX / Math.max(1, boxRight - boxLeft);
    if (overlapY > 0 && widthRatio >= 0.4) {
      return link.url;
    }
  }

  return undefined;
}
