import { zlibSync } from 'fflate';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import type {
  PDFOperatorList,
  PDFPageProxy,
} from 'pdfjs-dist/types/src/display/api';

const OPS = pdfjsLib.OPS;
const Util = pdfjsLib.Util;

// Matches pdfjs-dist DrawOPS enum inside OPS.constructPath data[0]
const DRAW_OP = {
  moveTo: 0,
  lineTo: 1,
  curveTo: 2,
  quadraticCurveTo: 3,
  closePath: 4,
} as const;

const IMAGE_KIND = {
  GRAYSCALE_1BPP: 1,
  RGB_24BPP: 2,
  RGBA_32BPP: 3,
} as const;

export interface PdfVectorLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  lineWidth: number;
}

export interface PdfFilledRect {
  xMin: number;
  yMin: number;
  xMax: number;
  yMax: number;
  color: string;
}

export interface PdfTextColorSample {
  x: number;
  y: number;
  color: string;
}

export interface PdfExtractedImage {
  xMin: number;
  yMin: number;
  xMax: number;
  yMax: number;
  pngBytes: Uint8Array;
  widthPx: number;
  heightPx: number;
}

export interface PdfPageGraphics {
  lines: PdfVectorLine[];
  filledRects: PdfFilledRect[];
  textColors: PdfTextColorSample[];
  images: PdfExtractedImage[];
}

interface GraphicsState {
  ctm: number[];
  fillColor: string | null;
  strokeColor: string | null;
  lineWidth: number;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i++) {
    out[4 + i] = type.charCodeAt(i);
  }
  out.set(data, 8);
  const crc = crc32(out.subarray(4, 8 + data.length));
  view.setUint32(8 + data.length, crc, false);
  return out;
}

/**
 * Pure-JS RGBA-to-PNG encoder using `fflate.zlibSync`. Works identically in
 * main thread, Web Workers, and Node/jsdom tests without needing `node-canvas`.
 */
export function encodeRgbaToPng(
  rgba: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
): Uint8Array {
  const stride = width * 4;
  const raw = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // Filter type 0 (None)
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), rowStart + 1);
  }

  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, width, false);
  ihdrView.setUint32(4, height, false);
  ihdr[8] = 8; // Bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlibSync(raw, { level: 1 });
  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdrChunk = makePngChunk('IHDR', ihdr);
  const idatChunk = makePngChunk('IDAT', compressed);
  const iendChunk = makePngChunk('IEND', new Uint8Array(0));

  const png = new Uint8Array(
    sig.length + ihdrChunk.length + idatChunk.length + iendChunk.length,
  );
  let offset = 0;
  png.set(sig, offset);
  offset += sig.length;
  png.set(ihdrChunk, offset);
  offset += ihdrChunk.length;
  png.set(idatChunk, offset);
  offset += idatChunk.length;
  png.set(iendChunk, offset);
  return png;
}

function toHexByte(n: number): string {
  const clamped = Math.max(0, Math.min(255, Math.round(n)));
  return clamped.toString(16).padStart(2, '0').toUpperCase();
}

export function normalizePdfColorHex(rawArgs: unknown[]): string | null {
  if (rawArgs.length === 0) return null;
  const first = rawArgs[0];

  if (typeof first === 'string') {
    const trimmed = first.trim();
    if (trimmed === 'transparent') return null;
    if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
      return trimmed.slice(1).toUpperCase();
    }
    const rgbMatch = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(trimmed);
    if (rgbMatch) {
      return `${toHexByte(Number(rgbMatch[1]))}${toHexByte(Number(rgbMatch[2]))}${toHexByte(Number(rgbMatch[3]))}`;
    }
  }

  // Handle [r, g, b] either 0..1 or 0..255
  const tuple = Array.isArray(first) ? first : rawArgs;
  if (tuple.length >= 3 && tuple.every((v) => typeof v === 'number')) {
    const [r, g, b] = tuple as number[];
    const scale = r <= 1 && g <= 1 && b <= 1 ? 255 : 1;
    return `${toHexByte(r * scale)}${toHexByte(g * scale)}${toHexByte(b * scale)}`;
  }

  return null;
}

