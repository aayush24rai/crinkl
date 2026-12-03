import { describe, expect, test, vi } from 'vitest';

// jsdom has no canvas, so the canvas helpers are stood in for: the decoded photo is
// 4000 × 2000, and the crop canvas hands back red pixels.
const calls = vi.hoisted(() => ({ draw: [] as unknown[][], size: [] as number[][], released: [] as unknown[], toBlob: 0 }));
vi.mock('./canvas', () => ({
  loadImage: async () => ({ naturalWidth: 4000, naturalHeight: 2000 }),
  decodeAt: async (_f: Blob, _i: unknown, size: { width: number; height: number }) => ({ kind: 'source', ...size }),
  newCanvas: (width: number, height: number) => {
    calls.size.push([width, height]);
    const canvas = { width, height, toBlob: () => calls.toBlob++ };
    const ctx = {
      drawImage: (...args: unknown[]) => calls.draw.push(args),
      getImageData: (_x: number, _y: number, w: number, h: number) => ({
        width: w,
        height: h,
        data: Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => [220, 30, 20, 255][i % 4]!),
      }),
    };
    return { canvas, ctx };
  },
  release: (s: unknown) => calls.released.push(s),
}));

import { prepareOcrImage } from './ocrImage';

describe('OCR copy', () => {
  test('is the cropped area at full resolution, in colour, as pixels with no image encode', async () => {
    URL.createObjectURL = () => 'blob:x';
    URL.revokeObjectURL = () => {};
    const image = await prepareOcrImage(new Blob(['x']), { left: 0.25, top: 0, right: 0.75, bottom: 0.5 });
    expect(calls.size).toEqual([[2000, 1000]]); // half the width, half the height of 4000 × 2000
    expect(calls.draw[0]!.slice(1)).toEqual([1000, 0, 2000, 1000, 0, 0, 2000, 1000]);
    expect([image.width, image.height]).toEqual([2000, 1000]);
    const [r, g, b] = image.data;
    expect(r! > g! && r! > b!).toBe(true); // a red pixel stays red: no black-and-white step
    expect(calls.toBlob).toBe(0);
    expect(calls.released).toHaveLength(2); // the decoded photo and the crop canvas
  });
});
