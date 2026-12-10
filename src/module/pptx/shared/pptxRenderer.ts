import html2canvas from 'html2canvas-pro';
import {
  PDFDocument,
  rgb,
  StandardFonts,
  type PDFFont,
  type PDFImage,
  type PDFPage,
} from 'pdf-lib';
import { getBaseFileName, padPageNumber } from '../../pdf/shared/downloadUtils';
import {
  compressZlib,
  drawFlateImageOnPdfPage,
} from '../../shared/bufferUtils';
import { readBlobAsArrayBuffer } from '../../shared/fileReaderUtils';
import { createYieldController, throwIfAborted } from '../../shared/yieldToMain';
import {
  ConverterError,
  type ConvertedArtifact,
  type ProgressCallback,
} from '../../types';
import { blendOverWhite, rgbaToCss, type RgbaColor } from './pptxColor';
import {
  bytesToBase64,
  type ArrowType,
  type ParsedFill,
  type ParsedParagraph,
  type ParsedPresentation,
  type ParsedSlide,
  type ParsedStroke,
  type ParsedTextBody,
  type PptxChartElement,
  type PptxGroupElement,
  type PptxImageElement,
  type PptxShapeElement,
  type PptxTableElement,
  type SlideElement,
  type Transform2D,
} from './pptxParser';

export type PptxPdfPageSize = 'auto' | 'a4' | 'letter';
export type PptxPdfQuality = 'standard' | 'high' | 'lossless';

export interface RenderPptxToImagesOptions {
  mimeType: 'image/jpeg' | 'image/png';
  extension: 'jpg' | 'png';
  scale?: number;
  quality?: number;
  transparentBackground?: boolean;
}

export interface RenderPptxToPdfOptions {
  pageSize?: PptxPdfPageSize;
  quality?: PptxPdfQuality;
}

const PDF_QUALITY_SETTINGS: Record<
  PptxPdfQuality,
  { scale: number; mime: 'image/jpeg' | 'image/png'; jpegQuality?: number }
> = {
  standard: { scale: 1.5, mime: 'image/jpeg', jpegQuality: 0.9 },
  high: { scale: 2, mime: 'image/jpeg', jpegQuality: 0.95 },
  lossless: { scale: 2, mime: 'image/png' },
};

const TARGET_PAGE_DIMENSIONS: Record<'a4' | 'letter', [number, number]> = {
  a4: [595.28, 841.89],
  letter: [612, 792],
};

const SVG_NS = 'http://www.w3.org/2000/svg';

let svgUidCounter = 0;
function nextSvgUid(prefix: string): string {
  svgUidCounter = (svgUidCounter + 1) % 1_000_000;
  return `${prefix}-${svgUidCounter}`;
}

function buildTransformCss(t: Transform2D): string {
  const parts: string[] = [];
  if (Math.abs(t.rotDeg) > 0.01) parts.push(`rotate(${t.rotDeg}deg)`);
  if (t.flipH) parts.push('scaleX(-1)');
  if (t.flipV) parts.push('scaleY(-1)');
  return parts.join(' ');
}

function formatAutoNumber(type: string, value: number): string {
  if (type.startsWith('alphaLc')) {
    const code = 97 + ((value - 1) % 26);
    return `${String.fromCharCode(code)}.`;
  }
  if (type.startsWith('alphaUc')) {
    const code = 65 + ((value - 1) % 26);
    return `${String.fromCharCode(code)}.`;
  }
  return `${value}.`;
}

function applyFillToCss(el: HTMLElement, fill: ParsedFill): void {
  if (fill.type === 'solid') {
    el.style.backgroundColor = rgbaToCss(fill.color);
  } else if (fill.type === 'gradient' && fill.stops.length > 0) {
    const stopsCss = fill.stops
      .map((s) => `${rgbaToCss(s.color)} ${Math.round(s.pos * 100)}%`)
      .join(', ');
    el.style.backgroundImage = fill.radial
      ? `radial-gradient(circle, ${stopsCss})`
      : `linear-gradient(${Math.round(fill.angleDeg)}deg, ${stopsCss})`;
  } else if (fill.type === 'image') {
    el.style.backgroundImage = `url("${fill.dataUrl}")`;
    el.style.backgroundSize = 'cover';
    el.style.backgroundPosition = 'center';
    el.style.backgroundRepeat = 'no-repeat';
  }
}

function renderTextBodyDom(textBody: ParsedTextBody): HTMLDivElement {
  const box = document.createElement('div');
  box.style.position = 'absolute';
  box.style.inset = '0';
  box.style.display = 'flex';
  box.style.flexDirection = 'column';
  box.style.justifyContent =
    textBody.anchor === 'middle'
      ? 'center'
      : textBody.anchor === 'bottom'
        ? 'flex-end'
        : 'flex-start';
  box.style.padding = `${textBody.padTopPx}px ${textBody.padRightPx}px ${textBody.padBottomPx}px ${textBody.padLeftPx}px`;
  box.style.boxSizing = 'border-box';
  box.style.overflow = 'visible';
  box.style.pointerEvents = 'none';

  for (const para of textBody.paragraphs) {
    const pEl = document.createElement('div');
    pEl.style.textAlign = para.align;
    pEl.style.marginTop = `${para.spaceBeforePt * 1.333}px`;
    pEl.style.marginBottom = `${para.spaceAfterPt * 1.333}px`;
    pEl.style.lineHeight = String(para.lineHeight);
    pEl.style.whiteSpace = textBody.wrap ? 'pre-wrap' : 'pre';
    pEl.style.wordBreak = 'break-word';

    const effectiveMarginLeft = Math.max(0, para.marginLeftPx + Math.min(0, para.indentPx));
    if (effectiveMarginLeft > 0) {
      pEl.style.paddingLeft = `${effectiveMarginLeft}px`;
    }

    const bulletText = para.bulletChar
      ? `${para.bulletChar} `
      : para.bulletAutoNum
        ? `${formatAutoNumber(
            para.bulletAutoNum.type,
            para.bulletAutoNum.startAt + para.bulletAutoNum.index - 1,
          )} `
        : null;

    if (bulletText) {
      const bulletSpan = document.createElement('span');
      bulletSpan.textContent = bulletText;
      const firstRun = para.runs[0];
      if (firstRun) {
        bulletSpan.style.fontFamily = firstRun.fontFamily;
        bulletSpan.style.fontSize = `${firstRun.fontSizePt * 1.333}px`;
        bulletSpan.style.color = rgbaToCss(para.bulletColor ?? firstRun.color);
      }
      pEl.appendChild(bulletSpan);
    }

    const hasNonEmptyRun = para.runs.some((r) => r.text.length > 0);
    if (!hasNonEmptyRun) {
      const spacer = document.createElement('span');
      spacer.textContent = '\u00A0';
      const firstRun = para.runs[0];
      spacer.style.fontSize = `${(firstRun?.fontSizePt ?? 14) * 1.333}px`;
      pEl.appendChild(spacer);
    } else {
      for (const run of para.runs) {
        if (run.isBreak) {
          pEl.appendChild(document.createElement('br'));
          continue;
        }
        if (!run.text) continue;

        const span = document.createElement('span');
        span.textContent = run.text;
        span.style.fontFamily = `${run.fontFamily}, Arial, sans-serif`;
        const fontPx =
          run.baseline !== 0
            ? run.fontSizePt * 1.333 * 0.7
            : run.fontSizePt * 1.333;
        span.style.fontSize = `${fontPx}px`;
        if (run.bold) span.style.fontWeight = '700';
        if (run.italic) span.style.fontStyle = 'italic';
        const decorations: string[] = [];
        if (run.underline) decorations.push('underline');
        if (run.strike) decorations.push('line-through');
        if (decorations.length > 0) {
          span.style.textDecoration = decorations.join(' ');
        }
        if (run.baseline > 0) span.style.verticalAlign = 'super';
        if (run.baseline < 0) span.style.verticalAlign = 'sub';
        span.style.color = rgbaToCss(run.color);
        pEl.appendChild(span);
      }
    }

    box.appendChild(pEl);
  }

  return box;
}