function isNearWhiteHex(hex: string): boolean {
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  return r >= 250 && g >= 250 && b >= 250;
}

function applyPoint(x: number, y: number, m: readonly number[]): [number, number] {
  const pt = [x, y];
  Util.applyTransform(pt, m);
  return [pt[0], pt[1]];
}

function isStrokeOp(op: number): boolean {
  return (
    op === OPS.stroke ||
    op === OPS.closeStroke ||
    op === OPS.fillStroke ||
    op === OPS.eoFillStroke ||
    op === OPS.closeFillStroke ||
    op === OPS.closeEOFillStroke
  );
}

function isFillOp(op: number): boolean {
  return (
    op === OPS.fill ||
    op === OPS.eoFill ||
    op === OPS.fillStroke ||
    op === OPS.eoFillStroke ||
    op === OPS.closeFillStroke ||
    op === OPS.closeEOFillStroke
  );
}

function emitRectOrLine(
  xMin: number,
  yMin: number,
  xMax: number,
  yMax: number,
  paintOp: number,
  state: GraphicsState,
  lines: PdfVectorLine[],
  filledRects: PdfFilledRect[],
): void {
  const w = xMax - xMin;
  const h = yMax - yMin;
  if (w <= 0.1 && h <= 0.1) return;

  const thinThreshold = 3.2;
  const strokeColor = state.strokeColor ?? '000000';
  const fillColor = state.fillColor;

  // Thin filled or stroked rectangles act as horizontal/vertical borders
  if (h <= thinThreshold && w > thinThreshold) {
    const midY = (yMin + yMax) / 2;
    const color =
      isFillOp(paintOp) && fillColor && !isNearWhiteHex(fillColor)
        ? fillColor
        : strokeColor;
    if (!isNearWhiteHex(color)) {
      lines.push({
        x1: xMin,
        y1: midY,
        x2: xMax,
        y2: midY,
        color,
        lineWidth: Math.max(0.5, h),
      });
    }
    return;
  }

  if (w <= thinThreshold && h > thinThreshold) {
    const midX = (xMin + xMax) / 2;
    const color =
      isFillOp(paintOp) && fillColor && !isNearWhiteHex(fillColor)
        ? fillColor
        : strokeColor;
    if (!isNearWhiteHex(color)) {
      lines.push({
        x1: midX,
        y1: yMin,
        x2: midX,
        y2: yMax,
        color,
        lineWidth: Math.max(0.5, w),
      });
    }
    return;
  }

  if (isFillOp(paintOp) && fillColor && !isNearWhiteHex(fillColor)) {
    filledRects.push({ xMin, yMin, xMax, yMax, color: fillColor });
  }

  if (isStrokeOp(paintOp) && state.strokeColor && !isNearWhiteHex(state.strokeColor)) {
    const lw = Math.max(0.5, state.lineWidth);
    lines.push(
      { x1: xMin, y1: yMax, x2: xMax, y2: yMax, color: state.strokeColor, lineWidth: lw },
      { x1: xMin, y1: yMin, x2: xMax, y2: yMin, color: state.strokeColor, lineWidth: lw },
      { x1: xMin, y1: yMin, x2: xMin, y2: yMax, color: state.strokeColor, lineWidth: lw },
      { x1: xMax, y1: yMin, x2: xMax, y2: yMax, color: state.strokeColor, lineWidth: lw },
    );
  }
}

