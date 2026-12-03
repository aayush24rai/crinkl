// Parity with the official PaddleOCR detection post-processing: on the synthetic maps
// in fixtures/dbMaps.ts, the app finds the same boxes, in the same order, within 1 px
// per corner, as the official Python code did (fixtures/db-golden.json).
import { describe, expect, test } from 'vitest';
import { dbPostProcess } from './det';
import { dbMaps } from './fixtures/dbMaps';
import golden from './fixtures/db-golden.json';

describe('DBPostProcess parity with PaddleOCR v3.7.0', () => {
  const maps = dbMaps();
  test('the fixture covers every map', () => {
    expect(golden.maps.map((m) => m.name)).toEqual(maps.map((m) => m.name));
  });
  for (const [i, m] of maps.entries()) {
    test(m.name, () => {
      const expected = golden.maps[i]!.boxes;
      const boxes = dbPostProcess(m.prob, m.width, m.height, m.destWidth, m.destHeight);
      expect(boxes).toHaveLength(expected.length);
      boxes.forEach((box, b) => {
        box.points.forEach((p, k) => {
          const [x, y] = expected[b]![k]!;
          expect(Math.abs(p.x - x!), `box ${b} corner ${k} x`).toBeLessThanOrEqual(1);
          expect(Math.abs(p.y - y!), `box ${b} corner ${k} y`).toBeLessThanOrEqual(1);
        });
      });
    });
  }
});