function createArrowMarker(
  defs: SVGDefsElement,
  markerId: string,
  arrowType: ArrowType,
  colorCss: string,
  isStart: boolean,
): void {
  const marker = document.createElementNS(SVG_NS, 'marker');
  marker.setAttribute('id', markerId);
  marker.setAttribute('viewBox', '0 0 10 10');
  marker.setAttribute('refX', isStart ? '2' : '8');
  marker.setAttribute('refY', '5');
  marker.setAttribute('markerWidth', '6');
  marker.setAttribute('markerHeight', '6');
  marker.setAttribute('orient', 'auto-start-reverse');

  if (arrowType === 'oval') {
    const circle = document.createElementNS(SVG_NS, 'circle');
    circle.setAttribute('cx', '5');
    circle.setAttribute('cy', '5');
    circle.setAttribute('r', '3.5');
    circle.setAttribute('fill', colorCss);
    marker.appendChild(circle);
  } else if (arrowType === 'diamond') {
    const poly = document.createElementNS(SVG_NS, 'polygon');
    poly.setAttribute('points', '5,1 9,5 5,9 1,5');
    poly.setAttribute('fill', colorCss);
    marker.appendChild(poly);
  } else if (arrowType === 'open') {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', 'M 2 2 L 8 5 L 2 8');
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', colorCss);
    path.setAttribute('stroke-width', '1.8');
    marker.appendChild(path);
  } else {
    const poly = document.createElementNS(SVG_NS, 'polygon');
    poly.setAttribute('points', '1,1.5 9,5 1,8.5');
    poly.setAttribute('fill', colorCss);
    marker.appendChild(poly);
  }

  defs.appendChild(marker);
}