function processPathDrawData(
  drawData: ArrayLike<number>,
  paintOp: number,
  state: GraphicsState,
  lines: PdfVectorLine[],
  filledRects: PdfFilledRect[],
): void {
  let subStart: [number, number] | null = null;
  let lastPt: [number, number] | null = null;
  const subSegments: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let hasCurve = false;

  const trackPoint = (pt: [number, number]) => {
    if (pt[0] < minX) minX = pt[0];
    if (pt[1] < minY) minY = pt[1];
    if (pt[0] > maxX) maxX = pt[0];
    if (pt[1] > maxY) maxY = pt[1];
  };

  for (let i = 0; i < drawData.length; ) {
    const op = drawData[i++];
    if (op === DRAW_OP.moveTo) {
      const pt = applyPoint(drawData[i++], drawData[i++], state.ctm);
      subStart = pt;
      lastPt = pt;
      trackPoint(pt);
    } else if (op === DRAW_OP.lineTo) {
      const pt = applyPoint(drawData[i++], drawData[i++], state.ctm);
      if (lastPt) {
        subSegments.push({ x1: lastPt[0], y1: lastPt[1], x2: pt[0], y2: pt[1] });
      }
      lastPt = pt;
      trackPoint(pt);
    } else if (op === DRAW_OP.curveTo) {
      hasCurve = true;
      const p1 = applyPoint(drawData[i++], drawData[i++], state.ctm);
      const p2 = applyPoint(drawData[i++], drawData[i++], state.ctm);
      const p3 = applyPoint(drawData[i++], drawData[i++], state.ctm);
      trackPoint(p1);
      trackPoint(p2);
      trackPoint(p3);
      lastPt = p3;
    } else if (op === DRAW_OP.quadraticCurveTo) {
      hasCurve = true;
      const p1 = applyPoint(drawData[i++], drawData[i++], state.ctm);
      const p2 = applyPoint(drawData[i++], drawData[i++], state.ctm);
      trackPoint(p1);
      trackPoint(p2);
      lastPt = p2;
    } else if (op === DRAW_OP.closePath) {
      if (lastPt && subStart) {
        subSegments.push({
          x1: lastPt[0],
          y1: lastPt[1],
          x2: subStart[0],
          y2: subStart[1],
        });
        lastPt = subStart;
      }
    } else {
      break;
    }
  }

  if (!Number.isFinite(minX)) return;

  // Detect pure axis-aligned rectangle paths (4 segments forming box)
  const isSimpleRect =
    !hasCurve &&
    subSegments.length === 4 &&
    subSegments.every((s) => Math.abs(s.x1 - s.x2) <= 0.8 || Math.abs(s.y1 - s.y2) <= 0.8);

  if (isSimpleRect || (!hasCurve && isFillOp(paintOp) && !isStrokeOp(paintOp))) {
    emitRectOrLine(minX, minY, maxX, maxY, paintOp, state, lines, filledRects);
    return;
  }

  if (isFillOp(paintOp) && state.fillColor && !isNearWhiteHex(state.fillColor)) {
    filledRects.push({ xMin: minX, yMin: minY, xMax: maxX, yMax: maxY, color: state.fillColor });
  }

  if (isStrokeOp(paintOp) && state.strokeColor && !isNearWhiteHex(state.strokeColor)) {
    const lw = Math.max(0.5, state.lineWidth);
    for (const seg of subSegments) {
      const isHoriz = Math.abs(seg.y1 - seg.y2) <= 0.8 && Math.abs(seg.x2 - seg.x1) >= 2;
      const isVert = Math.abs(seg.x1 - seg.x2) <= 0.8 && Math.abs(seg.y2 - seg.y1) >= 2;
      if (isHoriz || isVert) {
        lines.push({
          x1: seg.x1,
          y1: seg.y1,
          x2: seg.x2,
          y2: seg.y2,
          color: state.strokeColor,
          lineWidth: lw,
        });
      }
    }
  }
}

interface RawPdfImageObject {
  width?: number;
  height?: number;
  kind?: number;
  data?: Uint8Array | Uint8ClampedArray;
  bitmap?: ImageBitmap;
}

async function resolvePageObject(
  page: PDFPageProxy,
  objId: string,
): Promise<RawPdfImageObject | null> {
  try {
    if (page.objs.has(objId)) {
      return page.objs.get(objId) as RawPdfImageObject;
    }
    return await new Promise<RawPdfImageObject | null>((resolve) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve(null);
        }
      }, 250);
      page.objs.get(objId, (val: unknown) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve((val as RawPdfImageObject) ?? null);
        }
      });
    });
  } catch {
    return null;
  }
}

