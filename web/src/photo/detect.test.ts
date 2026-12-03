// Synthetic pixel arrays only, built here: no photo of a real receipt.
import { describe, expect, test } from 'vitest';
import { detectReceipt } from './detect';

const W = 192;
const H = 256;

type Rect = { x: number; y: number; w: number; h: number };

function image(gray: (x: number, y: number) => number, width = W, height = H) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const v = gray(x, y);
      data[i] = data[i + 1] = data[i + 2] = v;
      data[i + 3] = 255;
    }
  }
  return data;
}

const inside = (r: Rect, x: number, y: number) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;

// A receipt (bright paper with dark text lines) drawn over a background.
function receiptOn(background: (x: number, y: number) => number, r: Rect, paper = 235) {
  return image((x, y) => {
    if (!inside(r, x, y)) return background(x, y);
    const textLine = (y - r.y) % 12 >= 8 && x > r.x + 8 && x < r.x + r.w - 8;
    return textLine ? 60 : paper;
  });
}

// The box detectReceipt should give for a receipt at `r`: its edges plus 2%.
function expectBox(box: ReturnType<typeof detectReceipt>, r: Rect) {
  expect(box).not.toBeNull();
  const want = {
    left: Math.max(0, r.x / W - 0.02),
    top: Math.max(0, r.y / H - 0.02),
    right: Math.min(1, (r.x + r.w) / W + 0.02),
    bottom: Math.min(1, (r.y + r.h) / H + 0.02),
  };
  // Within about 3 px: a background pixel touching the edge can join the receipt,
  // and the cleanup step can trim a sharp corner. Spreading into the background
  // would be far more.
  for (const side of ['left', 'top', 'right', 'bottom'] as const) {
    expect(Math.abs(box![side] - want[side]), side).toBeLessThanOrEqual(0.015);
  }
}

// A small seeded generator, so the noise test is the same on every run.
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const RECEIPT: Rect = { x: 50, y: 40, w: 90, h: 170 };

describe('detectReceipt finds the receipt', () => {
  test('a bright receipt on a dark surface', () => {
    expectBox(detectReceipt(receiptOn(() => 40, RECEIPT), W, H), RECEIPT);
  });

  // The patterns below are 2 px wide, as fine texture is once the photo is shrunk to
  // 256 px; the cleanup step removes them. Wider bright patterns that touch the
  // receipt can join it (a known limit).
  test('on stripes', () => {
    const stripes = (x: number) => (x % 4 < 2 ? 200 : 50);
    expectBox(detectReceipt(receiptOn(stripes, RECEIPT), W, H), RECEIPT);
  });

  test('on a checkerboard', () => {
    const checks = (x: number, y: number) => ((Math.floor(x / 2) + Math.floor(y / 2)) % 2 ? 210 : 40);
    expectBox(detectReceipt(receiptOn(checks, RECEIPT), W, H), RECEIPT);
  });

  test('on random noise', () => {
    const random = seeded(7);
    expectBox(detectReceipt(receiptOn(() => Math.floor(random() * 256), RECEIPT), W, H), RECEIPT);
  });

  test('dark text lines do not split the receipt', () => {
    const dense = image((x, y) => {
      if (!inside(RECEIPT, x, y)) return 40;
      return (y - RECEIPT.y) % 6 >= 3 && x > RECEIPT.x + 6 && x < RECEIPT.x + RECEIPT.w - 6 ? 30 : 240;
    });
    expectBox(detectReceipt(dense, W, H), RECEIPT);
  });

  for (const thickness of [1, 3]) {
    test(`a ${thickness} px dark line across the whole receipt (a fold) does not cut it in two`, () => {
      const fold = RECEIPT.y + 100;
      const data = image((x, y) => {
        if (!inside(RECEIPT, x, y)) return 40;
        return y >= fold && y < fold + thickness ? 50 : 235;
      });
      expectBox(detectReceipt(data, W, H), RECEIPT);
    });
  }

  test('a tilted receipt gives its upright bounding box', () => {
    const cx = 96;
    const cy = 128;
    const diamond = image((x, y) => (Math.abs(x - cx) + Math.abs(y - cy) <= 70 ? 235 : 40));
    expectBox(detectReceipt(diamond, W, H), { x: cx - 70, y: cy - 70, w: 141, h: 141 });
  });

  test('of two bright regions far apart, the larger wins, even when the other is sizeable', () => {
    const other: Rect = { x: 160, y: 150, w: 28, h: 100 }; // 5.7% of the photo, 20 px away
    const data = image((x, y) => (inside(RECEIPT, x, y) || inside(other, x, y) ? 235 : 40));
    expectBox(detectReceipt(data, W, H), RECEIPT);
  });

  test('of two bright regions, the larger wins', () => {
    const small: Rect = { x: 150, y: 10, w: 30, h: 30 };
    const data = image((x, y) => (inside(RECEIPT, x, y) || inside(small, x, y) ? 235 : 40));
    expectBox(detectReceipt(data, W, H), RECEIPT);
  });

  test('the margin stays inside the photo at its edges', () => {
    const edge: Rect = { x: 0, y: 0, w: 120, h: 200 };
    const box = detectReceipt(receiptOn(() => 40, edge), W, H);
    expect(box).toMatchObject({ left: 0, top: 0 });
    expectBox(box, edge);
  });
});

describe('detectReceipt is unsure and returns null', () => {
  test('a photo that is all paper', () => {
    expect(detectReceipt(image(() => 230), W, H)).toBeNull();
  });

  test('a receipt that already fills the photo', () => {
    expect(detectReceipt(receiptOn(() => 40, { x: 2, y: 2, w: W - 4, h: H - 4 }), W, H)).toBeNull();
  });

  test('a small bright patch', () => {
    expect(detectReceipt(receiptOn(() => 40, { x: 80, y: 100, w: 30, h: 40 }), W, H)).toBeNull();
  });

  test('low contrast', () => {
    expect(detectReceipt(image((x, y) => (inside(RECEIPT, x, y) ? 150 : 130)), W, H)).toBeNull();
  });

  test('a background brighter than the receipt', () => {
    expect(detectReceipt(image((x, y) => (inside(RECEIPT, x, y) ? 160 : 245)), W, H)).toBeNull();
  });

  test('scattered bright speckle', () => {
    const random = seeded(11);
    expect(detectReceipt(image(() => (random() < 0.4 ? 240 : 30)), W, H)).toBeNull();
  });

  test('a large region that fills too little of its box', () => {
    // A thick ring: plenty of area, but mostly empty inside.
    const ring = image((x, y) => {
      const outer = x >= 10 && x < 180 && y >= 10 && y < 240;
      const inner = x >= 25 && x < 165 && y >= 25 && y < 225;
      return outer && !inner ? 235 : 40;
    });
    expect(detectReceipt(ring, W, H)).toBeNull();
  });

  test('an empty image', () => {
    expect(detectReceipt(new Uint8ClampedArray(0), 0, 0)).toBeNull();
  });
});