function renderShapeDom(shape: PptxShapeElement): HTMLDivElement {
  const wrapper = document.createElement('div');
  wrapper.style.position = 'absolute';
  wrapper.style.left = `${shape.transform.x}px`;
  wrapper.style.top = `${shape.transform.y}px`;
  wrapper.style.width = `${Math.max(1, shape.transform.w)}px`;
  wrapper.style.height = `${Math.max(1, shape.transform.h)}px`;
  const transformCss = buildTransformCss(shape.transform);
  if (transformCss) {
    wrapper.style.transform = transformCss;
    wrapper.style.transformOrigin = 'center center';
  }

  const w = Math.max(1, shape.transform.w);
  const h = Math.max(1, shape.transform.h);

  const hasVisibleFill = shape.fill.type !== 'none' && !shape.isLineOnly;
  const hasVisibleStroke = shape.stroke !== null;

  const canUseCssBox =
    !shape.isLineOnly &&
    (shape.preset === 'rect' ||
      shape.preset === 'roundRect' ||
      shape.preset === 'ellipse') &&
    (!shape.stroke ||
      (!shape.stroke.headArrow &&
        !shape.stroke.tailArrow &&
        shape.stroke.dash !== 'dashDot'));

  if ((hasVisibleFill || hasVisibleStroke) && canUseCssBox) {
    const bgLayer = document.createElement('div');
    bgLayer.style.position = 'absolute';
    bgLayer.style.inset = '0';
    bgLayer.style.boxSizing = 'border-box';
    bgLayer.style.overflow = 'hidden';

    if (shape.preset === 'ellipse') {
      bgLayer.style.borderRadius = '50%';
    } else if (shape.preset === 'roundRect') {
      const r = Math.round(Math.min(w, h) * 0.12);
      bgLayer.style.borderRadius = `${r}px`;
    }

    if (hasVisibleFill) {
      if (shape.fill.type === 'solid') {
        bgLayer.style.backgroundColor = rgbaToCss(shape.fill.color);
      } else if (shape.fill.type === 'gradient' && shape.fill.stops.length > 0) {
        const stopStr = shape.fill.stops
          .map((s) => `${rgbaToCss(s.color)} ${Math.round(s.pos * 100)}%`)
          .join(', ');
        bgLayer.style.backgroundImage = shape.fill.radial
          ? `radial-gradient(circle, ${stopStr})`
          : `linear-gradient(${shape.fill.angleDeg}deg, ${stopStr})`;
      } else if (shape.fill.type === 'image') {
        bgLayer.style.backgroundImage = `url("${shape.fill.dataUrl}")`;
        bgLayer.style.backgroundSize = 'cover';
        bgLayer.style.backgroundPosition = 'center';
      }
    }

    if (shape.stroke) {
      const style =
        shape.stroke.dash === 'dash'
          ? 'dashed'
          : shape.stroke.dash === 'dot'
            ? 'dotted'
            : 'solid';
      bgLayer.style.border = `${shape.stroke.widthPx}px ${style} ${rgbaToCss(shape.stroke.color)}`;
    }

    wrapper.appendChild(bgLayer);
  } else if (hasVisibleFill || hasVisibleStroke) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svg.setAttribute('width', String(w));
    svg.setAttribute('height', String(h));
    svg.style.position = 'absolute';
    svg.style.inset = '0';
    svg.style.overflow = 'visible';

    const defs = document.createElementNS(SVG_NS, 'defs');
    let fillAttr = 'none';

    if (hasVisibleFill) {
      if (shape.fill.type === 'solid') {
        fillAttr = rgbaToCss(shape.fill.color);
      } else if (shape.fill.type === 'gradient' && shape.fill.stops.length > 0) {
        const gradId = nextSvgUid('grad');
        const rad = ((shape.fill.angleDeg - 90) * Math.PI) / 180;
        const x1 = 50 - Math.cos(rad) * 50;
        const y1 = 50 - Math.sin(rad) * 50;
        const x2 = 50 + Math.cos(rad) * 50;
        const y2 = 50 + Math.sin(rad) * 50;
        const lg = document.createElementNS(SVG_NS, 'linearGradient');
        lg.setAttribute('id', gradId);
        lg.setAttribute('x1', `${x1}%`);
        lg.setAttribute('y1', `${y1}%`);
        lg.setAttribute('x2', `${x2}%`);
        lg.setAttribute('y2', `${y2}%`);
        for (const stop of shape.fill.stops) {
          const st = document.createElementNS(SVG_NS, 'stop');
          st.setAttribute('offset', `${Math.round(stop.pos * 100)}%`);
          st.setAttribute('stop-color', rgbaToCss(stop.color));
          lg.appendChild(st);
        }
        defs.appendChild(lg);
        fillAttr = `url(#${gradId})`;
      } else if (shape.fill.type === 'image') {
        const patId = nextSvgUid('pat');
        const pat = document.createElementNS(SVG_NS, 'pattern');
        pat.setAttribute('id', patId);
        pat.setAttribute('patternUnits', 'objectBoundingBox');
        pat.setAttribute('width', '1');
        pat.setAttribute('height', '1');
        const img = document.createElementNS(SVG_NS, 'image');
        // Serialized SVGs in html2canvas cannot load blob: URLs; convert lazily to data: URL
        const href = shape.fill.dataUrl.startsWith('blob:')
          ? `data:${shape.fill.mimeType};base64,${bytesToBase64(shape.fill.bytes)}`
          : shape.fill.dataUrl;
        img.setAttribute('href', href);
        img.setAttribute('width', String(w));
        img.setAttribute('height', String(h));
        img.setAttribute('preserveAspectRatio', 'xMidYMid slice');
        pat.appendChild(img);
        defs.appendChild(pat);
        fillAttr = `url(#${patId})`;
      }
    }

    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', shape.pathD);
    path.setAttribute('fill', fillAttr);

    if (shape.stroke) {
      const strokeCss = rgbaToCss(shape.stroke.color);
      path.setAttribute('stroke', strokeCss);
      path.setAttribute('stroke-width', String(shape.stroke.widthPx));
      if (shape.stroke.dash === 'dash') {
        path.setAttribute('stroke-dasharray', `${shape.stroke.widthPx * 4} ${shape.stroke.widthPx * 2.5}`);
      } else if (shape.stroke.dash === 'dot') {
        path.setAttribute('stroke-dasharray', `${shape.stroke.widthPx * 1.2} ${shape.stroke.widthPx * 2}`);
      } else if (shape.stroke.dash === 'dashDot') {
        path.setAttribute(
          'stroke-dasharray',
          `${shape.stroke.widthPx * 4} ${shape.stroke.widthPx * 2} ${shape.stroke.widthPx * 1.2} ${shape.stroke.widthPx * 2}`,
        );
      }

      if (shape.stroke.headArrow) {
        const mId = nextSvgUid('arr-start');
        createArrowMarker(defs, mId, shape.stroke.headArrow, strokeCss, true);
        path.setAttribute('marker-start', `url(#${mId})`);
      }
      if (shape.stroke.tailArrow) {
        const mId = nextSvgUid('arr-end');
        createArrowMarker(defs, mId, shape.stroke.tailArrow, strokeCss, false);
        path.setAttribute('marker-end', `url(#${mId})`);
      }
    }

    if (defs.childNodes.length > 0) {
      svg.appendChild(defs);
    }
    svg.appendChild(path);
    wrapper.appendChild(svg);
  }

  if (shape.textBody) {
    const textEl = renderTextBodyDom(shape.textBody);
    // Counter-flip text if shape itself is flipped so text remains readable
    if (shape.transform.flipH || shape.transform.flipV) {
      const flips: string[] = [];
      if (shape.transform.flipH) flips.push('scaleX(-1)');
      if (shape.transform.flipV) flips.push('scaleY(-1)');
      textEl.style.transform = flips.join(' ');
    }
    wrapper.appendChild(textEl);
  }

  return wrapper;
}

function renderImageDom(imgEl: PptxImageElement): HTMLDivElement {
  const wrapper = document.createElement('div');
  wrapper.style.position = 'absolute';
  wrapper.style.left = `${imgEl.transform.x}px`;
  wrapper.style.top = `${imgEl.transform.y}px`;
  wrapper.style.width = `${imgEl.transform.w}px`;
  wrapper.style.height = `${imgEl.transform.h}px`;
  wrapper.style.overflow = 'hidden';
  wrapper.style.opacity = String(imgEl.opacity);
  wrapper.style.boxSizing = 'border-box';

  if (imgEl.clipPreset === 'ellipse') {
    wrapper.style.borderRadius = '50%';
  } else if (imgEl.clipPreset.includes('round')) {
    wrapper.style.borderRadius = `${Math.min(imgEl.transform.w, imgEl.transform.h) * 0.12}px`;
  }

  if (imgEl.stroke) {
    wrapper.style.border = `${imgEl.stroke.widthPx}px solid ${rgbaToCss(imgEl.stroke.color)}`;
  }

  const transformCss = buildTransformCss(imgEl.transform);
  if (transformCss) {
    wrapper.style.transform = transformCss;
    wrapper.style.transformOrigin = 'center center';
  }

  const img = document.createElement('img');
  img.src = imgEl.dataUrl;
  img.alt = '';
  img.style.display = 'block';
  if (imgEl.crop) {
    const visibleW = Math.max(0.02, 1 - imgEl.crop.l - imgEl.crop.r);
    const visibleH = Math.max(0.02, 1 - imgEl.crop.t - imgEl.crop.b);
    img.style.width = `${(1 / visibleW) * 100}%`;
    img.style.height = `${(1 / visibleH) * 100}%`;
    img.style.maxWidth = 'none';
    img.style.marginLeft = `${-(imgEl.crop.l / visibleW) * 100}%`;
    img.style.marginTop = `${-(imgEl.crop.t / visibleH) * 100}%`;
    img.style.objectFit = 'fill';
  } else {
    img.style.width = '100%';
    img.style.height = '100%';
    img.style.objectFit = 'fill';
  }

  wrapper.appendChild(img);
  return wrapper;
}

