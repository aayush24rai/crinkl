import { decodeAt, loadImage, newCanvas, release } from './canvas';
import { cropToRect, decodeSize, type CropBox } from './math';

// A copy of the cropped photo for reading: as many pixels as iOS Safari's canvas
// limit allows (not the stored photo's 1600 px), in colour, as PP-OCR is trained on
// colour photos (ADR 0016). It lives only in memory: it is never uploaded or stored,
// and the OCR worker drops it after reading.
export async function prepareOcrImage(file: Blob, crop: CropBox): Promise<ImageData> {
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
    try {
      return target.ctx.getImageData(0, 0, target.canvas.width, target.canvas.height);
    } finally {
      release(target.canvas);
    }
  } finally {
    URL.revokeObjectURL(url);
  }
}
