import { isCleanJpeg } from './jpeg';
import { cropToRect, fitSize, grayscaleWithContrast, type CropBox } from './math';

// The bucket's limit (pilot contract).
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
const QUALITIES = [0.8, 0.6];

export class PhotoRejected extends Error {}

const UNREADABLE =
  "This photo can't be read. Take it again, or set the phone's camera to save JPEG photos.";

function toBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
}

// Turns a photo into the only image that is ever stored: cropped, at most 1600 px
// on the long side, grayscale with stretched contrast, re-encoded as JPEG (which
// drops EXIF and GPS). Any failure rejects the photo; the raw file is never used
// as a fallback.
export async function processPhoto(file: Blob, crop: CropBox): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new PhotoRejected(UNREADABLE);
  }
  try {
    const rect = cropToRect(crop, bitmap.width, bitmap.height);
    const size = fitSize(rect.width, rect.height);
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new PhotoRejected(UNREADABLE);
    ctx.drawImage(bitmap, rect.x, rect.y, rect.width, rect.height, 0, 0, size.width, size.height);
    const image = ctx.getImageData(0, 0, size.width, size.height);
    grayscaleWithContrast(image.data);
    ctx.putImageData(image, 0, 0);

    for (const quality of QUALITIES) {
      const blob = await toBlob(canvas, quality);
      if (!blob) throw new PhotoRejected(UNREADABLE);
      if (blob.size > MAX_UPLOAD_BYTES) continue;
      if (!isCleanJpeg(new Uint8Array(await blob.arrayBuffer()))) {
        throw new PhotoRejected('This photo could not be cleaned up safely, so it was not uploaded.');
      }
      return blob;
    }
    throw new PhotoRejected('This photo is too large even after shrinking. Try cropping it.');
  } finally {
    bitmap.close();
  }
}