async function imageObjectToPng(
  imgObj: RawPdfImageObject,
): Promise<{ pngBytes: Uint8Array; widthPx: number; heightPx: number } | null> {
  const width = Number(imgObj.width ?? 0);
  const height = Number(imgObj.height ?? 0);
  if (width < 2 || height < 2) return null;

  // Skip oversized full-page alpha/backdrop blanks later via caller thresholds; cap decode raster
  if (imgObj.data && imgObj.data.length > 0) {
    const pixelCount = width * height;
    const rgba = new Uint8ClampedArray(pixelCount * 4);
    const kind = imgObj.kind ?? IMAGE_KIND.RGBA_32BPP;

    if (kind === IMAGE_KIND.RGBA_32BPP && imgObj.data.length >= pixelCount * 4) {
      rgba.set(imgObj.data.subarray(0, pixelCount * 4));
    } else if (kind === IMAGE_KIND.RGB_24BPP && imgObj.data.length >= pixelCount * 3) {
      for (let i = 0, j = 0; i < pixelCount; i++, j += 3) {
        const k = i * 4;
        rgba[k] = imgObj.data[j];
        rgba[k + 1] = imgObj.data[j + 1];
        rgba[k + 2] = imgObj.data[j + 2];
        rgba[k + 3] = 255;
      }
    } else if (kind === IMAGE_KIND.GRAYSCALE_1BPP) {
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const bitIdx = y * width + x;
          const byteVal = imgObj.data[bitIdx >> 3] ?? 0;
          const bit = (byteVal >> (7 - (bitIdx & 7))) & 1;
          const v = bit ? 255 : 0;
          const k = bitIdx * 4;
          rgba[k] = v;
          rgba[k + 1] = v;
          rgba[k + 2] = v;
          rgba[k + 3] = 255;
        }
      }
    } else {
      return null;
    }

    return {
      pngBytes: encodeRgbaToPng(rgba, width, height),
      widthPx: width,
      heightPx: height,
    };
  }

  if (imgObj.bitmap) {
    try {
      if (typeof OffscreenCanvas !== 'undefined') {
        const canvas = new OffscreenCanvas(width, height);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(imgObj.bitmap, 0, 0, width, height);
          const blob = await canvas.convertToBlob({ type: 'image/png' });
          return {
            pngBytes: new Uint8Array(await blob.arrayBuffer()),
            widthPx: width,
            heightPx: height,
          };
        }
      }
      if (typeof document !== 'undefined') {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(imgObj.bitmap, 0, 0, width, height);
          const blob = await new Promise<Blob | null>((res) =>
            canvas.toBlob(res, 'image/png'),
          );
          if (blob) {
            return {
              pngBytes: new Uint8Array(await blob.arrayBuffer()),
              widthPx: width,
              heightPx: height,
            };
          }
        }
      }
    } catch {
      return null;
    }
  }

  return null;
}

/**
 * Extract vector lines, filled rectangles (shading), text fill colors, and
 * embedded raster images from a PDF page using `getOperatorList()` with a CTM stack.
 */
