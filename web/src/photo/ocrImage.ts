import { decodeAt, loadImage, newCanvas, release, toBlob } from './canvas';
import { adaptiveThreshold, cropToRect, decodeSize, grayscaleWithContrast, type CropBox } from './math';

// The switch for the OCR copy's last step (owner decision 2026-12-01). true: a local
// adaptive threshold makes every pixel black or white. false: contrast only
// (grayscale with stretched contrast), leaving binarization to Tesseract, which
// sometimes reads grayscale better. Flip it if real iPhone photos read worse.
export const OCR_ADAPTIVE_THRESHOLD = true;

// A copy of the cropped photo prepared for reading: as many pixels as iOS Safari's
// canvas limit allows (not the stored photo's 1600 px), grayscale, contrast
// stretched, then thresholded. It lives only in memory: it is never uploaded or
// stored, and the caller drops it after OCR. PNG keeps it lossless.
export async function prepareOcrImage(file: Blob, crop: CropBox): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    if (!img.naturalWidth || !img.naturalHeight) throw new Error('image has no size');
    const source = await decodeAt(file, img, decodeSize(img.naturalWidth, img.naturalHeight, crop, Infinity));
    let target: ReturnType<typeof newCanvas>;
    try {
      const rect = cropToRect(crop, source.width, source.height);
      target = newCanvas(rect.width, rect.height);
      target.ctx.drawImage(source, rect.x, rect.y, rect.width, rect.height, 0, 0, rect.width, rect.height);
    } finally {
      release(source);
    }
    const { canvas, ctx } = target;
    try {
      prepareInPlace(ctx, canvas.width, canvas.height);
      const blob = await toBlob(canvas, 'image/png');
      if (!blob) throw new Error('could not encode the OCR copy');
      return blob;
    } finally {
      release(canvas);
    }
  } finally {
    URL.revokeObjectURL(url);
  }
}

// A separate function so the pixel copy can be freed before the PNG encode starts.
function prepareInPlace(ctx: CanvasRenderingContext2D, width: number, height: number) {
  const image = ctx.getImageData(0, 0, width, height);
  grayscaleWithContrast(image.data);
  if (OCR_ADAPTIVE_THRESHOLD) adaptiveThreshold(image.data, width, height);
  ctx.putImageData(image, 0, 0);
}
