// PP-OCR text detection post-processing: the official DBPostProcess
// (ppocr/postprocess/db_postprocess.py, PaddleOCR v3.7.0) and filter_tag_det_res
// (tools/infer/predict_det.py), with the PP-OCRv5 mobile settings from the model's
// inference.yml. Pure: probability map in, boxes in source pixels out.
import {
  findContours,
  miniBox,
  offsetRound,
  orderClockwise,
  polygonArea,
  polygonMean,
  polygonPerimeter,
  roundHalfEven,
  type Point,
} from './geometry';

export const DB = { thresh: 0.3, boxThresh: 0.6, maxCandidates: 1000, unclipRatio: 1.5, minSize: 3 } as const;

export type TextBox = { points: [Point, Point, Point, Point]; score: number };

// `prob` is the detector's map at its input size (width × height); boxes are scaled
// to the source image (destWidth × destHeight).
export function dbPostProcess(
  prob: Float32Array,
  width: number,
  height: number,
  destWidth: number,
  destHeight: number,
): TextBox[] {
  const bitmap = new Uint8Array(width * height);
  for (let k = 0; k < bitmap.length; k++) bitmap[k] = prob[k]! > DB.thresh ? 1 : 0;
  const contours = findContours(bitmap, width, height).slice(0, DB.maxCandidates);
  const boxes: TextBox[] = [];
  for (const contour of contours) {
    const first = miniBox(contour);
    if (first.side < DB.minSize) continue;
    const score = polygonMean(prob, width, height, first.box);
    if (DB.boxThresh > score) continue;
    const distance = (polygonArea(first.box) * DB.unclipRatio) / polygonPerimeter(first.box);
    const expanded = miniBox(offsetRound(first.box, distance));
    if (expanded.side < DB.minSize + 2) continue;
    const scaled = expanded.box.map((p) => ({
      x: Math.min(destWidth, Math.max(0, roundHalfEven((p.x / width) * destWidth))),
      y: Math.min(destHeight, Math.max(0, roundHalfEven((p.y / height) * destHeight))),
    }));
    boxes.push({ points: scaled as TextBox['points'], score });
  }
  return filterBoxes(boxes, destWidth, destHeight);
}

// filter_tag_det_res: corners clockwise from top-left, clipped inside the image, and
// boxes 3 px or less across dropped.
function filterBoxes(boxes: TextBox[], width: number, height: number): TextBox[] {
  const out: TextBox[] = [];
  for (const { points, score } of boxes) {
    const p = orderClockwise(points).map((q) => ({
      x: Math.trunc(Math.min(Math.max(q.x, 0), width - 1)),
      y: Math.trunc(Math.min(Math.max(q.y, 0), height - 1)),
    })) as TextBox['points'];
    const w = Math.trunc(Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y));
    const h = Math.trunc(Math.hypot(p[0].x - p[3].x, p[0].y - p[3].y));
    if (w <= 3 || h <= 3) continue;
    out.push({ points: p, score });
  }
  return out;
}
