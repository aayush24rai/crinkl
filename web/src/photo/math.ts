// Pure image math, kept apart from the canvas code so it runs in unit tests.

export function fitSize(width: number, height: number, maxSide: number) {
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

// `box` grown by `margin` (a fraction of the photo's width or height) on each side,
// kept inside the photo.
export function addMargin(box: CropBox, margin: number): CropBox {
  return {
    left: Math.max(0, box.left - margin),
    top: Math.max(0, box.top - margin),
    right: Math.min(1, box.right + margin),
    bottom: Math.min(1, box.bottom + margin),
  };
}

// Margins around the detected paper. OCR reads a tight box; the stored photo keeps
// more, because detection runs on a 256 px copy (1 px is about 0.4% of the photo)
// and a faded or torn edge can fall below its threshold.
export const OCR_MARGIN = 0.02;
export const STORED_MARGIN = 0.04;

// What one photo becomes: the part that is stored (`crop`), the part the stored size
// is judged on (`region`, null when unknown) and the part OCR reads (`ocr`). A manual
// crop wins for all three; else the detected `paper` (without margin) sets them; else
// the whole photo is stored and read.
export function photoAreas(manual: CropBox | null, paper: CropBox | null) {
  if (manual) return { crop: manual, region: manual, ocr: manual };
  if (paper) return { crop: addMargin(paper, STORED_MARGIN), region: paper, ocr: addMargin(paper, OCR_MARGIN) };
  return { crop: FULL_CROP, region: null, ocr: FULL_CROP };
}

// iOS Safari's limit on canvas area (4096 x 4096). No canvas or decoded bitmap may
// be larger; an iPhone photo (8064 x 6048) is about three times this.
export const MAX_PIXELS = 4096 * 4096;

// The size to decode the whole upright photo at: the cropped part comes out at about
// `maxSide` px (never short, at most 1 px over from rounding its edges) and the whole
// image stays within MAX_PIXELS and the photo's own size.
// The OCR copy passes Infinity: as many pixels as the limit allows.
export function decodeSize(width: number, height: number, crop: CropBox, maxSide: number) {
  const rect = cropToRect(crop, width, height);
  const long = Math.max(rect.width, rect.height);
  const limit = Math.min(1, Math.sqrt(MAX_PIXELS / (width * height)));
  // The epsilon stops float error turning an exact 1600 into 1599; it can't push the
  // area over MAX_PIXELS, because it only rounds up values within 1e-6 of an integer.
  const at = (scale: number) => ({
    width: Math.max(1, Math.floor(width * scale + 1e-6)),
    height: Math.max(1, Math.floor(height * scale + 1e-6)),
  });
  const cropLong = (size: { width: number; height: number }) => {
    const r = cropToRect(crop, size.width, size.height);
    return Math.max(r.width, r.height);
  };
  const scale = Math.min(limit, maxSide / long);
  let best = at(scale);
  // Each crop edge is rounded on its own (cropToRect), which can cost the cropped part
  // a pixel. When maxSide sets the size, step up by quarter pixels until it comes out
  // at maxSide, never past it, the photo's own size or MAX_PIXELS.
  const want = Math.floor(maxSide + 1e-6);
  for (let step = 1; step <= 4 && scale < limit && cropLong(best) < want; step++) {
    const next = at(Math.min(limit, (want + step / 4) / long));
    if (cropLong(next) <= want) best = next;
  }
  return best;
}

// The stored photo's size is set by the receipt's print density, so every digit stays
// readable (Rev. Proc. 97-22). The target is 8 px per mm on an assumed 80 mm wide
// thermal receipt: the receipt's short side comes out at RECEIPT_SIDE px or more.
export const RECEIPT_SIDE = 640;
// Never smaller than the stored photo was before density sizing.
export const MIN_STORED_SIDE = 1600;
export const MAX_STORED_SIDE = 4000;

// The long side, in px, for the stored part (`crop`) of a width x height photo, judged
// on the receipt `region`. With no region, or a region that is the whole photo, the
// density can't be judged and the cap is used. decodeSize then keeps it within the
// photo's own size and MAX_PIXELS.
export function storedLongSide(width: number, height: number, crop: CropBox, region: CropBox | null) {
  if (!region || isFullCrop(region)) return MAX_STORED_SIDE;
  const stored = cropToRect(crop, width, height);
  const receipt = cropToRect(region, width, height);
  const needed = (RECEIPT_SIDE * Math.max(stored.width, stored.height)) / Math.min(receipt.width, receipt.height);
  return Math.min(MAX_STORED_SIDE, Math.max(MIN_STORED_SIDE, needed));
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