export async function extractPdfPageGraphics(
  page: PDFPageProxy,
  pageWidthPt: number,
  pageHeightPt: number,
): Promise<PdfPageGraphics> {
  const lines: PdfVectorLine[] = [];
  const filledRects: PdfFilledRect[] = [];
  const textColors: PdfTextColorSample[] = [];
  const images: PdfExtractedImage[] = [];

  if (typeof page.getOperatorList !== 'function') {
    return { lines, filledRects, textColors, images };
  }

  let opList: PDFOperatorList;
  try {
    opList = await page.getOperatorList();
  } catch {
    return { lines, filledRects, textColors, images };
  }

  const stack: GraphicsState[] = [];
  let state: GraphicsState = {
    ctm: [1, 0, 0, 1, 0, 0],
    fillColor: '000000',
    strokeColor: '000000',
    lineWidth: 1,
  };

  let textMatrix = [1, 0, 0, 1, 0, 0];
  let lineX = 0;
  let lineY = 0;
  let textLeading = 0;
  let pendingRect: [number, number, number, number] | null = null;
  const pendingImageRefs: Array<{
    objId?: string;
    inlineData?: RawPdfImageObject;
    xMin: number;
    yMin: number;
    xMax: number;
    yMax: number;
  }> = [];

  const { fnArray, argsArray } = opList;

  for (let i = 0; i < fnArray.length; i++) {
    const fn = fnArray[i];
    const args = Array.isArray(argsArray[i]) ? argsArray[i] : [];

    switch (fn) {
      case OPS.save:
        stack.push({
          ctm: [...state.ctm],
          fillColor: state.fillColor,
          strokeColor: state.strokeColor,
          lineWidth: state.lineWidth,
        });
        break;

      case OPS.restore: {
        const prev = stack.pop();
        if (prev) state = prev;
        break;
      }

      case OPS.transform: {
        if (args.length >= 6) {
          state.ctm = Util.transform(state.ctm, args.slice(0, 6));
        }
        break;
      }

      case OPS.paintFormXObjectBegin: {
        stack.push({
          ctm: [...state.ctm],
          fillColor: state.fillColor,
          strokeColor: state.strokeColor,
          lineWidth: state.lineWidth,
        });
        const matrix = args[0];
        if (Array.isArray(matrix) && matrix.length >= 6) {
          state.ctm = Util.transform(state.ctm, matrix.slice(0, 6));
        }
        break;
      }

      case OPS.paintFormXObjectEnd: {
        const prev = stack.pop();
        if (prev) state = prev;
        break;
      }

      case OPS.setLineWidth:
        if (typeof args[0] === 'number') {
          state.lineWidth = Math.max(0.25, args[0]);
        }
        break;

      case OPS.setFillRGBColor:
        state.fillColor = normalizePdfColorHex(args);
        break;

      case OPS.setStrokeRGBColor:
        state.strokeColor = normalizePdfColorHex(args);
        break;

      case OPS.setFillGray:
        if (typeof args[0] === 'number') {
          const g = Math.max(0, Math.min(1, args[0])) * 255;
          const h = toHexByte(g);
          state.fillColor = `${h}${h}${h}`;
        }
        break;

      case OPS.setStrokeGray:
        if (typeof args[0] === 'number') {
          const g = Math.max(0, Math.min(1, args[0])) * 255;
          const h = toHexByte(g);
          state.strokeColor = `${h}${h}${h}`;
        }
        break;

      case OPS.setFillTransparent:
        state.fillColor = null;
        break;

      case OPS.setStrokeTransparent:
        state.strokeColor = null;
        break;

      case OPS.beginText:
        textMatrix = [1, 0, 0, 1, 0, 0];
        lineX = 0;
        lineY = 0;
        break;

      case OPS.setLeading:
        if (typeof args[0] === 'number') textLeading = args[0];
        break;

      case OPS.setTextMatrix: {
        const mat = Array.isArray(args[0]) ? args[0] : args;
        if (mat.length >= 6) {
          textMatrix = mat.slice(0, 6);
          lineX = 0;
          lineY = 0;
        }
        break;
      }

      case OPS.moveText:
        lineX += Number(args[0] ?? 0);
        lineY += Number(args[1] ?? 0);
        break;

      case OPS.setLeadingMoveText:
        textLeading = -Number(args[1] ?? 0);
        lineX += Number(args[0] ?? 0);
        lineY += Number(args[1] ?? 0);
        break;

      case OPS.nextLine:
        lineY += textLeading;
        break;

      case OPS.showText:
      case OPS.showSpacedText:
      case OPS.nextLineShowText:
      case OPS.nextLineSetSpacingShowText: {
        if (fn === OPS.nextLineShowText || fn === OPS.nextLineSetSpacingShowText) {
          lineY += textLeading;
        }
        if (state.fillColor) {
          const p = applyPoint(lineX, lineY, textMatrix);
          const absP = applyPoint(p[0], p[1], state.ctm);
          textColors.push({
            x: absP[0],
            y: absP[1],
            color: state.fillColor,
          });
        }
        break;
      }

      case OPS.rectangle: {
        if (args.length >= 4) {
          const [rx, ry, rw, rh] = args.map(Number);
          const p1 = applyPoint(rx, ry, state.ctm);
          const p2 = applyPoint(rx + rw, ry + rh, state.ctm);
          pendingRect = [
            Math.min(p1[0], p2[0]),
            Math.min(p1[1], p2[1]),
            Math.max(p1[0], p2[0]),
            Math.max(p1[1], p2[1]),
          ];
        }
        break;
      }

      case OPS.stroke:
      case OPS.closeStroke:
      case OPS.fill:
      case OPS.eoFill:
      case OPS.fillStroke:
      case OPS.eoFillStroke:
      case OPS.closeFillStroke:
      case OPS.closeEOFillStroke: {
        if (pendingRect) {
          emitRectOrLine(
            pendingRect[0],
            pendingRect[1],
            pendingRect[2],
            pendingRect[3],
            fn,
            state,
            lines,
            filledRects,
          );
          pendingRect = null;
        }
        break;
      }

      case OPS.endPath:
        pendingRect = null;
        break;

      case OPS.constructPath: {
        const paintOp = Number(args[0] ?? 0);
        const dataArr = Array.isArray(args[1]) ? args[1] : [];
        const drawData = dataArr[0];
        if (drawData && typeof drawData.length === 'number') {
          processPathDrawData(drawData, paintOp, state, lines, filledRects);
        }
        break;
      }

      case OPS.paintImageXObject:
      case OPS.paintInlineImageXObject: {
        const p1 = applyPoint(0, 0, state.ctm);
        const p2 = applyPoint(1, 1, state.ctm);
        const xMin = Math.min(p1[0], p2[0]);
        const yMin = Math.min(p1[1], p2[1]);
        const xMax = Math.max(p1[0], p2[0]);
        const yMax = Math.max(p1[1], p2[1]);
        const w = xMax - xMin;
        const h = yMax - yMin;

        // Ignore tiny 1-3pt spacers or full-page background covers (>96% page area)
        const coversWholePage =
          pageWidthPt > 0 &&
          pageHeightPt > 0 &&
          w >= pageWidthPt * 0.96 &&
          h >= pageHeightPt * 0.96;

        if (w >= 8 && h >= 8 && !coversWholePage) {
          if (fn === OPS.paintImageXObject && typeof args[0] === 'string') {
            pendingImageRefs.push({ objId: args[0], xMin, yMin, xMax, yMax });
          } else if (
            fn === OPS.paintInlineImageXObject &&
            args[0] &&
            typeof args[0] === 'object'
          ) {
            pendingImageRefs.push({
              inlineData: args[0] as RawPdfImageObject,
              xMin,
              yMin,
              xMax,
              yMax,
            });
          }
        }
        break;
      }
    }
  }

  // Filter out full-page white/background boxes
  const cleanFilledRects = filledRects.filter((r) => {
    const rw = r.xMax - r.xMin;
    const rh = r.yMax - r.yMin;
    if (
      pageWidthPt > 0 &&
      pageHeightPt > 0 &&
      rw >= pageWidthPt * 0.95 &&
      rh >= pageHeightPt * 0.95
    ) {
      return false;
    }
    return rw >= 4 && rh >= 4;
  });

  // Resolve and encode raster images
  for (const ref of pendingImageRefs) {
    const imgObj = ref.inlineData
      ? ref.inlineData
      : ref.objId
        ? await resolvePageObject(page, ref.objId)
        : null;
    if (!imgObj) continue;

    const encoded = await imageObjectToPng(imgObj);
    if (!encoded) continue;

    images.push({
      xMin: ref.xMin,
      yMin: ref.yMin,
      xMax: ref.xMax,
      yMax: ref.yMax,
      pngBytes: encoded.pngBytes,
      widthPx: encoded.widthPx,
      heightPx: encoded.heightPx,
    });
  }

  return {
    lines,
    filledRects: cleanFilledRects,
    textColors,
    images,
  };
}