function renderTableDom(tbl: PptxTableElement): HTMLDivElement {
  const wrapper = document.createElement('div');
  wrapper.style.position = 'absolute';
  wrapper.style.left = `${tbl.transform.x}px`;
  wrapper.style.top = `${tbl.transform.y}px`;
  wrapper.style.width = `${tbl.transform.w}px`;

  const table = document.createElement('table');
  table.style.width = `${tbl.transform.w}px`;
  table.style.tableLayout = 'fixed';
  table.style.borderCollapse = 'collapse';

  const colgroup = document.createElement('colgroup');
  for (const colW of tbl.colWidthsPx) {
    const col = document.createElement('col');
    col.style.width = `${colW}px`;
    colgroup.appendChild(col);
  }
  table.appendChild(colgroup);

  const tbody = document.createElement('tbody');
  for (const row of tbl.rows) {
    const tr = document.createElement('tr');
    tr.style.height = `${row.heightPx}px`;

    for (const cell of row.cells) {
      if (cell.mergedOut) continue;
      const td = document.createElement('td');
      if (cell.colSpan > 1) td.colSpan = cell.colSpan;
      if (cell.rowSpan > 1) td.rowSpan = cell.rowSpan;
      td.style.boxSizing = 'border-box';
      td.style.verticalAlign = cell.textBody.anchor;
      td.style.padding = `${cell.textBody.padTopPx}px ${cell.textBody.padRightPx}px ${cell.textBody.padBottomPx}px ${cell.textBody.padLeftPx}px`;

      applyFillToCss(td, cell.fill);

      const borderSide = (s: ParsedStroke | null) =>
        s ? `${s.widthPx}px solid ${rgbaToCss(s.color)}` : 'none';
      td.style.borderTop = borderSide(cell.borders.top);
      td.style.borderRight = borderSide(cell.borders.right);
      td.style.borderBottom = borderSide(cell.borders.bottom);
      td.style.borderLeft = borderSide(cell.borders.left);

      const cellContent = renderTextBodyDom(cell.textBody);
      cellContent.style.position = 'relative';
      cellContent.style.padding = '0';
      td.appendChild(cellContent);

      tr.appendChild(td);
    }

    tbody.appendChild(tr);
  }

  table.appendChild(tbody);
  wrapper.appendChild(table);
  return wrapper;
}

function renderChartDom(chart: PptxChartElement): HTMLDivElement {
  const wrapper = document.createElement('div');
  wrapper.style.position = 'absolute';
  wrapper.style.left = `${chart.transform.x}px`;
  wrapper.style.top = `${chart.transform.y}px`;
  wrapper.style.width = `${Math.max(80, chart.transform.w)}px`;
  wrapper.style.height = `${Math.max(60, chart.transform.h)}px`;
  wrapper.style.backgroundColor = 'rgba(255,255,255,0.92)';
  wrapper.style.borderRadius = '6px';
  wrapper.style.boxSizing = 'border-box';

  const w = Math.max(80, chart.transform.w);
  const h = Math.max(60, chart.transform.h);
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  svg.setAttribute('width', String(w));
  svg.setAttribute('height', String(h));

  const padTop = chart.title ? 34 : 16;
  const padBottom = 36;
  const padLeft = 42;
  const padRight = 18;
  const plotW = Math.max(20, w - padLeft - padRight);
  const plotH = Math.max(20, h - padTop - padBottom);

  if (chart.title) {
    const titleEl = document.createElementNS(SVG_NS, 'text');
    titleEl.setAttribute('x', String(w / 2));
    titleEl.setAttribute('y', '22');
    titleEl.setAttribute('text-anchor', 'middle');
    titleEl.setAttribute('font-family', 'Arial, sans-serif');
    titleEl.setAttribute('font-size', '14');
    titleEl.setAttribute('font-weight', '700');
    titleEl.setAttribute('fill', '#1e293b');
    titleEl.textContent = chart.title;
    svg.appendChild(titleEl);
  }

  if (chart.chartType === 'pie' && chart.series[0]) {
    const vals = chart.series[0].values.map((v) => Math.max(0, v));
    const total = vals.reduce((a, b) => a + b, 0) || 1;
    const cx = w / 2;
    const cy = padTop + plotH / 2;
    const r = Math.max(12, Math.min(plotW, plotH) * 0.42);
    const pieColors = ['#3b82f6', '#ef4444', '#10b981', '#f59e0b', '#8b5cf6', '#06b6d4'];

    let angle = -Math.PI / 2;
    vals.forEach((v, idx) => {
      const sliceAngle = (v / total) * Math.PI * 2;
      if (sliceAngle <= 0) return;
      const x1 = cx + Math.cos(angle) * r;
      const y1 = cy + Math.sin(angle) * r;
      const nextAngle = angle + sliceAngle;
      const x2 = cx + Math.cos(nextAngle) * r;
      const y2 = cy + Math.sin(nextAngle) * r;
      const largeArc = sliceAngle > Math.PI ? 1 : 0;

      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute(
        'd',
        `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} Z`,
      );
      path.setAttribute('fill', pieColors[idx % pieColors.length]);
      path.setAttribute('stroke', '#ffffff');
      path.setAttribute('stroke-width', '1.5');
      svg.appendChild(path);
      angle = nextAngle;
    });
  } else {
    const allVals = chart.series.flatMap((s) => s.values);
    const maxVal = Math.max(1, ...allVals);
    const catCount = Math.max(1, chart.categories.length);

    // Baseline & gridlines
    for (let g = 0; g <= 4; g++) {
      const gy = padTop + (plotH * g) / 4;
      const line = document.createElementNS(SVG_NS, 'line');
      line.setAttribute('x1', String(padLeft));
      line.setAttribute('y1', String(gy));
      line.setAttribute('x2', String(padLeft + plotW));
      line.setAttribute('y2', String(gy));
      line.setAttribute('stroke', g === 4 ? '#94a3b8' : '#e2e8f0');
      line.setAttribute('stroke-width', '1');
      svg.appendChild(line);
    }

    const groupW = plotW / catCount;
    if (chart.chartType === 'line') {
      for (const s of chart.series) {
        const pts = s.values.map((v, i) => {
          const px = padLeft + groupW * (i + 0.5);
          const py = padTop + plotH - (Math.max(0, v) / maxVal) * plotH;
          return `${px},${py}`;
        });
        const poly = document.createElementNS(SVG_NS, 'polyline');
        poly.setAttribute('points', pts.join(' '));
        poly.setAttribute('fill', 'none');
        poly.setAttribute('stroke', rgbaToCss(s.color));
        poly.setAttribute('stroke-width', '2.5');
        svg.appendChild(poly);
      }
    } else {
      const serCount = Math.max(1, chart.series.length);
      const barW = Math.max(4, (groupW * 0.72) / serCount);
      chart.series.forEach((s, sIdx) => {
        s.values.forEach((v, cIdx) => {
          const barH = (Math.max(0, v) / maxVal) * plotH;
          const bx = padLeft + groupW * cIdx + groupW * 0.14 + sIdx * barW;
          const by = padTop + plotH - barH;
          const rect = document.createElementNS(SVG_NS, 'rect');
          rect.setAttribute('x', String(bx));
          rect.setAttribute('y', String(by));
          rect.setAttribute('width', String(Math.max(2, barW - 2)));
          rect.setAttribute('height', String(Math.max(1, barH)));
          rect.setAttribute('fill', rgbaToCss(s.color));
          rect.setAttribute('rx', '2');
          svg.appendChild(rect);
        });
      });
    }

    chart.categories.forEach((cat, idx) => {
      const label = document.createElementNS(SVG_NS, 'text');
      label.setAttribute('x', String(padLeft + groupW * (idx + 0.5)));
      label.setAttribute('y', String(padTop + plotH + 16));
      label.setAttribute('text-anchor', 'middle');
      label.setAttribute('font-family', 'Arial, sans-serif');
      label.setAttribute('font-size', '11');
      label.setAttribute('fill', '#475569');
      label.textContent = cat.slice(0, 14);
      svg.appendChild(label);
    });
  }

  wrapper.appendChild(svg);
  return wrapper;
}

