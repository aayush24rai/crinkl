// Geometry for PP-OCR's text detection post-processing, written to match what the
// official pipeline gets from OpenCV (findContours, minAreaRect, boxPoints, fillPoly)
// and pyclipper (round-joined polygon offset). Pure functions: no canvas, no ORT.

export type Point = { x: number; y: number };

// 8-neighbour offsets in screen-clockwise order (y points down): E, SE, S, SW, W, NW, N, NE.
const DX = [1, 1, 0, -1, -1, -1, 0, 1];
const DY = [0, 1, 1, 1, 0, -1, -1, -1];

// Every border of the 1-pixels, outer and hole alike (OpenCV's RETR_LIST), traced by
// Suzuki–Abe border following, like cv2.findContours. Foreground is 8-connected. Each
// contour is the list of its border pixels. Contours come out in the order OpenCV
// returns them: the last one found first.
export function findContours(bitmap: Uint8Array, width: number, height: number): Point[][] {
  const W = width + 2;
  const f = new Int32Array(W * (height + 2));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) if (bitmap[y * width + x]) f[(y + 1) * W + x + 1] = 1;
  }
  const contours: Point[][] = [];
  let nbd = 1;
  for (let i = 1; i <= height; i++) {
    for (let j = 1; j <= width; j++) {
      const p = i * W + j;
      const v = f[p]!;
      let fromDir: number;
      if (v === 1 && f[p - 1] === 0) fromDir = 4; // outer border: start from the west
      else if (v >= 1 && f[p + 1] === 0) fromDir = 0; // hole border: start from the east
      else continue;
      nbd++;
      contours.push(follow(f, W, i, j, fromDir, nbd));
    }
  }
  return contours.reverse();
}

function follow(f: Int32Array, W: number, i: number, j: number, fromDir: number, nbd: number): Point[] {
  const at = (y: number, x: number) => f[y * W + x]!;
  // 3.1: clockwise from the start direction, the first nonzero neighbour.
  let d1 = -1;
  for (let k = 0; k < 8; k++) {
    const d = (fromDir + k) % 8;
    if (at(i + DY[d]!, j + DX[d]!) !== 0) {
      d1 = d;
      break;
    }
  }
  if (d1 < 0) {
    f[i * W + j] = -nbd;
    return [{ x: j - 1, y: i - 1 }];
  }
  const i1 = i + DY[d1]!, j1 = j + DX[d1]!;
  let i2 = i1, j2 = j1, i3 = i, j3 = j;
  const points: Point[] = [];
  for (;;) {
    points.push({ x: j3 - 1, y: i3 - 1 });
    // 3.3: counterclockwise around (i3, j3), starting after (i2, j2).
    const back = dirOf(i2 - i3, j2 - j3);
    let i4 = 0, j4 = 0;
    let eastZero = false;
    for (let k = 1; k <= 8; k++) {
      const d = (back - k + 16) % 8;
      const y = i3 + DY[d]!, x = j3 + DX[d]!;
      if (at(y, x) !== 0) {
        i4 = y;
        j4 = x;
        break;
      }
      if (d === 0) eastZero = true;
    }
    // 3.4: mark the pixel.
    const q = i3 * W + j3;
    if (eastZero) f[q] = -nbd;
    else if (f[q] === 1) f[q] = nbd;
    // 3.5: back at the start, going the same way: done.
    if (i4 === i && j4 === j && i3 === i1 && j3 === j1) break;
    i2 = i3;
    j2 = j3;
    i3 = i4;
    j3 = j4;
  }
  return points;
}

function dirOf(dy: number, dx: number): number {
  for (let d = 0; d < 8; d++) if (DX[d] === dx && DY[d] === dy) return d;
  throw new Error('not a neighbour');
}

const f32 = Math.fround;
// float32 fused multiply-add, as OpenCV's wheels are compiled: a * b + c * d becomes
// fma(a, b, c * d), with only the second product rounded first. The product is exact
// in a double, so there is one rounding at the end.
const fma = (a: number, b: number, c: number) => f32(a * b + c);
const sign = (v: number) => (v > 0 ? 1 : v < 0 ? -1 : 0);

