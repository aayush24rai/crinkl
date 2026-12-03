// Box order and rows. sortedBoxes is the official sorted_boxes
// (tools/infer/predict_system.py). Rows are this app's addition: the parser reads a
// label and its amount ("TOTAL", "13.00") from one line, but PP-OCR detects them as
// separate boxes. Pure.
import type { OcrLine } from '../parse';
import type { Point } from './geometry';

export type ReadBox = { points: [Point, Point, Point, Point]; text: string; score: number };

// Top to bottom by the top-left corner, then boxes whose tops are within 10 px are
// put left to right.
export function sortedBoxes<T extends { points: Point[] }>(boxes: T[]): T[] {
  const out = [...boxes].sort((a, b) => a.points[0]!.y - b.points[0]!.y || a.points[0]!.x - b.points[0]!.x);
  for (let i = 0; i < out.length - 1; i++) {
    for (let j = i; j >= 0; j--) {
      const a = out[j]!, b = out[j + 1]!;
      if (Math.abs(b.points[0]!.y - a.points[0]!.y) < 10 && b.points[0]!.x < a.points[0]!.x) {
        out[j] = b;
        out[j + 1] = a;
      } else break;
    }
  }
  return out;
}

// Boxes into lines. The page's tilt is the median angle of the boxes' top edges;
// centres are turned upright by it. A box joins a row when its vertical span overlaps
// the row's by at least half the smaller height; rows read left to right. Every word
// of a box gets the box's score as its confidence, 0–100. Each line keeps its
// tallest box's height.
export function toLines(boxes: ReadBox[]): OcrLine[] {
  const items = boxes.filter((b) => b.text.trim());
  if (!items.length) return [];
  const angles = items.map(({ points: p }) => Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x)).sort((a, b) => a - b);
  const tilt = angles[(angles.length - 1) >> 1]!;
  const cos = Math.cos(-tilt), sin = Math.sin(-tilt);
  const placed = items.map((b) => {
    const cx = b.points.reduce((s, p) => s + p.x, 0) / 4;
    const cy = b.points.reduce((s, p) => s + p.y, 0) / 4;
    const h = (Math.hypot(b.points[3].x - b.points[0].x, b.points[3].y - b.points[0].y) +
      Math.hypot(b.points[2].x - b.points[1].x, b.points[2].y - b.points[1].y)) / 2;
    return { box: b, x: cx * cos - cy * sin, y: cx * sin + cy * cos, h };
  });
  placed.sort((a, b) => a.y - b.y);
  type Row = { members: typeof placed; y: number; h: number };
  const rows: Row[] = [];
  for (const p of placed) {
    const row = rows.find((r) => {
      const overlap = Math.min(r.y + r.h / 2, p.y + p.h / 2) - Math.max(r.y - r.h / 2, p.y - p.h / 2);
      return overlap >= 0.5 * Math.min(r.h, p.h);
    });
    if (row) {
      row.members.push(p);
      row.y = row.members.reduce((s, m) => s + m.y, 0) / row.members.length;
      row.h = row.members.reduce((s, m) => s + m.h, 0) / row.members.length;
    } else rows.push({ members: [p], y: p.y, h: p.h });
  }
  rows.sort((a, b) => a.y - b.y);
  return rows.map((r) => ({
    height: Math.max(...r.members.map((m) => m.h)),
    words: r.members
      .sort((a, b) => a.x - b.x)
      .flatMap(({ box }) =>
        box.text
          .trim()
          .split(/\s+/)
          .map((text) => ({ text, confidence: Math.round(box.score * 100) })),
      ),
  }));
}
