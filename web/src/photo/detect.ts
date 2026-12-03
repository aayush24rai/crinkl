// Finds the receipt in a small copy of a photo, so OCR can skip a busy background.
// Pure pixel math, kept apart from the canvas code so it runs in unit tests.
import type { CropBox } from './math';

// The long side of the copy the app looks at. Shrinking also blurs fine background
// patterns (wood grain, fabric) into flat gray.
export const DETECT_SIDE = 256;

const MIN_CONTRAST = 40; // gray levels between the light and dark groups
const MIN_AREA = 0.1; // of the photo
const MAX_BOX = 0.9; // of the photo: more than this and cropping gains nothing
const MIN_FILL = 0.4; // of its box: below this it is scattered texture, not paper
const MARGIN = 0.02; // of the photo's width or height, on each side
// Opening (erode, then dilate) with a (2r+1)-pixel square removes bright lines and
// specks narrower than that, so they can't join the receipt.
const OPEN_RADIUS = 1;
// A thin dark line across the receipt (a fold, a dashed separator) splits it in two.
// Sizeable regions whose boxes come within this many pixels are joined back.
const JOIN_GAP = 4;
const JOIN_MIN_AREA = 0.02; // of the photo: smaller pieces are never joined

// Receipts are bright paper. Splits the pixels into light and dark (Otsu's method),
// takes the largest connected light region (with any sizeable pieces right next to
// it, so a fold doesn't cut the receipt in two), and returns its box plus a margin as
// fractions of the photo. Returns null when it is unsure; the caller then uses the
// whole photo.
export function detectReceipt(data: Uint8ClampedArray, width: number, height: number): CropBox | null {
  const total = width * height;
  if (total === 0) return null;
  const luma = new Uint8Array(total);
  const histogram = new Uint32Array(256);
  for (let p = 0; p < total; p++) {
    const i = p * 4;
    const v = Math.round(0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!);
    luma[p] = v;
    histogram[v]!++;
  }
  const split = otsu(histogram, total);
  if (!split || split.brightMean - split.darkMean < MIN_CONTRAST) return null;

  let mask = new Uint8Array(total);
  for (let p = 0; p < total; p++) mask[p] = luma[p]! > split.threshold ? 1 : 0;
  mask = dilate(erode(mask, width, height), width, height);

  const region = joinNeighbours(regions(mask, width, height), total * JOIN_MIN_AREA);
  if (!region || region.count < total * MIN_AREA) return null;
  const boxWidth = region.maxX - region.minX + 1;
  const boxHeight = region.maxY - region.minY + 1;
  if (boxWidth * boxHeight > total * MAX_BOX) return null;
  if (region.count < boxWidth * boxHeight * MIN_FILL) return null;
  return {
    left: Math.max(0, region.minX / width - MARGIN),
    top: Math.max(0, region.minY / height - MARGIN),
    right: Math.min(1, (region.maxX + 1) / width + MARGIN),
    bottom: Math.min(1, (region.maxY + 1) / height + MARGIN),
  };
}

// The threshold that best separates two groups of brightness (light: above it).
function otsu(histogram: Uint32Array, total: number) {
  let sum = 0;
  for (let v = 0; v < 256; v++) sum += v * histogram[v]!;
  let darkCount = 0;
  let darkSum = 0;
  let best: { threshold: number; darkMean: number; brightMean: number; score: number } | null = null;
  for (let t = 0; t < 255; t++) {
    darkCount += histogram[t]!;
    darkSum += t * histogram[t]!;
    const brightCount = total - darkCount;
    if (darkCount === 0 || brightCount === 0) continue;
    const darkMean = darkSum / darkCount;
    const brightMean = (sum - darkSum) / brightCount;
    const score = darkCount * brightCount * (brightMean - darkMean) ** 2;
    if (!best || score > best.score) best = { threshold: t, darkMean, brightMean, score };
  }
  return best;
}

// Counts of set pixels in every (2r+1)-square window, clipped at the edges.
function windowCounts(mask: Uint8Array, width: number, height: number, visit: (p: number, count: number, size: number) => void) {
  const stride = width + 1;
  const integral = new Uint32Array(stride * (height + 1));
  for (let y = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++) {
      row += mask[y * width + x]!;
      integral[(y + 1) * stride + x + 1] = integral[y * stride + x + 1]! + row;
    }
  }
  const r = OPEN_RADIUS;
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(height, y + r + 1);
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(width, x + r + 1);
      const count = integral[y1 * stride + x1]! - integral[y0 * stride + x1]! - integral[y1 * stride + x0]! + integral[y0 * stride + x0]!;
      visit(y * width + x, count, (x1 - x0) * (y1 - y0));
    }
  }
}

function erode(mask: Uint8Array, width: number, height: number) {
  const out = new Uint8Array(mask.length);
  windowCounts(mask, width, height, (p, count, size) => (out[p] = count === size ? 1 : 0));
  return out;
}

function dilate(mask: Uint8Array, width: number, height: number) {
  const out = new Uint8Array(mask.length);
  windowCounts(mask, width, height, (p, count) => (out[p] = count > 0 ? 1 : 0));
  return out;
}

type Region = { count: number; minX: number; minY: number; maxX: number; maxY: number };

// Every 4-connected region of set pixels, by flood fill with an explicit stack.
function regions(mask: Uint8Array, width: number, height: number) {
  const seen = new Uint8Array(mask.length);
  const stack = new Int32Array(mask.length);
  const found: Region[] = [];
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || seen[start]) continue;
    const region: Region = { count: 0, minX: width, minY: height, maxX: 0, maxY: 0 };
    let top = 0;
    stack[top++] = start;
    seen[start] = 1;
    while (top > 0) {
      const p = stack[--top]!;
      const x = p % width;
      const y = (p - x) / width;
      region.count++;
      region.minX = Math.min(region.minX, x);
      region.maxX = Math.max(region.maxX, x);
      region.minY = Math.min(region.minY, y);
      region.maxY = Math.max(region.maxY, y);
      const push = (q: number) => {
        if (mask[q] && !seen[q]) {
          seen[q] = 1;
          stack[top++] = q;
        }
      };
      if (x > 0) push(p - 1);
      if (x < width - 1) push(p + 1);
      if (y > 0) push(p - width);
      if (y < height - 1) push(p + width);
    }
    found.push(region);
  }
  return found;
}

// The largest region, joined with every region of at least `minCount` pixels whose
// box comes within JOIN_GAP of it, repeated until nothing more joins.
function joinNeighbours(all: Region[], minCount: number): Region | null {
  if (all.length === 0) return null;
  const sorted = [...all].sort((a, b) => b.count - a.count);
  const joined = { ...sorted[0]! };
  let rest = sorted.slice(1).filter((r) => r.count >= minCount);
  let grew = true;
  while (grew) {
    grew = false;
    rest = rest.filter((r) => {
      const near =
        r.minX <= joined.maxX + JOIN_GAP &&
        r.maxX >= joined.minX - JOIN_GAP &&
        r.minY <= joined.maxY + JOIN_GAP &&
        r.maxY >= joined.minY - JOIN_GAP;
      if (!near) return true;
      joined.count += r.count;
      joined.minX = Math.min(joined.minX, r.minX);
      joined.maxX = Math.max(joined.maxX, r.maxX);
      joined.minY = Math.min(joined.minY, r.minY);
      joined.maxY = Math.max(joined.maxY, r.maxY);
      grew = true;
      return false;
    });
  }
  return joined;
}
