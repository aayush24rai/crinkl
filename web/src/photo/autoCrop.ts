import { decodeAt, loadImage, newCanvas, release } from './canvas';
import { DETECT_SIDE, detectReceipt } from './detect';
import { fitSize, type CropBox } from './math';

// The receipt's box in the upright photo, or null when it can't tell (or the photo
// can't be decoded here). The copy it looks at is at most 256 px on the long side,
// lives only in memory and is freed before returning. Nothing is uploaded.
export async function findReceipt(file: Blob): Promise<CropBox | null> {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    if (!img.naturalWidth || !img.naturalHeight) return null;
    const size = fitSize(img.naturalWidth, img.naturalHeight, DETECT_SIDE);
    const source = await decodeAt(file, img, size);
    let pixels: ImageData;
    try {
      const { canvas, ctx } = newCanvas(size.width, size.height);
      try {
        ctx.drawImage(source, 0, 0, size.width, size.height);
        pixels = ctx.getImageData(0, 0, size.width, size.height);
      } finally {
        release(canvas);
      }
    } finally {
      release(source);
    }
    return detectReceipt(pixels.data, size.width, size.height);
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}
