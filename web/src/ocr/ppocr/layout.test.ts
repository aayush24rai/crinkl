import { describe, expect, test } from 'vitest';
import type { Point } from './geometry';
import { sortedBoxes, toLines, type ReadBox } from './layout';

const box = (x: number, y: number, w: number, h: number, text: string, score = 0.97): ReadBox => ({
  points: [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }] as [Point, Point, Point, Point],
  text,
  score,
});
const text = (lines: ReturnType<typeof toLines>) => lines.map((l) => l.words.map((w) => w.text).join(' '));

describe('sortedBoxes', () => {
  test('top to bottom, then left to right when the tops are within 10 px', () => {
    const order = sortedBoxes([box(200, 52, 50, 20, 'c'), box(10, 50, 50, 20, 'a'), box(10, 100, 50, 20, 'd'), box(100, 58, 50, 20, 'b')]);
    expect(order.map((b) => b.text)).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('toLines', () => {
  test('a label and its amount on one row become one line', () => {
    expect(text(toLines([box(300, 102, 80, 30, '13.00'), box(20, 100, 90, 30, 'TOTAL')]))).toEqual(['TOTAL 13.00']);
  });
  test('rows overlapping by less than half the smaller height stay separate', () => {
    const lines = toLines([box(20, 100, 200, 30, 'CARD BIRTHDAY'), box(20, 118, 200, 30, 'BUBBLE MAILER'), box(300, 101, 60, 30, '1.25')]);
    expect(text(lines)).toEqual(['CARD BIRTHDAY 1.25', 'BUBBLE MAILER']);
  });
  test('a tilted receipt still pairs a label with its amount', () => {
    const t = (3 * Math.PI) / 180;
    const tilted = (x: number, y: number, w: number, h: number, s: string): ReadBox => {
      const r = (px: number, py: number) => ({ x: px * Math.cos(t) - py * Math.sin(t), y: px * Math.sin(t) + py * Math.cos(t) });
      return { points: [r(x, y), r(x + w, y), r(x + w, y + h), r(x, y + h)], text: s, score: 0.97 };
    };
    expect(text(toLines([tilted(20, 100, 90, 30, 'TOTAL'), tilted(900, 100, 80, 30, '13.00'), tilted(20, 140, 90, 30, 'CASH')]))).toEqual(['TOTAL 13.00', 'CASH']);
  });
  test("every word gets its box's score × 100", () => {
    const [line] = toLines([box(20, 100, 200, 30, 'SAMPLE STORE', 0.934)]);
    expect(line!.words).toEqual([{ text: 'SAMPLE', confidence: 93 }, { text: 'STORE', confidence: 93 }]);
  });
  test("each line keeps its tallest box's height", () => {
    const lines = toLines([box(20, 100, 300, 48, 'SAMPLE STORE'), box(400, 110, 60, 30, '#1'), box(20, 200, 200, 24, 'TOTAL')]);
    expect(lines.map((l) => l.height)).toEqual([48, 24]);
  });
  test('empty boxes are skipped; no boxes give no lines', () => {
    expect(toLines([box(0, 0, 10, 10, ' ')])).toEqual([]);
    expect(toLines([])).toEqual([]);
  });
});