// cv::convexHull (Sklansky's algorithm, counterclockwise as minAreaRect asks), ported
// from OpenCV 5.1.0 modules/geometry/src/convhull.cpp for integer points, including
// its cyclic shift of the output: the start point matters to minAreaRect's rounding.
function convexHull(points: Point[]): Point[] {
  const total = points.length;
  if (total === 0) return [];
  const ptr = points.map((_, i) => i).sort((i, j) => points[i]!.x - points[j]!.x || points[i]!.y - points[j]!.y || i - j);
  const at = (k: number) => points[ptr[k]!]!;
  let minY = 0, maxY = 0;
  for (let i = 1; i < total; i++) {
    if (at(minY).y > at(i).y) minY = i;
    if (at(maxY).y < at(i).y) maxY = i;
  }
  let hull: number[] = [];
  if (at(0).x === at(total - 1).x && at(0).y === at(total - 1).y) {
    hull = [0];
  } else {
    const stack = new Array<number>(total + 2).fill(0);
    let tl = 0, tlCount = sklansky(at, 0, maxY, stack, 0, -1, 1);
    let tr = tlCount, trCount = sklansky(at, total - 1, maxY, stack, tr, -1, -1);
    [tl, tr] = [tr, tl]; // counterclockwise
    [tlCount, trCount] = [trCount, tlCount];
    for (let i = 0; i < tlCount - 1; i++) hull.push(stack[tl + i]!);
    for (let i = trCount - 1; i > 0; i--) hull.push(stack[tr + i]!);
    const stop = trCount > 2 ? stack[tr + 1]! : tlCount > 2 ? stack[tl + tlCount - 2]! : -1;
    const bl = 0;
    let blCount = sklansky(at, 0, minY, stack, bl, 1, -1);
    const br = blCount;
    let brCount = sklansky(at, total - 1, minY, stack, br, 1, 1);
    if (stop >= 0) {
      const check = blCount > 2 ? stack[bl + 1]! : blCount + brCount > 2 ? stack[br + 2 - blCount]! : -1;
      if (check === stop || (check >= 0 && at(check).x === at(stop).x && at(check).y === at(stop).y)) {
        blCount = Math.min(blCount, 2);
        brCount = Math.min(brCount, 2);
      }
    }
    for (let i = 0; i < blCount - 1; i++) hull.push(stack[bl + i]!);
    for (let i = brCount - 1; i > 0; i--) hull.push(stack[br + i]!);
    hull = hull.map((k) => ptr[k]!);
    hull = cyclicShift(hull);
  }
  return hull.map((i) => points[i]!);
}

function sklansky(at: (k: number) => Point, start: number, end: number, stack: number[], base: number, nsign: number, sign2: number): number {
  const incr = end > start ? 1 : -1;
  let pprev = start, pcur = pprev + incr, pnext = pcur + incr;
  let size = 3;
  if (start === end || (at(start).x === at(end).x && at(start).y === at(end).y)) {
    stack[base] = start;
    return 1;
  }
  stack[base] = pprev;
  stack[base + 1] = pcur;
  stack[base + 2] = pnext;
  const afterEnd = end + incr;
  while (pnext !== afterEnd) {
    const cury = at(pcur).y;
    const by = at(pnext).y - cury;
    if (sign(by) !== nsign) {
      const ax = at(pcur).x - at(pprev).x, ay = cury - at(pprev).y;
      const bx = at(pnext).x - at(pcur).x;
      const convexity = ay * bx - ax * by;
      if (sign(convexity) === sign2 && (ax !== 0 || ay !== 0)) {
        pprev = pcur;
        pcur = pnext;
        pnext += incr;
        stack[base + size] = pnext;
        size++;
      } else if (pprev === start) {
        pcur = pnext;
        stack[base + 1] = pcur;
        pnext += incr;
        stack[base + 2] = pnext;
      } else {
        stack[base + size - 2] = pnext;
        pcur = pprev;
        pprev = stack[base + size - 4]!;
        size--;
      }
    } else {
      pnext += incr;
      stack[base + size - 1] = pnext;
    }
  }
  return size - 1;
}

