// Pure image math, kept apart from the canvas code so it runs in unit tests.

export const MAX_SIDE = 1600;

export function fitSize(width: number, height: number, maxSide = MAX_SIDE) {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

// A crop as fractions (0..1) of the upright photo, so it doesn't depend on the
// photo's pixel size. The default is the whole photo.
export type CropBox = { left: number; top: number; right: number; bottom: number };
export type Corner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export const FULL_CROP: CropBox = { left: 0, top: 0, right: 1, bottom: 1 };
export const MIN_CROP = 0.05;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export function moveCorner(box: CropBox, corner: Corner, x: number, y: number): CropBox {
  const next = { ...box };
  x = clamp01(x);
  y = clamp01(y);
  if (corner === 'top-left' || corner === 'bottom-left') next.left = Math.min(x, box.right - MIN_CROP);
  else next.right = Math.max(x, box.left + MIN_CROP);
  if (corner === 'top-left' || corner === 'top-right') next.top = Math.min(y, box.bottom - MIN_CROP);
  else next.bottom = Math.max(y, box.top + MIN_CROP);
  return next;
}

export function isFullCrop(box: CropBox): boolean {
  return box.left === 0 && box.top === 0 && box.right === 1 && box.bottom === 1;
}

export function cropToRect(box: CropBox, width: number, height: number) {
  const x = Math.round(clamp01(box.left) * width);
  const y = Math.round(clamp01(box.top) * height);
  const right = Math.round(clamp01(box.right) * width);
  const bottom = Math.round(clamp01(box.bottom) * height);
  return { x, y, width: Math.max(1, right - x), height: Math.max(1, bottom - y) };
}

// Turns RGBA pixels into grayscale in place, then stretches contrast so the 2nd
// and 98th percentiles of brightness map to black and white. Faded thermal
// receipts become easier to read for people and for OCR.
export function grayscaleWithContrast(data: Uint8ClampedArray): void {
  const pixels = data.length / 4;
  if (pixels === 0) return;
  const histogram = new Uint32Array(256);
  for (let i = 0; i < data.length; i += 4) {
    const luma = Math.round(0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!);
    data[i] = luma;
    histogram[luma]!++;
  }
  const low = percentile(histogram, pixels, 0.02);
  const high = percentile(histogram, pixels, 0.98);
  const range = high - low;
  for (let i = 0; i < data.length; i += 4) {
    const v = range > 0 ? ((data[i]! - low) * 255) / range : data[i]!;
    const out = Math.min(255, Math.max(0, Math.round(v)));
    data[i] = out;
    data[i + 1] = out;
    data[i + 2] = out;
    data[i + 3] = 255;
  }
}

function percentile(histogram: Uint32Array, total: number, p: number): number {
  const target = total * p;
  let seen = 0;
  for (let v = 0; v < 256; v++) {
    seen += histogram[v]!;
    if (seen >= target) return v;
  }
  return 255;
}
