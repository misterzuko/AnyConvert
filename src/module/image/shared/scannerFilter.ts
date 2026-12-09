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
        const rowOff = ny * cols;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= cols) continue;
          sum += grid[rowOff + nx];
          count++;
        }
      }
      out[y * cols + x] = sum / count;
    }
  }
  return out;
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
 * Compute a high-contrast 1-channel grayscale (`0..255`, `width * height`)
 * document scanner buffer directly from RGBA pixel data.
 */
export function computeBwScannerGrayscale(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): Uint8Array {
  const totalPixels = width * height;
  if (width <= 0 || height <= 0 || data.length < totalPixels * 4) {
    return new Uint8Array(0);
  }

  const cellSize = Math.max(16, Math.round(Math.min(width, height) / 24));
  const gridCols = Math.max(1, Math.ceil(width / cellSize));
  const gridRows = Math.max(1, Math.ceil(height / cellSize));
  const maxGridCol = gridCols - 1;
  const maxGridRow = gridRows - 1;
  let bgGrid: Float32Array = new Float32Array(gridCols * gridRows);

  const gray = new Uint8Array(totalPixels);
  let globalMax = 0;

  // Fused Pass 1 + Pass 2: integer fixed-point luma + coarse background max grid
  // without per-pixel float division.
  for (let y = 0; y < height; y++) {
    const gy = Math.min(maxGridRow, (y / cellSize) | 0);
    const rowOffset = y * width;
    const gridRowOffset = gy * gridCols;
    let gx = 0;
    let nextCellX = cellSize;

    for (let x = 0; x < width; x++) {
      if (x === nextCellX) {
        if (gx < maxGridCol) gx++;
        nextCellX += cellSize;
      }

      const i = rowOffset + x;
      const idx = i << 2;
      const alpha = data[idx + 3];
      let lum: number;

      if (alpha === 255) {
        lum = (77 * data[idx] + 150 * data[idx + 1] + 29 * data[idx + 2] + 128) >> 8;
      } else if (alpha === 0) {
        lum = 255;
      } else {
        const a = alpha / 255;
        const invA = 255 * (1 - a);
        const r = data[idx] * a + invA;
        const g = data[idx + 1] * a + invA;
        const b = data[idx + 2] * a + invA;
        lum = (0.299 * r + 0.587 * g + 0.114 * b + 0.5) | 0;
      }

      gray[i] = lum;
      if (lum > globalMax) globalMax = lum;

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

  // Precompute column bilinear indices/weights once (hoisted out of W*H loop)
  const invCellSize = 1 / cellSize;
  const x0Table = new Int32Array(width);
  const x1Table = new Int32Array(width);
  const txTable = new Float32Array(width);
  for (let x = 0; x < width; x++) {
    const cx = Math.min(maxGridCol, Math.max(0, x * invCellSize - 0.5));
    const x0 = cx | 0;
    x0Table[x] = x0;
    x1Table[x] = x0 < maxGridCol ? x0 + 1 : maxGridCol;
    txTable[x] = cx - x0;
  }

  // Pass 3 (in-place on `gray`): illumination normalization + histogram
  const hist = new Uint32Array(256);
  for (let y = 0; y < height; y++) {
    const cy = Math.min(maxGridRow, Math.max(0, y * invCellSize - 0.5));
    const y0 = cy | 0;
    const y1 = y0 < maxGridRow ? y0 + 1 : maxGridRow;
    const ty = cy - y0;
    const row0Off = y0 * gridCols;
    const row1Off = y1 * gridCols;
    const rowOffset = y * width;

    for (let x = 0; x < width; x++) {
      const x0 = x0Table[x];
      const x1 = x1Table[x];
      const tx = txTable[x];

      const v00 = bgGrid[row0Off + x0];
      const v10 = bgGrid[row0Off + x1];
      const v01 = bgGrid[row1Off + x0];
      const v11 = bgGrid[row1Off + x1];

      const top = v00 + (v10 - v00) * tx;
      const bottom = v01 + (v11 - v01) * tx;
      let bg = top + (bottom - top) * ty;
      if (bg < 40) bg = 40;

      const i = rowOffset + x;
      let norm = ((gray[i] * 255) / bg + 0.5) | 0;
      if (norm > 255) norm = 255;
      gray[i] = norm;
      hist[norm]++;
    }
  }

  // Pass 4: 256-entry LUT mapping for Otsu adaptive thresholding
  const threshold = computeOtsuThreshold(hist, totalPixels);
  const band = 18;
  const low = threshold - band;
  const high = threshold + band;
  const span = high - low;
  const lut = new Uint8Array(256);
  for (let v = 0; v < 256; v++) {
    if (v <= low) {
      lut[v] = 0;
    } else if (v >= high) {
      lut[v] = 255;
    } else {
      lut[v] = Math.round(((v - low) / span) * 255);
    }
  }

  for (let i = 0; i < totalPixels; i++) {
    gray[i] = lut[gray[i]];
  }

  return gray;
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

  const gray = computeBwScannerGrayscale(data, width, height);
  for (let i = 0; i < totalPixels; i++) {
    const out = gray[i];
    const idx = i << 2;
    data[idx] = out;
    data[idx + 1] = out;
    data[idx + 2] = out;
    data[idx + 3] = 255;
  }
}