function renderGroupDom(group: PptxGroupElement): HTMLDivElement {
  const wrapper = document.createElement('div');
  wrapper.style.position = 'absolute';
  wrapper.style.left = `${group.transform.x}px`;
  wrapper.style.top = `${group.transform.y}px`;
  wrapper.style.width = `${Math.max(1, group.transform.w)}px`;
  wrapper.style.height = `${Math.max(1, group.transform.h)}px`;
  const transformCss = buildTransformCss(group.transform);
  if (transformCss) {
    wrapper.style.transform = transformCss;
    wrapper.style.transformOrigin = 'center center';
  }

  const inner = document.createElement('div');
  inner.style.position = 'absolute';
  inner.style.left = '0';
  inner.style.top = '0';
  inner.style.width = `${group.chW}px`;
  inner.style.height = `${group.chH}px`;
  const sx = group.transform.w / Math.max(1, group.chW);
  const sy = group.transform.h / Math.max(1, group.chH);
  inner.style.transformOrigin = 'top left';
  inner.style.transform = `scale(${sx}, ${sy}) translate(${-group.chX}px, ${-group.chY}px)`;

  for (const child of group.children) {
    inner.appendChild(renderElementDom(child));
  }

  wrapper.appendChild(inner);
  return wrapper;
}

function renderElementDom(el: SlideElement): HTMLDivElement {
  switch (el.kind) {
    case 'shape':
      return renderShapeDom(el);
    case 'image':
      return renderImageDom(el);
    case 'table':
      return renderTableDom(el);
    case 'chart':
      return renderChartDom(el);
    case 'group':
      return renderGroupDom(el);
  }
}

export function buildSlideDomElement(
  slide: ParsedSlide,
  transparentBackground = false,
): HTMLDivElement {
  const root = document.createElement('div');
  root.style.position = 'relative';
  root.style.width = `${slide.widthPx}px`;
  root.style.height = `${slide.heightPx}px`;
  root.style.overflow = 'hidden';
  root.style.boxSizing = 'border-box';
  root.style.fontFamily = 'Calibri, Arial, sans-serif';
  root.style.color = '#000000';

  if (slide.background && slide.background.type !== 'none') {
    applyFillToCss(root, slide.background);
  } else if (!transparentBackground) {
    root.style.backgroundColor = '#ffffff';
  } else {
    root.style.backgroundColor = 'transparent';
  }

  for (const element of slide.elements) {
    root.appendChild(renderElementDom(element));
  }

  return root;
}

async function waitForFontsOnce(): Promise<void> {
  if (typeof document !== 'undefined' && 'fonts' in document) {
    try {
      await document.fonts.ready;
    } catch {
      // Ignore font readiness errors
    }
  }
}

async function waitForSlideAssets(container: HTMLElement): Promise<void> {
  const images = Array.from(container.querySelectorAll('img'));
  if (images.length === 0) return;

  await Promise.all(
    images.map(async (img) => {
      if (img.complete && img.naturalWidth > 0) return;
      if (typeof img.decode === 'function') {
        await img.decode().catch(() => undefined);
        return;
      }
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 2500);
        img.onload = () => {
          clearTimeout(timer);
          resolve();
        };
        img.onerror = () => {
          clearTimeout(timer);
          resolve();
        };
      });
    }),
  );
}

