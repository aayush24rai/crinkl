import { describe, expect, test } from 'vitest';
import { DB, dbPostProcess } from './det';
import rectGolden from './fixtures/min-area-rect-golden.json';
import { findContours, minAreaRect, orderClockwise, roundHalfEven } from './geometry';

// A probability map with rotated rectangles of the given probability; 0 elsewhere.
function map(width: number, height: number, shapes: { cx: number; cy: number; w: number; h: number; angle?: number; p: number }[]) {
  const prob = new Float32Array(width * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      for (const s of shapes) {
        const a = ((s.angle ?? 0) * Math.PI) / 180;
        const u = (x - s.cx) * Math.cos(a) + (y - s.cy) * Math.sin(a);
        const v = -(x - s.cx) * Math.sin(a) + (y - s.cy) * Math.cos(a);
        if (Math.abs(u) <= s.w / 2 && Math.abs(v) <= s.h / 2) prob[y * width + x] = s.p;
      }
  return prob;
}

describe('dbPostProcess', () => {
  test('an upright rectangle gives one box, grown on each side by area × 1.5 / perimeter', () => {
    // Pixels x 20..69, y 26..37: the minimum rectangle of their centres is 49 × 11.
    const prob = new Float32Array(96 * 64);
    for (let y = 26; y <= 37; y++) for (let x = 20; x <= 69; x++) prob[y * 96 + x] = 0.9;
    const boxes = dbPostProcess(prob, 96, 64, 96, 64);
    expect(boxes).toHaveLength(1);
    const d = (49 * 11 * DB.unclipRatio) / (2 * (49 + 11));
    const want = [
      { x: 20 - d, y: 26 - d },
      { x: 69 + d, y: 26 - d },
      { x: 69 + d, y: 37 + d },
      { x: 20 - d, y: 37 + d },
    ];
    boxes[0]!.points.forEach((p, k) => {
      expect(Math.abs(p.x - want[k]!.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(p.y - want[k]!.y)).toBeLessThanOrEqual(1);
    });
  });

  // Expected corners from the official DBPostProcess (PaddleOCR 3.7.0, OpenCV 5.1.0,
  // pyclipper) on this map. Its whole-pixel corners put the long side 1.3 px off the
  // rectangle grown by d, so the box is checked against the official output, not d.
  test('a rectangle turned 7° gives the official box, turned 7°', () => {
    const boxes = dbPostProcess(map(128, 96, [{ cx: 64, cy: 48, w: 80, h: 12, angle: 7, p: 0.9 }]), 128, 96, 128, 96);
    expect(boxes.map((b) => b.points.map((p) => [p.x, p.y]))).toEqual([[[17, 28], [113, 40], [110, 67], [14, 55]]]);
    const [p0, p1] = boxes[0]!.points;
    expect(Math.abs((Math.atan2(p1.y - p0.y, p1.x - p0.x) * 180) / Math.PI - 7)).toBeLessThanOrEqual(0.5);
  });

  test('blobs 2 px apart give two boxes; touching blobs give one', () => {
    const apart = map(96, 64, [
      { cx: 48, cy: 22, w: 70, h: 10, p: 0.9 },
      { cx: 48, cy: 35, w: 70, h: 10, p: 0.9 },
    ]);
    expect(dbPostProcess(apart, 96, 64, 96, 64)).toHaveLength(2);
    const touching = map(96, 64, [
      { cx: 48, cy: 24, w: 70, h: 10, p: 0.9 },
      { cx: 48, cy: 33, w: 70, h: 10, p: 0.9 },
    ]);
    expect(dbPostProcess(touching, 96, 64, 96, 64)).toHaveLength(1);
  });

  test('a box scoring below 0.6 is dropped, above it kept', () => {
    expect(dbPostProcess(map(96, 48, [{ cx: 48, cy: 24, w: 60, h: 12, p: 0.5 }]), 96, 48, 96, 48)).toHaveLength(0);
    expect(dbPostProcess(map(96, 48, [{ cx: 48, cy: 24, w: 60, h: 12, p: 0.65 }]), 96, 48, 96, 48)).toHaveLength(1);
  });

  test('the score is the mean inside the rectangle, not its upright bounding box', () => {
    // A thin line at 20°: most of its bounding box is background.
    const boxes = dbPostProcess(map(128, 96, [{ cx: 64, cy: 48, w: 100, h: 4, angle: 20, p: 0.7 }]), 128, 96, 128, 96);
    expect(boxes).toHaveLength(1);
    expect(boxes[0]!.score).toBeGreaterThan(0.6);
  });

  test('a component under 3 px is dropped', () => {
    const prob = new Float32Array(32 * 32);
    for (const [x, y] of [[10, 10], [11, 10], [10, 11], [11, 11]] as const) prob[y * 32 + x] = 0.9;
    expect(dbPostProcess(prob, 32, 32, 32, 32)).toHaveLength(0);
  });

  test('only the first 1000 contours are looked at', () => {
    const W = 240;
    const prob = new Float32Array(W * W);
    for (let by = 0; by < 34; by++)
      for (let bx = 0; bx < 34; bx++)
        for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) prob[(1 + by * 7 + y) * W + 1 + bx * 7 + x] = 0.9;
    expect(dbPostProcess(prob, W, W, W, W)).toHaveLength(1000);
  });

  test('boxes are scaled to the source and stay inside it', () => {
    const boxes = dbPostProcess(map(96, 64, [{ cx: 4, cy: 4, w: 30, h: 12, angle: 10, p: 0.9 }]), 96, 64, 300, 170);
    expect(boxes).toHaveLength(1);
    for (const p of boxes[0]!.points) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(299);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(169);
    }
  });

  test('a ring has an outer and an inner border (RETR_LIST); the inner is dropped by its score', () => {
    const W = 96;
    const bitmap = new Uint8Array(W * W);
    for (let y = 20; y < 76; y++) for (let x = 20; x < 76; x++) if (x < 30 || x >= 66 || y < 30 || y >= 66) bitmap[y * W + x] = 1;
    expect(findContours(bitmap, W, W)).toHaveLength(2);
    const prob = Float32Array.from(bitmap, (v) => v * 0.9);
    const boxes = dbPostProcess(prob, W, W, W, W);
    // The outer box covers the hole too and scores under 0.6 here; the hole's box is
    // all background. Neither is kept.
    expect(boxes).toHaveLength(0);
  });
});

describe('geometry', () => {
  function lcg(seed: number) {
    let s = seed >>> 0;
    return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  }

  // Expected rectangles from cv2.minAreaRect on the same 200 seeded point sets.
  test('minAreaRect gives what cv2.minAreaRect gives', () => {
    const rand = lcg(42);
    rectGolden.rects.forEach((want) => {
      const n = 3 + Math.floor(rand() * 30);
      const pts = Array.from({ length: n }, () => ({ x: Math.round(rand() * 200), y: Math.round(rand() * 120) }));
      const r = minAreaRect(pts);
      [r.center.x, r.center.y, r.width, r.height, r.angle].forEach((v, k) => expect(v).toBeCloseTo(want[k]!, 3));
    });
  });

  test('roundHalfEven rounds halves like numpy', () => {
    expect([0.5, 1.5, 2.5, -0.5, 2.4, 2.6].map(roundHalfEven)).toEqual([0, 2, 2, -0, 2, 3]);
  });

  test('orderClockwise starts top-left and goes clockwise', () => {
    const p = orderClockwise([{ x: 10, y: 10 }, { x: 0, y: 10 }, { x: 0, y: 0 }, { x: 10, y: 0 }]);
    expect(p).toEqual([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }]);
  });
});
