// Canvas helpers shared by the stored photo (process.ts) and the OCR copy (ocrImage.ts).

export class PhotoRejected extends Error {}

export const UNREADABLE =
  "This photo can't be read. Take it again, or set the phone's camera to save JPEG photos.";

export function toBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

export function loadImage(url: string): Promise<HTMLImageElement> {
  const img = new Image();
  return new Promise((resolve, reject) => {
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image did not load'));
    img.src = url;
  });
}

export function newCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new PhotoRejected(UNREADABLE);
  return { canvas, ctx };
}

// The whole upright photo at `size`, decoded at that size so memory stays within
// iOS Safari's limits. If the browser ignores the resize options (the bitmap comes
// back at another size), the image is drawn onto a canvas of that size instead.
export async function decodeAt(file: Blob, img: HTMLImageElement, size: { width: number; height: number }) {
  const bitmap = await createImageBitmap(file, {
    imageOrientation: 'from-image',
    resizeWidth: size.width,
    resizeHeight: size.height,
    resizeQuality: 'high',
  }).catch(() => null);
  if (bitmap && bitmap.width === size.width && bitmap.height === size.height) return bitmap;
  bitmap?.close();
  const { canvas, ctx } = newCanvas(size.width, size.height);
  ctx.drawImage(img, 0, 0, size.width, size.height);
  return canvas;
}

// Frees the pixels now rather than at garbage collection: iOS Safari caps the total
// canvas memory, so a batch of photos could otherwise run out.
export function release(source: ImageBitmap | HTMLCanvasElement) {
  if (source instanceof ImageBitmap) source.close();
  else source.width = source.height = 0;
}