async function renderSlideDomToCanvas(
  slide: ParsedSlide,
  scale: number,
  transparentBackground: boolean,
): Promise<HTMLCanvasElement | null> {
  if (typeof document === 'undefined' || !document.body) {
    return null;
  }

  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = [
    'position: fixed',
    'left: -12000px',
    'top: 0',
    'z-index: -9999',
    'pointer-events: none',
    'overflow: visible',
  ].join(';');

  const slideEl = buildSlideDomElement(slide, transparentBackground);
  host.appendChild(slideEl);
  document.body.appendChild(host);

  try {
    // Detect headless environment without real CSS layout (e.g. jsdom)
    if (slideEl.offsetWidth <= 0 || slideEl.offsetHeight <= 0) {
      return null;
    }

    await waitForSlideAssets(slideEl);

    const useTransparent =
      transparentBackground && (!slide.background || slide.background.type === 'none');

    // Slide DOM uses 100% inline styles; skip the Preact app DOM and all page
    // stylesheets so html2canvas doesn't clone & re-parse Tailwind CSS per slide.
    const canvas = await html2canvas(slideEl, {
      scale,
      backgroundColor: useTransparent ? null : '#ffffff',
      useCORS: true,
      allowTaint: true,
      logging: false,
      width: slide.widthPx,
      height: slide.heightPx,
      windowWidth: Math.max(slide.widthPx + 80, 1280),
      ignoreElements: (el) => {
        if (el === host || el === slideEl) return false;
        if (el.parentElement === document.body) return true;
        if (
          el.tagName === 'STYLE' ||
          (el.tagName === 'LINK' && (el as HTMLLinkElement).rel === 'stylesheet')
        ) {
          return true;
        }
        return false;
      },
    });

    return canvas;
  } finally {
    if (host.parentNode) {
      host.parentNode.removeChild(host);
    }
  }
}

function drawSlideCanvas2dFallback(
  slide: ParsedSlide,
  scale: number,
  transparentBackground: boolean,
): HTMLCanvasElement {
  const width = Math.max(1, Math.round(slide.widthPx * scale));
  const height = Math.max(1, Math.round(slide.heightPx * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new ConverterError(
      'CONVERSION_FAILED',
      'Canvas 2D context is not available in this browser.',
    );
  }

  if (typeof ctx.scale === 'function') {
    ctx.scale(scale, scale);
  }

  if (slide.background?.type === 'solid') {
    ctx.fillStyle = rgbaToCss(slide.background.color);
    ctx.fillRect(0, 0, slide.widthPx, slide.heightPx);
  } else if (slide.background?.type === 'gradient' && slide.background.stops.length > 0) {
    ctx.fillStyle = rgbaToCss(slide.background.stops[0].color);
    ctx.fillRect(0, 0, slide.widthPx, slide.heightPx);
  } else if (!transparentBackground) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, slide.widthPx, slide.heightPx);
  }

  const drawElements = (elements: SlideElement[], offsetX = 0, offsetY = 0) => {
    for (const el of elements) {
      if (el.kind === 'group') {
        drawElements(el.children, offsetX + el.transform.x - el.chX, offsetY + el.transform.y - el.chY);
      } else if (el.kind === 'shape') {
        const x = offsetX + el.transform.x;
        const y = offsetY + el.transform.y;
        if (el.fill.type === 'solid') {
          ctx.fillStyle = rgbaToCss(el.fill.color);
          ctx.fillRect(x, y, el.transform.w, el.transform.h);
        }
        if (el.stroke && typeof ctx.strokeRect === 'function') {
          ctx.strokeStyle = rgbaToCss(el.stroke.color);
          ctx.lineWidth = el.stroke.widthPx;
          ctx.strokeRect(x, y, el.transform.w, el.transform.h);
        }
        if (el.textBody && typeof ctx.fillText === 'function') {
          let ty = y + el.textBody.padTopPx + 14;
          for (const para of el.textBody.paragraphs) {
            const text = para.runs.map((r) => r.text).join('');
            const run = para.runs[0];
            if (text) {
              ctx.fillStyle = run ? rgbaToCss(run.color) : '#0f172a';
              ctx.font = `${run?.bold ? 'bold ' : ''}${Math.round((run?.fontSizePt ?? 14) * 1.333)}px sans-serif`;
              ctx.fillText(text, x + el.textBody.padLeftPx, ty);
            }
            ty += Math.max(18, (run?.fontSizePt ?? 14) * 1.6);
          }
        }
      }
    }
  };

  drawElements(slide.elements);
  return canvas;
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: 'image/jpeg' | 'image/png',
  quality?: number,
): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(
            new ConverterError(
              'CONVERSION_FAILED',
              `Failed to encode slide canvas as ${mimeType}.`,
            ),
          );
          return;
        }
        resolve(blob);
      },
      mimeType,
      mimeType === 'image/jpeg' ? quality : undefined,
    );
  });
}

async function canvasToBytes(
  canvas: HTMLCanvasElement,
  mime: 'image/jpeg' | 'image/png',
  quality?: number,
): Promise<Uint8Array> {
  const blob = await canvasToBlob(canvas, mime, quality);
  return new Uint8Array(await readBlobAsArrayBuffer(blob));
}

export async function renderPptxSlidesToImages(
  presentation: ParsedPresentation,
  sourceFileName: string,
  options: RenderPptxToImagesOptions,
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConvertedArtifact[]> {
  const totalSlides = presentation.slides.length;
  const baseName = getBaseFileName(sourceFileName);
  const scale = Math.min(4, Math.max(0.5, options.scale ?? 2));
  const quality =
    options.mimeType === 'image/jpeg'
      ? Math.min(1, Math.max(0.1, options.quality ?? 0.92))
      : undefined;
  const useTransparent =
    options.mimeType === 'image/png' && Boolean(options.transparentBackground);

  const artifacts: ConvertedArtifact[] = [];
  const yieldIfNeeded = createYieldController(undefined, signal);
  await waitForFontsOnce();

  for (let i = 0; i < totalSlides; i++) {
    throwIfAborted(signal);
    const slide = presentation.slides[i];

    onProgress?.({
      phase: 'processing',
      current: i + 1,
      total: totalSlides,
      percent: Math.round(15 + (i / totalSlides) * 75),
    });

    let canvas: HTMLCanvasElement | null = null;
    try {
      canvas = await renderSlideDomToCanvas(slide, scale, useTransparent);
    } catch {
      canvas = null;
    }

    if (!canvas) {
      canvas = drawSlideCanvas2dFallback(slide, scale, useTransparent);
    }

    throwIfAborted(signal);

    try {
      const blob = await canvasToBlob(canvas, options.mimeType, quality);
      throwIfAborted(signal);

      const fileName =
        totalSlides === 1
          ? `${baseName}.${options.extension}`
          : `${baseName}_page-${padPageNumber(slide.slideNumber, totalSlides)}.${options.extension}`;

      artifacts.push({
        fileName,
        mimeType: options.mimeType,
        blob,
        pageNumber: slide.slideNumber,
        width: canvas.width || Math.round(slide.widthPx * scale),
        height: canvas.height || Math.round(slide.heightPx * scale),
      });
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }

    onProgress?.({
      phase: 'processing',
      current: i + 1,
      total: totalSlides,
      percent: Math.round(15 + ((i + 1) / totalSlides) * 75),
    });

    await yieldIfNeeded();
  }

  return artifacts;
}

function sanitizeWinAnsi(text: string): string {
  return text
    .replace(/\t/g, '  ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2013/g, '-')
    .replace(/\u2014/g, '--')
    .replace(/\u2026/g, '...')
    .replace(/\u2022/g, '*')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '?');
}

function wrapTextLines(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number,
): string[] {
  const safe = sanitizeWinAnsi(text);
  const out: string[] = [];
  for (const para of safe.split('\n')) {
    const trimmed = para.trim();
    if (!trimmed) {
      out.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
        current = candidate;
      } else {
        if (current) out.push(current);
        current = word;
      }
    }
    if (current) out.push(current);
  }
  return out.length > 0 ? out : [''];
}