// Rotate the hull's index list so it ascends or descends, when a rotation can.
function cyclicShift(hull: number[]): number[] {
  const n = hull.length;
  if (n < 3) return hull;
  let minIdx = 0, maxIdx = 0, lt = 0;
  for (let i = 1; i < n; i++) {
    const idx = hull[i]!;
    lt += hull[i - 1]! < idx ? 1 : 0;
    if (lt > 1 && lt <= i - 2) break;
    if (idx < hull[minIdx]!) minIdx = i;
    if (idx > hull[maxIdx]!) maxIdx = i;
  }
  const mmdist = Math.abs(maxIdx - minIdx);
  if (!((mmdist === 1 || mmdist === n - 1) && (lt <= 1 || lt >= n - 2))) return hull;
  const ascending = (maxIdx + 1) % n === minIdx;
  const i0 = ascending ? minIdx : maxIdx;
  if (i0 === 0) return hull;
  const out: number[] = [];
  let j = i0;
  for (let i = 0; i < n; i++) {
    const cur = hull[j]!;
    out.push(cur);
    const nj = j + 1 < n ? j + 1 : 0;
    if (i < n - 1 && ascending !== cur < hull[nj]!) return hull;
    j = nj;
  }
  return out;
}

export type Rect = { center: Point; width: number; height: number; angle: number };

// cv::minAreaRect (rotating calipers), ported from OpenCV 5.1.0
// modules/geometry/src/rotcalipers.cpp with its float32 arithmetic, so corners that
// land on whole pixels round the way OpenCV's do.
export function minAreaRect(points: Point[]): Rect {
  const hull = convexHull(points).map((p) => ({ x: f32(p.x), y: f32(p.y) }));
  const n = hull.length;
  let angle = -Math.PI / 2;
  const box: Rect = { center: { x: 0, y: 0 }, width: 0, height: 0, angle: 0 };
  if (n > 2) {
    const out = calipers(hull);
    box.center = { x: f32(out[0]! + f32(f32(out[2]! + out[4]!) * 0.5)), y: f32(out[1]! + f32(f32(out[3]! + out[5]!) * 0.5)) };
    box.width = f32(Math.sqrt(out[4]! * out[4]! + out[5]! * out[5]!));
    box.height = f32(Math.sqrt(out[2]! * out[2]! + out[3]! * out[3]!));
    if (out[2] === 0 && out[3]! > 0) [box.width, box.height] = [box.height, box.width];
    else angle = -Math.atan2(out[2]!, out[3]!);
  } else if (n === 2) {
    const [p, q] = hull as [Point, Point];
    box.center = { x: f32(f32(p.x + q.x) * 0.5), y: f32(f32(p.y + q.y) * 0.5) };
    const dx = p.x - q.x, dy = p.y - q.y;
    box.width = 0;
    box.height = f32(Math.sqrt(dx * dx + dy * dy));
    if (dx === 0) [box.width, box.height] = [box.height, box.width];
    else if (dy < 0) {
      angle = Math.atan2(dy, dx);
      [box.width, box.height] = [box.height, box.width];
    } else if (dy > 0) angle = -Math.atan2(dx, dy);
  } else if (n === 1) box.center = hull[0]!;
  box.angle = f32((angle * 180) / Math.PI);
  return box;
}

