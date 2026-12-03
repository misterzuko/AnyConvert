import { childElements, firstChild, getAttr } from './pptxColor';

export interface GeometryPathResult {
  /** SVG path `d` string in coordinate space `0..w` x `0..h`. */
  d: string;
  /** True when the preset is an open stroke/connector rather than a closed filled shape. */
  isLineOnly: boolean;
}

export function parseAdjustValues(prstGeomEl: Element | null): Record<string, number> {
  const out: Record<string, number> = {};
  if (!prstGeomEl) return out;
  const avLst = firstChild(prstGeomEl, 'avLst');
  if (!avLst) return out;

  for (const gd of childElements(avLst, 'gd')) {
    const name = getAttr(gd, 'name');
    const fmla = getAttr(gd, 'fmla');
    if (!name || !fmla) continue;
    const match = fmla.match(/val\s+(-?\d+(?:\.\d+)?)/);
    if (match) {
      out[name] = Number(match[1]);
    }
  }
  return out;
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}

export function buildPresetGeometryPath(
  preset: string,
  w: number,
  h: number,
  av: Record<string, number> = {},
): GeometryPathResult {
  const safeW = Math.max(1, w);
  const safeH = Math.max(1, h);
  const minDim = Math.min(safeW, safeH);

  switch (preset) {
    case 'line':
    case 'straightConnector1': {
      return { d: `M 0 0 L ${round(safeW)} ${round(safeH)}`, isLineOnly: true };
    }
    case 'bentConnector2': {
      return {
        d: `M 0 0 L ${round(safeW)} 0 L ${round(safeW)} ${round(safeH)}`,
        isLineOnly: true,
      };
    }
    case 'bentConnector3':
    case 'bentConnector4':
    case 'bentConnector5': {
      const midX = round(safeW * ((av.adj1 ?? 50000) / 100000));
      return {
        d: `M 0 0 L ${midX} 0 L ${midX} ${round(safeH)} L ${round(safeW)} ${round(safeH)}`,
        isLineOnly: true,
      };
    }
    case 'curvedConnector2':
    case 'curvedConnector3':
    case 'curvedConnector4':
    case 'curvedConnector5': {
      const mx = round(safeW * 0.5);
      return {
        d: `M 0 0 C ${mx} 0, ${mx} ${round(safeH)}, ${round(safeW)} ${round(safeH)}`,
        isLineOnly: true,
      };
    }
    case 'roundRect':
    case 'round1Rect':
    case 'round2SameRect':
    case 'round2DiagRect':
    case 'snipRoundRect': {
      const adj = av.adj ?? 16667;
      const r = Math.min(safeW / 2, safeH / 2, Math.max(0, (adj / 100000) * minDim));
      if (r <= 0.1) {
        return {
          d: `M 0 0 H ${round(safeW)} V ${round(safeH)} H 0 Z`,
          isLineOnly: false,
        };
      }
      const rr = round(r);
      return {
        d: [
          `M ${rr} 0`,
          `H ${round(safeW - r)}`,
          `A ${rr} ${rr} 0 0 1 ${round(safeW)} ${rr}`,
          `V ${round(safeH - r)}`,
          `A ${rr} ${rr} 0 0 1 ${round(safeW - r)} ${round(safeH)}`,
          `H ${rr}`,
          `A ${rr} ${rr} 0 0 1 0 ${round(safeH - r)}`,
          `V ${rr}`,
          `A ${rr} ${rr} 0 0 1 ${rr} 0 Z`,
        ].join(' '),
        isLineOnly: false,
      };
    }
    case 'ellipse':
    case 'donut': {
      const rx = round(safeW / 2);
      const ry = round(safeH / 2);
      return {
        d: `M ${rx} 0 A ${rx} ${ry} 0 1 0 ${rx} ${round(safeH)} A ${rx} ${ry} 0 1 0 ${rx} 0 Z`,
        isLineOnly: false,
      };
    }
    case 'triangle': {
      const apex = round(safeW * ((av.adj ?? 50000) / 100000));
      return {
        d: `M ${apex} 0 L ${round(safeW)} ${round(safeH)} L 0 ${round(safeH)} Z`,
        isLineOnly: false,
      };
    }
    case 'rtTriangle': {
      return {
        d: `M 0 0 L ${round(safeW)} ${round(safeH)} L 0 ${round(safeH)} Z`,
        isLineOnly: false,
      };
    }
    case 'diamond': {
      const cx = round(safeW / 2);
      const cy = round(safeH / 2);
      return {
        d: `M ${cx} 0 L ${round(safeW)} ${cy} L ${cx} ${round(safeH)} L 0 ${cy} Z`,
        isLineOnly: false,
      };
    }
    case 'parallelogram': {
      const offset = round(Math.min(safeW * 0.45, ((av.adj ?? 25000) / 100000) * minDim));
      return {
        d: `M ${offset} 0 L ${round(safeW)} 0 L ${round(safeW - offset)} ${round(safeH)} L 0 ${round(safeH)} Z`,
        isLineOnly: false,
      };
    }
    case 'trapezoid': {
      const offset = round(Math.min(safeW * 0.45, ((av.adj ?? 25000) / 100000) * minDim));
      return {
        d: `M ${offset} 0 L ${round(safeW - offset)} 0 L ${round(safeW)} ${round(safeH)} L 0 ${round(safeH)} Z`,
        isLineOnly: false,
      };
    }
    case 'pentagon':
    case 'homePlate': {
      const head = round(safeW * 0.72);
      return {
        d: `M 0 0 L ${head} 0 L ${round(safeW)} ${round(safeH / 2)} L ${head} ${round(safeH)} L 0 ${round(safeH)} Z`,
        isLineOnly: false,
      };
    }
    case 'chevron': {
      const tip = round(Math.min(safeW * 0.45, safeW * 0.25));
      return {
        d: `M 0 0 L ${round(safeW - tip)} 0 L ${round(safeW)} ${round(safeH / 2)} L ${round(safeW - tip)} ${round(safeH)} L 0 ${round(safeH)} L ${tip} ${round(safeH / 2)} Z`,
        isLineOnly: false,
      };
    }
    case 'hexagon': {
      const dx = round(Math.min(safeW * 0.4, ((av.adj ?? 25000) / 100000) * minDim));
      const cy = round(safeH / 2);
      return {
        d: `M ${dx} 0 L ${round(safeW - dx)} 0 L ${round(safeW)} ${cy} L ${round(safeW - dx)} ${round(safeH)} L ${dx} ${round(safeH)} L 0 ${cy} Z`,
        isLineOnly: false,
      };
    }
    case 'octagon': {
      const d = round(minDim * ((av.adj ?? 29289) / 100000));
      return {
        d: `M ${d} 0 L ${round(safeW - d)} 0 L ${round(safeW)} ${d} L ${round(safeW)} ${round(safeH - d)} L ${round(safeW - d)} ${round(safeH)} L ${d} ${round(safeH)} L 0 ${round(safeH - d)} L 0 ${d} Z`,
        isLineOnly: false,
      };
    }
    case 'rightArrow': {
      const headW = Math.min(safeW * 0.7, ((av.adj2 ?? 50000) / 100000) * safeH);
      const shaftPad = (safeH - safeH * ((av.adj1 ?? 50000) / 100000)) / 2;
      const neckX = round(safeW - headW);
      return {
        d: `M 0 ${round(shaftPad)} H ${neckX} V 0 L ${round(safeW)} ${round(safeH / 2)} L ${neckX} ${round(safeH)} V ${round(safeH - shaftPad)} H 0 Z`,
        isLineOnly: false,
      };
    }
    case 'leftArrow': {
      const headW = Math.min(safeW * 0.7, ((av.adj2 ?? 50000) / 100000) * safeH);
      const shaftPad = (safeH - safeH * ((av.adj1 ?? 50000) / 100000)) / 2;
      const neckX = round(headW);
      return {
        d: `M 0 ${round(safeH / 2)} L ${neckX} 0 V ${round(shaftPad)} H ${round(safeW)} V ${round(safeH - shaftPad)} H ${neckX} V ${round(safeH)} Z`,
        isLineOnly: false,
      };
    }
    case 'upArrow': {
      const headH = Math.min(safeH * 0.7, ((av.adj2 ?? 50000) / 100000) * safeW);
      const shaftPad = (safeW - safeW * ((av.adj1 ?? 50000) / 100000)) / 2;
      const neckY = round(headH);
      return {
        d: `M ${round(safeW / 2)} 0 L ${round(safeW)} ${neckY} H ${round(safeW - shaftPad)} V ${round(safeH)} H ${round(shaftPad)} V ${neckY} H 0 Z`,
        isLineOnly: false,
      };
    }
    case 'downArrow': {
      const headH = Math.min(safeH * 0.7, ((av.adj2 ?? 50000) / 100000) * safeW);
      const shaftPad = (safeW - safeW * ((av.adj1 ?? 50000) / 100000)) / 2;
      const neckY = round(safeH - headH);
      return {
        d: `M ${round(shaftPad)} 0 H ${round(safeW - shaftPad)} V ${neckY} H ${round(safeW)} L ${round(safeW / 2)} ${round(safeH)} L 0 ${neckY} H ${round(shaftPad)} Z`,
        isLineOnly: false,
      };
    }
    case 'plus':
    case 'mathPlus': {
      const arm = minDim * ((av.adj ?? 25000) / 100000);
      const x1 = round(arm);
      const x2 = round(safeW - arm);
      const y1 = round(arm);
      const y2 = round(safeH - arm);
      return {
        d: `M ${x1} 0 H ${x2} V ${y1} H ${round(safeW)} V ${y2} H ${x2} V ${round(safeH)} H ${x1} V ${y2} H 0 V ${y1} H ${x1} Z`,
        isLineOnly: false,
      };
    }
    case 'star4':
    case 'star5':
    case 'star6':
    case 'star8': {
      const points = preset === 'star4' ? 4 : preset === 'star6' ? 6 : preset === 'star8' ? 8 : 5;
      const cx = safeW / 2;
      const cy = safeH / 2;
      const rxOuter = safeW / 2;
      const ryOuter = safeH / 2;
      const innerFactor = preset === 'star5' ? 0.382 : 0.45;
      const cmds: string[] = [];
      for (let i = 0; i < points * 2; i++) {
        const angle = -Math.PI / 2 + (i * Math.PI) / points;
        const factor = i % 2 === 0 ? 1 : innerFactor;
        const x = round(cx + Math.cos(angle) * rxOuter * factor);
        const y = round(cy + Math.sin(angle) * ryOuter * factor);
        cmds.push(`${i === 0 ? 'M' : 'L'} ${x} ${y}`);
      }
      cmds.push('Z');
      return { d: cmds.join(' '), isLineOnly: false };
    }
    case 'heart': {
      const cx = round(safeW / 2);
      return {
        d: `M ${cx} ${round(safeH * 0.92)} C ${round(safeW * 0.08)} ${round(safeH * 0.6)}, 0 ${round(safeH * 0.25)}, ${round(safeW * 0.25)} ${round(safeH * 0.12)} C ${round(safeW * 0.4)} ${round(safeH * 0.03)}, ${cx} ${round(safeH * 0.18)}, ${cx} ${round(safeH * 0.25)} C ${cx} ${round(safeH * 0.18)}, ${round(safeW * 0.6)} ${round(safeH * 0.03)}, ${round(safeW * 0.75)} ${round(safeH * 0.12)} C ${round(safeW)} ${round(safeH * 0.25)}, ${round(safeW * 0.92)} ${round(safeH * 0.6)}, ${cx} ${round(safeH * 0.92)} Z`,
        isLineOnly: false,
      };
    }
    case 'cloud':
    case 'cloudCallout': {
      return {
        d: `M ${round(safeW * 0.22)} ${round(safeH * 0.78)} C ${round(safeW * 0.05)} ${round(safeH * 0.78)}, 0 ${round(safeH * 0.56)}, ${round(safeW * 0.12)} ${round(safeH * 0.44)} C ${round(safeW * 0.1)} ${round(safeH * 0.24)}, ${round(safeW * 0.28)} ${round(safeH * 0.12)}, ${round(safeW * 0.44)} ${round(safeH * 0.18)} C ${round(safeW * 0.54)} ${round(safeH * 0.04)}, ${round(safeW * 0.78)} ${round(safeH * 0.08)}, ${round(safeW * 0.82)} ${round(safeH * 0.28)} C ${round(safeW * 0.98)} ${round(safeH * 0.34)}, ${round(safeW)} ${round(safeH * 0.68)}, ${round(safeW * 0.82)} ${round(safeH * 0.78)} Z`,
        isLineOnly: false,
      };
    }
    default: {
      return {
        d: `M 0 0 H ${round(safeW)} V ${round(safeH)} H 0 Z`,
        isLineOnly: false,
      };
    }
  }
}

