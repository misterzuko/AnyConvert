/**
 * Pure-JS Black & White document scanner filter for RGBA ImageData buffers.
 *
 * Uses coarse-grid local illumination estimation + Otsu adaptive thresholding
 * so uneven lighting, shadows, and tinted paper normalize to crisp white while
 * ink and dark text stay sharp black.
 */

function smoothGrid3x3(
  grid: Float32Array,
  cols: number,
  rows: number,
): Float32Array {
  if (cols <= 1 && rows <= 1) return grid;
  const out = new Float32Array(grid.length);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      let sum = 0;
      let count = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= rows) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= cols) continue;
          sum += grid[ny * cols + nx];
          count++;
        }
      }
      out[y * cols + x] = sum / count;
    }
  }
  return out;
}

function sampleGridBilinear(
  grid: Float32Array,
  cols: number,
  rows: number,
  gxFloat: number,
  gyFloat: number,
): number {
  const cx = Math.min(cols - 1, Math.max(0, gxFloat));
  const cy = Math.min(rows - 1, Math.max(0, gyFloat));
  const x0 = Math.floor(cx);
  const y0 = Math.floor(cy);
  const x1 = Math.min(cols - 1, x0 + 1);
  const y1 = Math.min(rows - 1, y0 + 1);
  const tx = cx - x0;
  const ty = cy - y0;

  const v00 = grid[y0 * cols + x0];
  const v10 = grid[y0 * cols + x1];
  const v01 = grid[y1 * cols + x0];
  const v11 = grid[y1 * cols + x1];

  const top = v00 + (v10 - v00) * tx;
  const bottom = v01 + (v11 - v01) * tx;
  return top + (bottom - top) * ty;
}

function computeOtsuThreshold(hist: Uint32Array, totalPixels: number): number {
  let totalSum = 0;
  for (let i = 0; i < 256; i++) {
    totalSum += i * hist[i];
  }

  let sumB = 0;
  let weightB = 0;
  let maxVariance = 0;
  let bestThreshold = 155;

  for (let t = 0; t < 256; t++) {
    weightB += hist[t];
    if (weightB === 0) continue;

    const weightF = totalPixels - weightB;
    if (weightF === 0) break;

    sumB += t * hist[t];
    const meanB = sumB / weightB;
    const meanF = (totalSum - sumB) / weightF;
    const diff = meanB - meanF;
    const variance = weightB * weightF * diff * diff;

    if (variance > maxVariance) {
      maxVariance = variance;
      bestThreshold = t;
    }
  }

  if (maxVariance === 0) {
    return 155;
  }

  return Math.min(195, Math.max(115, bestThreshold));
}

/**
 * Applies a high-contrast black-and-white document scanner effect in place
 * on an RGBA pixel buffer (`Uint8ClampedArray`).
 */
export function applyBwScannerFilter(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): void {
  const totalPixels = width * height;
  if (width <= 0 || height <= 0 || data.length < totalPixels * 4) {
    return;
  }

  const gray = new Uint8Array(totalPixels);
  let globalMax = 0;

  for (let i = 0; i < totalPixels; i++) {
    const idx = i * 4;
    const alpha = data[idx + 3];
    let r = data[idx];
    let g = data[idx + 1];
    let b = data[idx + 2];

    if (alpha < 255) {
      const a = alpha / 255;
      const invA = 255 * (1 - a);
      r = r * a + invA;
      g = g * a + invA;
      b = b * a + invA;
    }

    const lum = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
    gray[i] = lum;
    if (lum > globalMax) globalMax = lum;
  }

  const cellSize = Math.max(16, Math.round(Math.min(width, height) / 24));
  const gridCols = Math.max(1, Math.ceil(width / cellSize));
  const gridRows = Math.max(1, Math.ceil(height / cellSize));
  let bgGrid: Float32Array = new Float32Array(gridCols * gridRows);

  for (let y = 0; y < height; y++) {
    const gy = Math.min(gridRows - 1, Math.floor(y / cellSize));
    const rowOffset = y * width;
    const gridRowOffset = gy * gridCols;
    for (let x = 0; x < width; x++) {
      const gx = Math.min(gridCols - 1, Math.floor(x / cellSize));
      const lum = gray[rowOffset + x];
      const gIdx = gridRowOffset + gx;
      if (lum > bgGrid[gIdx]) {
        bgGrid[gIdx] = lum;
      }
    }
  }

  // Prevent solid dark regions from boosting local background to near-zero
  const bgFloor = Math.max(64, globalMax * 0.55);
  for (let i = 0; i < bgGrid.length; i++) {
    if (bgGrid[i] < bgFloor) {
      bgGrid[i] = bgFloor;
    }
  }

  bgGrid = smoothGrid3x3(bgGrid, gridCols, gridRows);
  bgGrid = smoothGrid3x3(bgGrid, gridCols, gridRows);

  const normalized = new Uint8Array(totalPixels);
  const hist = new Uint32Array(256);

  for (let y = 0; y < height; y++) {
    const gyFloat = y / cellSize - 0.5;
    const rowOffset = y * width;
    for (let x = 0; x < width; x++) {
      const i = rowOffset + x;
      const bg = Math.max(
        40,
        sampleGridBilinear(bgGrid, gridCols, gridRows, x / cellSize - 0.5, gyFloat),
      );
      const norm = Math.min(255, Math.round((gray[i] / bg) * 255));
      normalized[i] = norm;
      hist[norm]++;
    }
  }

  const threshold = computeOtsuThreshold(hist, totalPixels);
  const band = 18;
  const low = threshold - band;
  const high = threshold + band;
  const span = high - low;

  for (let i = 0; i < totalPixels; i++) {
    const norm = normalized[i];
    let out: number;
    if (norm <= low) {
      out = 0;
    } else if (norm >= high) {
      out = 255;
    } else {
      out = Math.round(((norm - low) / span) * 255);
    }

    const idx = i * 4;
    data[idx] = out;
    data[idx + 1] = out;
    data[idx + 2] = out;
    data[idx + 3] = 255;
  }
}
