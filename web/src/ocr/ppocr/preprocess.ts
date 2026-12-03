// PP-OCR input preparation (ppocr/data/imaug/operators.py). Pure.

// DetResizeForTest with resize_long (the PP-OCRv5 mobile detector's inference.yml):
// the long side scaled to 960, each side truncated, then rounded up to a multiple of
// 128 (resize_image_type2's max_stride).
const DET_LONG_SIDE = 960;
const DET_STRIDE = 128;

export function detSize(width: number, height: number): { width: number; height: number } {
  const ratio = DET_LONG_SIDE / Math.max(width, height);
  const up = (v: number) => Math.max(DET_STRIDE, Math.ceil(Math.trunc(v * ratio) / DET_STRIDE) * DET_STRIDE);
  return { width: up(width), height: up(height) };
}

// NormalizeImage for detection: ImageNet mean and std, applied to the BGR channels in
// that order, as the official code reads images as BGR.
export const DET_MEAN = [0.485, 0.456, 0.406] as const;
export const DET_STD = [0.229, 0.224, 0.225] as const;
// Recognition: (x / 255 − 0.5) / 0.5.
export const REC_MEAN = [0.5, 0.5, 0.5] as const;
export const REC_STD = [0.5, 0.5, 0.5] as const;

// RGBA pixels into planar BGR floats (CHW) at `out[offset…]`, row stride `outWidth`
// (the padded tensor width), leaving padding at zero.
export function writeBgr(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  out: Float32Array,
  offset: number,
  outWidth: number,
  outHeight: number,
  mean: readonly number[],
  std: readonly number[],
): void {
  const plane = outWidth * outHeight;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const o = offset + y * outWidth + x;
      out[o] = (rgba[i + 2]! / 255 - mean[0]!) / std[0]!;
      out[o + plane] = (rgba[i + 1]! / 255 - mean[1]!) / std[1]!;
      out[o + 2 * plane] = (rgba[i]! / 255 - mean[2]!) / std[2]!;
    }
  }
}
