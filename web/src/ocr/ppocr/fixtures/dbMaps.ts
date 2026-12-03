// Synthetic detector probability maps for the parity test: rotated rectangles of text
// probability on low background noise, from a seeded generator, so the test and the
// one-off reference run (the official Python DBPostProcess) see identical inputs.
// db-golden.json holds the reference boxes. No real data.

export type DbMap = { name: string; width: number; height: number; destWidth: number; destHeight: number; prob: Float32Array };

type Shape = { cx: number; cy: number; w: number; h: number; angle: number; p: number; hole?: number };

function lcg(seed: number) {
  let s = seed >>> 0;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32;
}

function render(name: string, width: number, height: number, shapes: Shape[], seed: number, dest = [3.1, 2.7]): DbMap {
  const rand = lcg(seed);
  const prob = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let v = rand() * 0.2;
      for (const s of shapes) {
        const c = Math.cos((s.angle * Math.PI) / 180), sn = Math.sin((s.angle * Math.PI) / 180);
        const u = (x - s.cx) * c + (y - s.cy) * sn;
        const t = -(x - s.cx) * sn + (y - s.cy) * c;
        const inside = Math.abs(u) <= s.w / 2 && Math.abs(t) <= s.h / 2;
        const inHole = s.hole !== undefined && Math.abs(u) <= s.hole && Math.abs(t) <= s.hole;
        if (inside && !inHole) v = Math.max(v, s.p * (0.9 + 0.1 * rand()));
      }
      prob[y * width + x] = v;
    }
  }
  return { name, width, height, destWidth: Math.round(width * dest[0]!), destHeight: Math.round(height * dest[1]!), prob };
}

function randomScene(seed: number): DbMap {
  const rand = lcg(seed * 7919);
  const shapes: Shape[] = Array.from({ length: 12 }, () => ({
    cx: 10 + rand() * 140,
    cy: 8 + rand() * 104,
    w: 8 + rand() * 50,
    h: 3 + rand() * 12,
    angle: (rand() - 0.5) * 40,
    p: 0.4 + rand() * 0.6,
  }));
  return render(`random scene ${seed}`, 160, 120, shapes, seed);
}

function manyBlobs(): DbMap {
  const shapes: Shape[] = [];
  for (let y = 0; y < 34; y++) for (let x = 0; x < 34; x++) shapes.push({ cx: 3 + x * 7, cy: 3 + y * 7, w: 4, h: 4, angle: 0, p: 0.9 });
  return render('more than 1000 blobs', 240, 240, shapes, 99, [1, 1]);
}

export function dbMaps(): DbMap[] {
  return [
    render('upright rectangle', 96, 64, [{ cx: 48, cy: 32, w: 50, h: 12, angle: 0, p: 0.9 }], 1),
    render('turned 7 degrees', 96, 64, [{ cx: 48, cy: 32, w: 60, h: 10, angle: 7, p: 0.9 }], 2),
    render('turned -15 degrees', 96, 80, [{ cx: 48, cy: 40, w: 60, h: 10, angle: -15, p: 0.85 }], 3),
    render('turned 30 degrees', 96, 96, [{ cx: 48, cy: 48, w: 60, h: 12, angle: 30, p: 0.95 }], 4),
    render('turned 45 degrees', 96, 96, [{ cx: 48, cy: 48, w: 50, h: 14, angle: 45, p: 0.9 }], 5),
    render('nearly upright line', 128, 48, [{ cx: 64, cy: 24, w: 110, h: 8, angle: 80, p: 0.9 }], 6),
    render('two lines 2 px apart', 96, 64, [
      { cx: 48, cy: 22, w: 70, h: 10, angle: 0, p: 0.9 },
      { cx: 48, cy: 35, w: 70, h: 10, angle: 0, p: 0.9 },
    ], 7),
    render('two lines touching', 96, 64, [
      { cx: 48, cy: 24, w: 70, h: 10, angle: 0, p: 0.9 },
      { cx: 48, cy: 33, w: 70, h: 10, angle: 0, p: 0.9 },
    ], 8),
    render('weak and strong blobs', 128, 64, [
      { cx: 32, cy: 32, w: 40, h: 12, angle: 0, p: 0.5 },
      { cx: 96, cy: 32, w: 40, h: 12, angle: 0, p: 0.7 },
    ], 9),
    render('tiny blobs', 64, 64, [
      { cx: 16, cy: 16, w: 2, h: 2, angle: 0, p: 0.9 },
      { cx: 40, cy: 40, w: 5, h: 3, angle: 0, p: 0.9 },
    ], 10),
    render('ring', 96, 96, [{ cx: 48, cy: 48, w: 60, h: 60, angle: 0, p: 0.9, hole: 18 }], 11),
    render('box at the edge', 96, 64, [{ cx: 4, cy: 4, w: 30, h: 12, angle: 10, p: 0.9 }], 12),
    manyBlobs(),
    ...[1, 2, 3, 4, 5, 6, 7].map(randomScene),
  ];
}