function calipers(points: Point[]): number[] {
  const n = points.length;
  const vx: number[] = [], vy: number[] = [], inv: number[] = [];
  let left = 0, bottom = 0, right = 0, top = 0;
  let pt0 = points[0]!;
  let leftX = pt0.x, rightX = pt0.x, topY = pt0.y, bottomY = pt0.y;
  for (let i = 0; i < n; i++) {
    if (pt0.x < leftX) {
      leftX = pt0.x;
      left = i;
    }
    if (pt0.x > rightX) {
      rightX = pt0.x;
      right = i;
    }
    if (pt0.y > topY) {
      topY = pt0.y;
      top = i;
    }
    if (pt0.y < bottomY) {
      bottomY = pt0.y;
      bottom = i;
    }
    const pt = points[i + 1 < n ? i + 1 : 0]!;
    const dx = f32(pt.x - pt0.x), dy = f32(pt.y - pt0.y);
    vx[i] = dx;
    vy[i] = dy;
    inv[i] = f32(1 / Math.sqrt(dx * dx + dy * dy));
    pt0 = pt;
  }
  // OpenCV seeds the first base with the hull's orientation, but every step replaces
  // it before it is read, so that seed is left out.
  let baseA: number, baseB: number;
  const seq = [bottom, right, top, left];
  let minArea = f32(3.4028234663852886e38);
  const buf = [0, 0, 0, 0, 0, 0];
  // A vector rotated as the calipers' four sides see it.
  const rot = (k: number, x: number, y: number): [number, number] =>
    k === 0 ? [x, y] : k === 1 ? [y, -x] : k === 2 ? [-x, -y] : [-y, x];
  for (let k = 0; k < n; k++) {
    let main = 0;
    const rv = [0, 1, 2, 3].map((c) => rot(c, vx[seq[c]!]!, vy[seq[c]!]!));
    for (let i = 1; i < 4; i++) {
      // firstVecIsRight(rv[i], rv[main]): rv[i] turned 90° clockwise, dot rv[main] < 0.
      const [tx, ty] = [rv[i]![1], -rv[i]![0]];
      if (fma(tx, rv[main]![0], f32(ty * rv[main]![1])) < 0) main = i;
    }
    const pindex = seq[main]!;
    const leadX = f32(vx[pindex]! * inv[pindex]!), leadY = f32(vy[pindex]! * inv[pindex]!);
    [baseA, baseB] = main === 0 ? [leadX, leadY] : main === 1 ? [leadY, -leadX] : main === 2 ? [-leadX, -leadY] : [-leadY, leadX];
    seq[main] = seq[main]! + 1 === n ? 0 : seq[main]! + 1;
    let dx = f32(points[seq[1]!]!.x - points[seq[3]!]!.x);
    let dy = f32(points[seq[1]!]!.y - points[seq[3]!]!.y);
    const width = fma(dx, baseA, f32(dy * baseB));
    dx = f32(points[seq[2]!]!.x - points[seq[0]!]!.x);
    dy = f32(points[seq[2]!]!.y - points[seq[0]!]!.y);
    const height = fma(-dx, baseB, f32(dy * baseA));
    const area = f32(width * height);
    if (area <= minArea) {
      minArea = area;
      buf[0] = seq[3]!;
      buf[1] = baseA;
      buf[2] = width;
      buf[3] = baseB;
      buf[4] = height;
      buf[5] = seq[0]!;
    }
  }
  const A1 = buf[1]!, B1 = buf[3]!, A2 = -buf[3]!, B2 = buf[1]!;
  const pl = points[buf[0]!]!, pb = points[buf[5]!]!;
  const C1 = fma(A1, pl.x, f32(pl.y * B1));
  const C2 = fma(A2, pb.x, f32(pb.y * B2));
  const idet = f32(1 / fma(A1, B2, -f32(A2 * B1)));
  const px = f32(fma(C1, B2, -f32(C2 * B1)) * idet);
  const py = f32(fma(A1, C2, -f32(A2 * C1)) * idet);
  return [px, py, f32(A1 * buf[2]!), f32(B1 * buf[2]!), f32(A2 * buf[4]!), f32(B2 * buf[4]!)];
}

// cv::boxPoints (RotatedRect::points) in float32.
function boxPoints(r: Rect): [Point, Point, Point, Point] {
  const rad = (r.angle * Math.PI) / 180;
  const b = f32(f32(Math.cos(rad)) * 0.5), a = f32(f32(Math.sin(rad)) * 0.5);
  const ah = f32(a * r.height), aw = f32(a * r.width), bh = f32(b * r.height), bw = f32(b * r.width);
  const c = r.center;
  return [
    { x: f32(f32(c.x - ah) - bw), y: f32(f32(c.y + bh) - aw) },
    { x: f32(f32(c.x + ah) - bw), y: f32(f32(c.y - bh) - aw) },
    { x: f32(f32(c.x + ah) + bw), y: f32(f32(c.y - bh) + aw) },
    { x: f32(f32(c.x - ah) + bw), y: f32(f32(c.y + bh) + aw) },
  ];
}