function resolvePdfPageSize(
  slide: ParsedSlide,
  pageSize: PptxPdfPageSize,
): [number, number] {
  if (pageSize === 'auto') {
    return [slide.widthPt, slide.heightPt];
  }
  const [baseW, baseH] = TARGET_PAGE_DIMENSIONS[pageSize];
  const isLandscape = slide.widthPt >= slide.heightPt;
  return isLandscape ? [baseH, baseW] : [baseW, baseH];
}

function toPdfRgb(color: RgbaColor) {
  const c = blendOverWhite(color);
  return rgb(c.r, c.g, c.b);
}

async function drawFallbackSlideToPdfPage(
  pdfDoc: PDFDocument,
  page: PDFPage,
  slide: ParsedSlide,
  fonts: { regular: PDFFont; bold: PDFFont; italic: PDFFont },
): Promise<void> {
  const [pageW, pageH] = [page.getWidth(), page.getHeight()];
  const scale = Math.min(pageW / slide.widthPx, pageH / slide.heightPx);
  const offsetX = (pageW - slide.widthPx * scale) / 2;
  const offsetY = (pageH - slide.heightPx * scale) / 2;

  const toPdfX = (px: number) => offsetX + px * scale;
  const toPdfY = (px: number, hPx = 0) => pageH - offsetY - (px + hPx) * scale;

  if (slide.background?.type === 'solid') {
    page.drawRectangle({
      x: 0,
      y: 0,
      width: pageW,
      height: pageH,
      color: toPdfRgb(slide.background.color),
    });
  } else {
    page.drawRectangle({
      x: 0,
      y: 0,
      width: pageW,
      height: pageH,
      color: rgb(1, 1, 1),
    });
  }

  const drawTextParagraphs = (
    paragraphs: ParsedParagraph[],
    boxX: number,
    boxY: number,
    boxW: number,
    padLeft: number,
    padTop: number,
    padRight: number,
  ) => {
    let cursorTopPx = boxY + padTop;
    const availW = Math.max(20, (boxW - padLeft - padRight) * scale);

    for (const para of paragraphs) {
      const firstRun = para.runs[0];
      const fontSizePt = Math.max(6, (firstRun?.fontSizePt ?? 14) * scale);
      const font = firstRun?.bold
        ? fonts.bold
        : firstRun?.italic
          ? fonts.italic
          : fonts.regular;
      const color = firstRun ? toPdfRgb(firstRun.color) : rgb(0.06, 0.09, 0.16);
      const prefix = para.bulletChar ? '* ' : para.bulletAutoNum ? `${para.bulletAutoNum.index}. ` : '';
      const rawText = `${prefix}${para.runs.map((r) => r.text).join('')}`;
      const lines = wrapTextLines(rawText, font, fontSizePt, availW);
      const lineStepPx = Math.max(10, (fontSizePt / scale) * para.lineHeight * 1.15);

      for (const line of lines) {
        if (line.trim()) {
          const lineW = font.widthOfTextAtSize(line, fontSizePt);
          let drawX = toPdfX(boxX + padLeft + para.marginLeftPx);
          if (para.align === 'center') {
            drawX = toPdfX(boxX + padLeft) + Math.max(0, (availW - lineW) / 2);
          } else if (para.align === 'right') {
            drawX = toPdfX(boxX + padLeft) + Math.max(0, availW - lineW);
          }
          page.drawText(line, {
            x: drawX,
            y: toPdfY(cursorTopPx) - fontSizePt,
            size: fontSizePt,
            font,
            color,
          });
        }
        cursorTopPx += lineStepPx;
      }
    }
  };

  const drawFallbackElements = async (
    elements: SlideElement[],
    shiftX = 0,
    shiftY = 0,
  ) => {
    for (const el of elements) {
      if (el.kind === 'group') {
        await drawFallbackElements(
          el.children,
          shiftX + el.transform.x - el.chX,
          shiftY + el.transform.y - el.chY,
        );
      } else if (el.kind === 'shape') {
        const x = shiftX + el.transform.x;
        const y = shiftY + el.transform.y;
        const w = el.transform.w;
        const h = el.transform.h;

        if (el.fill.type === 'solid' && !el.isLineOnly) {
          page.drawRectangle({
            x: toPdfX(x),
            y: toPdfY(y, h),
            width: w * scale,
            height: h * scale,
            color: toPdfRgb(el.fill.color),
          });
        }
        if (el.stroke && !el.isLineOnly) {
          page.drawRectangle({
            x: toPdfX(x),
            y: toPdfY(y, h),
            width: w * scale,
            height: h * scale,
            borderColor: toPdfRgb(el.stroke.color),
            borderWidth: Math.max(0.5, el.stroke.widthPx * scale),
          });
        }
        if (el.textBody) {
          drawTextParagraphs(
            el.textBody.paragraphs,
            x,
            y,
            w,
            el.textBody.padLeftPx,
            el.textBody.padTopPx,
            el.textBody.padRightPx,
          );
        }
      } else if (el.kind === 'image') {
        const x = shiftX + el.transform.x;
        const y = shiftY + el.transform.y;
        let embedded: PDFImage | null = null;
        try {
          if (el.mimeType === 'image/png') {
            embedded = await pdfDoc.embedPng(el.bytes);
          } else if (el.mimeType === 'image/jpeg') {
            embedded = await pdfDoc.embedJpg(el.bytes);
          }
        } catch {
          embedded = null;
        }
        if (embedded) {
          page.drawImage(embedded, {
            x: toPdfX(x),
            y: toPdfY(y, el.transform.h),
            width: el.transform.w * scale,
            height: el.transform.h * scale,
          });
        }
      } else if (el.kind === 'table') {
        let curY = shiftY + el.transform.y;
        for (const row of el.rows) {
          let curX = shiftX + el.transform.x;
          let colCursor = 0;
          for (const cell of row.cells) {
            if (cell.mergedOut) continue;
            let cellW = 0;
            for (let c = 0; c < cell.colSpan; c++) {
              cellW += el.colWidthsPx[colCursor + c] ?? 60;
            }
            colCursor += cell.colSpan;

            if (cell.fill.type === 'solid') {
              page.drawRectangle({
                x: toPdfX(curX),
                y: toPdfY(curY, row.heightPx),
                width: cellW * scale,
                height: row.heightPx * scale,
                color: toPdfRgb(cell.fill.color),
              });
            }
            page.drawRectangle({
              x: toPdfX(curX),
              y: toPdfY(curY, row.heightPx),
              width: cellW * scale,
              height: row.heightPx * scale,
              borderColor: rgb(0.8, 0.84, 0.9),
              borderWidth: 0.5,
            });
            drawTextParagraphs(
              cell.textBody.paragraphs,
              curX,
              curY,
              cellW,
              cell.textBody.padLeftPx,
              cell.textBody.padTopPx,
              cell.textBody.padRightPx,
            );
            curX += cellW;
          }
          curY += row.heightPx;
        }
      }
    }
  };

  await drawFallbackElements(slide.elements);
}

