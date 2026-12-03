import { describe, expect, test } from 'vitest';
import { ctcDecode, recBatches, recClasses, recResizedWidth } from './rec';

// One-hot-ish steps: at each step the given class has probability p, the rest share the remainder.
function steps(classes: number, picks: [number, number][]) {
  const out = new Float32Array(picks.length * classes);
  picks.forEach(([c, p], t) => {
    for (let k = 0; k < classes; k++) out[t * classes + k] = k === c ? p : (1 - p) / (classes - 1);
  });
  return out;
}

describe('ctcDecode', () => {
  const classes = recClasses(['A', 'B', 'C']); // blank, A, B, C, space
  test('repeats collapse, blanks drop, the last class is a space', () => {
    const probs = steps(5, [[1, 0.9], [1, 0.9], [0, 0.9], [1, 0.8], [4, 0.9], [2, 0.7], [2, 0.7], [3, 0.6]]);
    const r = ctcDecode(probs, 0, 8, classes);
    expect(r.text).toBe('AA BC');
    expect(r.score).toBeCloseTo((0.9 + 0.8 + 0.9 + 0.7 + 0.6) / 5, 5);
  });
  test('nothing but blanks reads as empty, score 0', () => {
    expect(ctcDecode(steps(5, [[0, 0.99], [0, 0.99]]), 0, 2, classes)).toEqual({ text: '', score: 0 });
  });
  test('reads at an offset (the k-th crop of a batch)', () => {
    const probs = new Float32Array([...steps(5, [[1, 0.9]]), ...steps(5, [[3, 0.9]])]);
    expect(ctcDecode(probs, 5, 1, classes).text).toBe('C');
  });
});

describe('recBatches', () => {
  test('6 per batch, sorted by width/height, as wide as the widest needs and at least 320', () => {
    const sizes = [100, 20, 400, 50, 60, 70, 900, 30].map((w) => ({ width: w, height: 20 }));
    const batches = recBatches(sizes);
    expect(batches.map((b) => b.indices)).toEqual([[1, 7, 3, 4, 5, 0], [2, 6]]);
    expect(batches[0]!.width).toBe(320); // widest ratio 5 → 240, below the minimum
    expect(batches[1]!.width).toBe(Math.trunc(48 * 45)); // 900 / 20
  });
  test('each crop is resized to height 48, never past the batch width', () => {
    expect(recResizedWidth({ width: 100, height: 20 }, 320)).toBe(240);
    expect(recResizedWidth({ width: 1000, height: 20 }, 320)).toBe(320);
  });
});
