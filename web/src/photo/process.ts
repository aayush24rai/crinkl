import { decodeAt, loadImage, newCanvas, PhotoRejected, release, toBlob, UNREADABLE } from './canvas';
import { isCleanJpeg, isHeif, stripMetadata } from './jpeg';
import { cropToRect, decodeSize, fitSize, grayscaleWithContrast, type CropBox } from './math';

// The bucket's limit (pilot contract).
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
const QUALITIES = [0.8, 0.6];

export { PhotoRejected };

const UNSUPPORTED_FORMAT = "This photo format isn't supported in this browser. Use Safari, or save the photo as JPEG.";
const UNSAFE = 'This photo could not be cleaned up safely, so it was not uploaded.';

// The cropped part, at most 1600 px on the long side, grayscale with stretched
// contrast. Releases `source`.
function drawWorking(source: ImageBitmap | HTMLCanvasElement, crop: CropBox) {
  try {
    const rect = cropToRect(crop, source.width, source.height);
    const size = fitSize(rect.width, rect.height);
    const { canvas, ctx } = newCanvas(size.width, size.height);
    ctx.drawImage(source, rect.x, rect.y, rect.width, rect.height, 0, 0, size.width, size.height);
    const image = ctx.getImageData(0, 0, size.width, size.height);
    grayscaleWithContrast(image.data);
    ctx.putImageData(image, 0, 0);
    return canvas;
  } finally {
    release(source);
  }
}

// Turns a photo into the only image that is ever stored: cropped, at most 1600 px
// on the long side, grayscale with stretched contrast, re-encoded as JPEG with every
// metadata segment removed. Any failure rejects the photo; the raw file is never
// used as a fallback.
export async function processPhoto(file: Blob, crop: CropBox): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url).catch(async () => {
      const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
      throw new PhotoRejected(isHeif(head) ? UNSUPPORTED_FORMAT : UNREADABLE);
    });
    if (!img.naturalWidth || !img.naturalHeight) throw new PhotoRejected(UNREADABLE);
    const decoded = decodeSize(img.naturalWidth, img.naturalHeight, crop);
    const canvas = drawWorking(await decodeAt(file, img, decoded), crop);
    try {
      for (const quality of QUALITIES) {
        const blob = await toBlob(canvas, 'image/jpeg', quality);
        if (!blob) throw new PhotoRejected(UNREADABLE);
        const clean = stripMetadata(new Uint8Array(await blob.arrayBuffer()));
        if (!clean || !isCleanJpeg(clean)) throw new PhotoRejected(UNSAFE);
        if (clean.length > MAX_UPLOAD_BYTES) continue;
        return new Blob([clean], { type: 'image/jpeg' });
      }
      throw new PhotoRejected('This photo is too large even after shrinking. Try cropping it.');
    } finally {
      release(canvas);
    }
  } finally {
    URL.revokeObjectURL(url);
  }
}