export function buildCustomGeometryPath(
  custGeomEl: Element,
  shapeW: number,
  shapeH: number,
): GeometryPathResult | null {
  const pathLst = firstChild(custGeomEl, 'pathLst');
  if (!pathLst) return null;

  const paths = childElements(pathLst, 'path');
  if (paths.length === 0) return null;

  const segments: string[] = [];
  let hasClose = false;

  for (const pathEl of paths) {
    const pw = Number(getAttr(pathEl, 'w') ?? shapeW) || shapeW;
    const ph = Number(getAttr(pathEl, 'h') ?? shapeH) || shapeH;
    const sx = shapeW / Math.max(1, pw);
    const sy = shapeH / Math.max(1, ph);

    const mapPt = (pt: Element | null): [number, number] | null => {
      if (!pt) return null;
      const x = Number(getAttr(pt, 'x') ?? 0) * sx;
      const y = Number(getAttr(pt, 'y') ?? 0) * sy;
      if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
      return [round(x), round(y)];
    };

    for (const cmd of childElements(pathEl)) {
      switch (cmd.localName) {
        case 'moveTo': {
          const p = mapPt(firstChild(cmd, 'pt'));
          if (p) segments.push(`M ${p[0]} ${p[1]}`);
          break;
        }
        case 'lnTo': {
          const p = mapPt(firstChild(cmd, 'pt'));
          if (p) segments.push(`L ${p[0]} ${p[1]}`);
          break;
        }
        case 'cubicBezTo': {
          const pts = childElements(cmd, 'pt');
          if (pts.length >= 3) {
            const p1 = mapPt(pts[0]);
            const p2 = mapPt(pts[1]);
            const p3 = mapPt(pts[2]);
            if (p1 && p2 && p3) {
              segments.push(`C ${p1[0]} ${p1[1]}, ${p2[0]} ${p2[1]}, ${p3[0]} ${p3[1]}`);
            }
          }
          break;
        }
        case 'quadBezTo': {
          const pts = childElements(cmd, 'pt');
          if (pts.length >= 2) {
            const p1 = mapPt(pts[0]);
            const p2 = mapPt(pts[1]);
            if (p1 && p2) {
              segments.push(`Q ${p1[0]} ${p1[1]}, ${p2[0]} ${p2[1]}`);
            }
          }
          break;
        }
        case 'close': {
          segments.push('Z');
          hasClose = true;
          break;
        }
        default:
          break;
      }
    }
  }

  if (segments.length === 0) return null;
  return { d: segments.join(' '), isLineOnly: !hasClose };
}
