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

// iOS Safari's limit on canvas area (4096 x 4096). No canvas or decoded bitmap may
// be larger; an iPhone photo (8064 x 6048) is about three times this.
export const MAX_PIXELS = 4096 * 4096;

// The size to decode the whole upright photo at: small enough that the cropped part
// comes out at no more than `maxSide` px and the whole image stays within MAX_PIXELS.
// The OCR copy passes Infinity: as many pixels as the limit allows.
export function decodeSize(width: number, height: number, crop: CropBox, maxSide = MAX_SIDE) {
  const rect = cropToRect(crop, width, height);
  const scale = Math.min(1, maxSide / Math.max(rect.width, rect.height), Math.sqrt(MAX_PIXELS / (width * height)));
  // The epsilon stops float error turning an exact 1600 into 1599; it can't push the
  // area over MAX_PIXELS, because it only rounds up values within 1e-6 of an integer.
  const size = (v: number) => Math.max(1, Math.floor(v * scale + 1e-6));
  return { width: size(width), height: size(height) };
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

// Local (Bradley) threshold on grayscale RGBA pixels, in place: a pixel turns black
// when it is more than `sensitivity` darker than the mean of the window around it,
// and white otherwise. Unlike one global cut-off, it handles a shadow across a
// photographed receipt. The window is an eighth of the image width.
export function adaptiveThreshold(data: Uint8ClampedArray, width: number, height: number, sensitivity = 0.15): void {
  // Integral image: sums of the gray channel. Within MAX_PIXELS, the largest sum
  // (4096 * 4096 * 255) still fits in 32 bits.
  const stride = width + 1;
  const integral = new Uint32Array(stride * (height + 1));
  for (let y = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++) {
      row += data[(y * width + x) * 4]!;
      integral[(y + 1) * stride + x + 1] = integral[y * stride + x + 1]! + row;
    }
  }
  const half = Math.max(1, Math.floor(width / 16));
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - half);
    const y1 = Math.min(height, y + half + 1);
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - half);
      const x1 = Math.min(width, x + half + 1);
      const count = (x1 - x0) * (y1 - y0);
      const sum = integral[y1 * stride + x1]! - integral[y0 * stride + x1]! - integral[y1 * stride + x0]! + integral[y0 * stride + x0]!;
      const i = (y * width + x) * 4;
      const out = data[i]! * count < sum * (1 - sensitivity) ? 0 : 255;
      data[i] = out;
      data[i + 1] = out;
      data[i + 2] = out;
    }
  }
}
