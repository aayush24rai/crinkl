import { decodeAt, loadImage, newCanvas, PhotoRejected, release, toBlob, UNREADABLE } from './canvas';
import { HEIC_UNAVAILABLE } from './heic';
import { isCleanJpeg, isHeif, stripMetadata } from './jpeg';
import { cropToRect, decodeSize, fitSize, grayscaleWithContrast, MIN_STORED_SIDE, storedLongSide, type CropBox } from './math';

// The bucket's limit (pilot contract).
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
// Over the limit, the quality drops first; at the lowest, the image shrinks by
// SHRINK and the qualities are tried again, down to MIN_STORED_SIDE.
const QUALITIES = [0.8, 0.7, 0.6, 0.5];
const SHRINK = 0.8;

export { PhotoRejected };

const UNSAFE = 'This photo could not be cleaned up safely, so it was not uploaded.';

// The cropped part of the decoded photo, grayscale with stretched contrast.
// Releases `source`.
function drawWorking(source: ImageBitmap | HTMLCanvasElement, crop: CropBox) {
  try {
    const rect = cropToRect(crop, source.width, source.height);
    const { canvas, ctx } = newCanvas(rect.width, rect.height);
    ctx.drawImage(source, rect.x, rect.y, rect.width, rect.height, 0, 0, rect.width, rect.height);
    const image = ctx.getImageData(0, 0, rect.width, rect.height);
    grayscaleWithContrast(image.data);
    ctx.putImageData(image, 0, 0);
    return canvas;
  } finally {
    release(source);
  }
}

function shrink(source: HTMLCanvasElement, longSide: number) {
  const size = fitSize(source.width, source.height, longSide);
  const { canvas, ctx } = newCanvas(size.width, size.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, size.width, size.height);
  return canvas;
}

// The clean JPEG at the highest quality that fits the bucket's limit, or null.
async function encode(canvas: HTMLCanvasElement): Promise<Uint8Array<ArrayBuffer> | null> {
  for (const quality of QUALITIES) {
    const blob = await toBlob(canvas, 'image/jpeg', quality);
    if (!blob) throw new PhotoRejected(UNREADABLE);
    const clean = stripMetadata(new Uint8Array(await blob.arrayBuffer()));
    if (!clean || !isCleanJpeg(clean)) throw new PhotoRejected(UNSAFE);
    if (clean.length <= MAX_UPLOAD_BYTES) return clean;
  }
  return null;
}

// Turns a photo into the only image that is ever stored: cropped, sized so the
// receipt `region` stays readable (storedLongSide), grayscale with stretched
// contrast, re-encoded as JPEG with every metadata segment removed. Any failure
// rejects the photo; the raw file is never used as a fallback.
export async function processPhoto(file: Blob, crop: CropBox, region: CropBox | null): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url).catch(async () => {
      const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
      throw new PhotoRejected(isHeif(head) ? HEIC_UNAVAILABLE : UNREADABLE);
    });
    const { naturalWidth: width, naturalHeight: height } = img;
    if (!width || !height) throw new PhotoRejected(UNREADABLE);
    const decoded = decodeSize(width, height, crop, storedLongSide(width, height, crop, region));
    let canvas = drawWorking(await decodeAt(file, img, decoded), crop);
    try {
      for (;;) {
        const clean = await encode(canvas);
        if (clean) return new Blob([clean], { type: 'image/jpeg' });
        const longSide = Math.max(canvas.width, canvas.height);
        if (longSide <= MIN_STORED_SIDE) throw new PhotoRejected('This photo is too large even after shrinking. Try cropping it.');
        const smaller = shrink(canvas, Math.max(MIN_STORED_SIDE, Math.floor(longSide * SHRINK)));
        release(canvas);
        canvas = smaller;
      }
    } finally {
      release(canvas);
    }
  } finally {
    URL.revokeObjectURL(url);
  }
}