// get_mini_boxes: the minimum rectangle's corners ordered as the official code orders
// them (top-left, top-right, bottom-right, bottom-left), and its short side.
export function miniBox(points: Point[]): { box: [Point, Point, Point, Point]; side: number } {
  const rect = minAreaRect(points);
  // Python's sorted() is stable: equal x keeps boxPoints order.
  const p = boxPoints(rect)
    .map((q, i) => ({ q, i }))
    .sort((m, k) => m.q.x - k.q.x || m.i - k.i)
    .map((m) => m.q);
  const [i1, i4] = p[1]!.y > p[0]!.y ? [0, 1] : [1, 0];
  const [i2, i3] = p[3]!.y > p[2]!.y ? [2, 3] : [3, 2];
  return { box: [p[i1]!, p[i2]!, p[i3]!, p[i4]!], side: Math.min(rect.width, rect.height) };
}

export function polygonArea(poly: Point[]): number {
  let s = 0;
  for (let k = 0; k < poly.length; k++) {
    const a = poly[k]!, b = poly[(k + 1) % poly.length]!;
    s += a.x * b.y - b.x * a.y;
  }
  return Math.abs(s) / 2;
}

export function polygonPerimeter(poly: Point[]): number {
  let s = 0;
  for (let k = 0; k < poly.length; k++) {
    const a = poly[k]!, b = poly[(k + 1) % poly.length]!;
    s += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return s;
}

// pyclipper's round-joined offset of a convex polygon by `delta` (JT_ROUND,
// ET_CLOSEDPOLYGON, default arc tolerance 0.25): the input points are truncated to
// integers as pyclipper does, each corner becomes an arc, and the output is rounded
// to integers. Only the outline's points matter here: the caller takes their minimum
// rectangle.
export function offsetRound(poly: Point[], delta: number): Point[] {
  const pts = poly.map((p) => ({ x: Math.trunc(p.x), y: Math.trunc(p.y) }));
  // Clockwise or counterclockwise, the outward normal must point out.
  let signed = 0;
  for (let k = 0; k < pts.length; k++) {
    const a = pts[k]!, b = pts[(k + 1) % pts.length]!;
    signed += a.x * b.y - b.x * a.y;
  }
  const sign = signed > 0 ? 1 : -1;
  const normal = (a: Point, b: Point) => {
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: (sign * (b.y - a.y)) / len, y: (sign * -(b.x - a.x)) / len };
  };
  // Clipper's arc step: a full turn has `steps` segments.
  const tol = Math.min(0.25, Math.abs(delta) * 0.25);
  const steps = Math.min(Math.PI / Math.acos(1 - tol / Math.abs(delta)), Math.abs(delta) * Math.PI);
  const stepsPerRad = steps / (2 * Math.PI);
  const out: Point[] = [];
  for (let k = 0; k < pts.length; k++) {
    const prev = pts[(k - 1 + pts.length) % pts.length]!, cur = pts[k]!, next = pts[(k + 1) % pts.length]!;
    const n0 = normal(prev, cur), n1 = normal(cur, next);
    const a0 = Math.atan2(n0.y, n0.x);
    // Sweep the short way from n0 to n1: the exterior angle of a convex corner.
    let sweep = Math.atan2(n1.y, n1.x) - a0;
    while (sweep > Math.PI) sweep -= 2 * Math.PI;
    while (sweep < -Math.PI) sweep += 2 * Math.PI;
    const n = Math.max(1, Math.round(stepsPerRad * Math.abs(sweep)));
    for (let s = 0; s <= n; s++) {
      const a = a0 + (sweep * s) / n;
      out.push({ x: Math.round(cur.x + delta * Math.cos(a)), y: Math.round(cur.y + delta * Math.sin(a)) });
    }
  }
  return out;
}