export async function renderPptxToPdfBytes(
  presentation: ParsedPresentation,
  options: RenderPptxToPdfOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<{ pdfBytes: Uint8Array; pageCount: number }> {
  const pageSize = options.pageSize ?? 'auto';
  const quality = options.quality ?? 'high';
  const qualityCfg = PDF_QUALITY_SETTINGS[quality];

  const pdfDoc = await PDFDocument.create();
  const totalSlides = presentation.slides.length;
  const yieldIfNeeded = createYieldController(undefined, signal);
  await waitForFontsOnce();

  let fallbackFonts: { regular: PDFFont; bold: PDFFont; italic: PDFFont } | null = null;
  const ensureFallbackFonts = async () => {
    if (!fallbackFonts) {
      fallbackFonts = {
        regular: await pdfDoc.embedFont(StandardFonts.Helvetica),
        bold: await pdfDoc.embedFont(StandardFonts.HelveticaBold),
        italic: await pdfDoc.embedFont(StandardFonts.HelveticaOblique),
      };
    }
    return fallbackFonts;
  };

  for (let i = 0; i < totalSlides; i++) {
    throwIfAborted(signal);
    const slide = presentation.slides[i];

    onProgress?.({
      phase: 'processing',
      current: i + 1,
      total: totalSlides,
      percent: Math.round(15 + (i / totalSlides) * 75),
    });

    const [pdfW, pdfH] = resolvePdfPageSize(slide, pageSize);
    const page = pdfDoc.addPage([pdfW, pdfH]);

    let canvas: HTMLCanvasElement | null = null;
    try {
      canvas = await renderSlideDomToCanvas(slide, qualityCfg.scale, false);
    } catch {
      canvas = null;
    }

    throwIfAborted(signal);

    if (canvas) {
      try {
        let rect: { x: number; y: number; width: number; height: number };
        if (pageSize === 'auto') {
          rect = { x: 0, y: 0, width: pdfW, height: pdfH };
        } else {
          page.drawRectangle({
            x: 0,
            y: 0,
            width: pdfW,
            height: pdfH,
            color: rgb(1, 1, 1),
          });
          const fit = Math.min(pdfW / slide.widthPt, pdfH / slide.heightPt);
          const drawW = slide.widthPt * fit;
          const drawH = slide.heightPt * fit;
          rect = {
            x: (pdfW - drawW) / 2,
            y: (pdfH - drawH) / 2,
            width: drawW,
            height: drawH,
          };
        }

        let embeddedDirectly = false;
        if (qualityCfg.mime === 'image/png') {
          try {
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              const w = canvas.width;
              const h = canvas.height;
              const rgba = ctx.getImageData(0, 0, w, h).data;
              const totalPixels = w * h;
              const rgbBytes = new Uint8Array(totalPixels * 3);
              for (let p = 0, q = 0; p < totalPixels * 4; p += 4, q += 3) {
                rgbBytes[q] = rgba[p];
                rgbBytes[q + 1] = rgba[p + 1];
                rgbBytes[q + 2] = rgba[p + 2];
              }
              const compressed = await compressZlib(rgbBytes);
              drawFlateImageOnPdfPage(
                pdfDoc,
                page,
                compressed,
                w,
                h,
                'DeviceRGB',
                rect,
              );
              embeddedDirectly = true;
            }
          } catch {
            embeddedDirectly = false;
          }
        }

        if (!embeddedDirectly) {
          const imgBytes = await canvasToBytes(
            canvas,
            qualityCfg.mime,
            qualityCfg.jpegQuality,
          );
          const embedded =
            qualityCfg.mime === 'image/png'
              ? await pdfDoc.embedPng(imgBytes)
              : await pdfDoc.embedJpg(imgBytes);
          page.drawImage(embedded, rect);
        }
      } finally {
        canvas.width = 0;
        canvas.height = 0;
      }
    } else {
      const fonts = await ensureFallbackFonts();
      await drawFallbackSlideToPdfPage(pdfDoc, page, slide, fonts);
    }

    onProgress?.({
      phase: 'processing',
      current: i + 1,
      total: totalSlides,
      percent: Math.round(15 + ((i + 1) / totalSlides) * 75),
    });

    await yieldIfNeeded();
  }

  const pdfBytes = await pdfDoc.save();
  return { pdfBytes, pageCount: pdfDoc.getPageCount() };
}