// numpy's round: halves go to the even neighbour.
export function roundHalfEven(v: number): number {
  const r = Math.round(v);
  return Math.abs(v % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r;
}

// order_points_clockwise from predict_det.py: top-left has the smallest x + y,
// bottom-right the largest; of the other two, top-right has the smallest y − x.
export function orderClockwise(box: Point[]): [Point, Point, Point, Point] {
  const s = box.map((p) => p.x + p.y);
  const iMin = s.indexOf(Math.min(...s));
  const iMax = s.indexOf(Math.max(...s));
  const rest = box.filter((_, k) => k !== iMin && k !== iMax);
  const diff = rest.map((p) => p.y - p.x);
  const r1 = diff.indexOf(Math.min(...diff));
  const r3 = diff.indexOf(Math.max(...diff));
  return [box[iMin]!, rest[r1] ?? box[iMin]!, box[iMax]!, rest[r3] ?? box[iMax]!];
}

// cv2.fillPoly on the box's integer points, then cv2.mean over the bounding box
// with that mask (box_score_fast): the mean of `map` over the filled pixels.
export function polygonMean(map: Float32Array, width: number, height: number, poly: Point[]): number {
  const xs = poly.map((p) => p.x), ys = poly.map((p) => p.y);
  const xmin = clampInt(Math.floor(Math.min(...xs)), 0, width - 1);
  const xmax = clampInt(Math.ceil(Math.max(...xs)), 0, width - 1);
  const ymin = clampInt(Math.floor(Math.min(...ys)), 0, height - 1);
  const ymax = clampInt(Math.ceil(Math.max(...ys)), 0, height - 1);
  const mw = xmax - xmin + 1, mh = ymax - ymin + 1;
  const mask = fillPoly(poly.map((p) => ({ x: Math.trunc(p.x - xmin), y: Math.trunc(p.y - ymin) })), mw, mh);
  let sum = 0, n = 0;
  for (let y = 0; y < mh; y++) {
    for (let x = 0; x < mw; x++) {
      if (mask[y * mw + x]) {
        sum += map[(y + ymin) * width + x + xmin]!;
        n++;
      }
    }
  }
  return n ? sum / n : 0;
}

const clampInt = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

// OpenCV's fillPoly for one polygon of integer points (drawing.cpp): every edge drawn
// as an 8-connected line, then each row from y0 up to (not including) y1 of every
// non-horizontal edge filled between the edges, from ceil(left) to floor(right).
function fillPoly(poly: Point[], width: number, height: number): Uint8Array {
  const mask = new Uint8Array(width * height);
  const set = (x: number, y: number) => {
    if (x >= 0 && x < width && y >= 0 && y < height) mask[y * width + x] = 1;
  };
  for (let k = 0; k < poly.length; k++) line(poly[k]!, poly[(k + 1) % poly.length]!, set);
  const ys = poly.map((p) => p.y);
  for (let y = Math.max(0, Math.min(...ys)); y < Math.min(height, Math.max(...ys)); y++) {
    const xs: number[] = [];
    for (let k = 0; k < poly.length; k++) {
      const a = poly[k]!, b = poly[(k + 1) % poly.length]!;
      if (a.y === b.y) continue;
      const [lo, hi] = a.y < b.y ? [a, b] : [b, a];
      if (y >= lo.y && y < hi.y) xs.push(lo.x + ((y - lo.y) * (hi.x - lo.x)) / (hi.y - lo.y));
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      for (let x = Math.ceil(xs[k]!); x <= Math.floor(xs[k + 1]!); x++) set(x, y);
    }
  }
  return mask;
}

// An 8-connected line between integer points, both ends included (Bresenham).
function line(a: Point, b: Point, set: (x: number, y: number) => void) {
  let x = a.x, y = a.y;
  const dx = Math.abs(b.x - a.x), dy = -Math.abs(b.y - a.y);
  const sx = a.x < b.x ? 1 : -1, sy = a.y < b.y ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    set(x, y);
    if (x === b.x && y === b.y) return;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
}
