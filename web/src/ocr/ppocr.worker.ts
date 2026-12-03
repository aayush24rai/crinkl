// The OCR worker: PP-OCRv5 mobile on onnxruntime-web (ADR 0016), off the page's main
// thread. It gets the OCR copy's pixels, returns the text lines, and keeps nothing.
// It never logs: no receipt text or pixels in the console (web/CLAUDE.md).
import * as ort from 'onnxruntime-web/wasm';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import type { OcrLine } from './parse';
import { dbPostProcess, type TextBox } from './ppocr/det';
import { toLines, sortedBoxes, type ReadBox } from './ppocr/layout';
import { MODEL_FILES } from './ppocr/models';
import { DET_MEAN, DET_STD, REC_MEAN, REC_STD, detSize, writeBgr } from './ppocr/preprocess';
import { REC_HEIGHT, ctcDecode, recBatches, recClasses, recResizedWidth } from './ppocr/rec';

// The OCR copy's pixels, with their buffer transferred (not copied) to the worker.
export type OcrRequest = { id: number; width: number; height: number; data: Uint8ClampedArray<ArrayBuffer> };
export type OcrReply = { id: number; lines: OcrLine[] } | { id: number; error: string };

// Same-origin assets only. No threads: the app is not cross-origin isolated (no COEP),
// and no proxy worker.
ort.env.wasm.wasmPaths = { wasm: wasmUrl };
ort.env.wasm.numThreads = 1;
ort.env.wasm.proxy = false;

type Models = { det: ort.InferenceSession; rec: ort.InferenceSession; classes: string[] };
let models: Promise<Models> | null = null;

async function loadModels(): Promise<Models> {
  const options: ort.InferenceSession.SessionOptions = { executionProviders: ['wasm'] };
  const [det, rec, dict] = await Promise.all([
    ort.InferenceSession.create(MODEL_FILES.det, options),
    ort.InferenceSession.create(MODEL_FILES.rec, options),
    fetch(MODEL_FILES.dict).then((r) => {
      if (!r.ok) throw new Error(`dictionary: HTTP ${r.status}`);
      return r.json() as Promise<string[]>;
    }),
  ]);
  return { det, rec, classes: recClasses(dict) };
}

function canvas(width: number, height: number) {
  const c = new OffscreenCanvas(width, height);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('no 2d context');
  return { c, ctx };
}

async function detect(m: Models, source: OffscreenCanvas): Promise<TextBox[]> {
  const size = detSize(source.width, source.height);
  const { ctx } = canvas(size.width, size.height);
  ctx.drawImage(source, 0, 0, size.width, size.height);
  const pixels = ctx.getImageData(0, 0, size.width, size.height).data;
  const input = new Float32Array(3 * size.width * size.height);
  writeBgr(pixels, size.width, size.height, input, 0, size.width, size.height, DET_MEAN, DET_STD);
  const out = await m.det.run({ [m.det.inputNames[0]!]: new ort.Tensor('float32', input, [1, 3, size.height, size.width]) });
  const prob = out[m.det.outputNames[0]!]!.data as Float32Array;
  return sortedBoxes(dbPostProcess(prob, size.width, size.height, source.width, source.height));
}

// get_rotate_crop_image: the box straightened into its own rectangle (turned a
// quarter if it is much taller than wide), drawn straight at recognition height.
function cropSize(box: TextBox) {
  const [p0, p1, p2, p3] = box.points;
  const width = Math.trunc(Math.max(Math.hypot(p0.x - p1.x, p0.y - p1.y), Math.hypot(p2.x - p3.x, p2.y - p3.y)));
  const height = Math.trunc(Math.max(Math.hypot(p0.x - p3.x, p0.y - p3.y), Math.hypot(p1.x - p2.x, p1.y - p2.y)));
  const turn = height / width >= 1.5;
  return { width: turn ? height : width, height: turn ? width : height, turn, box: { width, height } };
}

function drawCrop(source: OffscreenCanvas, box: TextBox, outWidth: number) {
  const s = cropSize(box);
  const { ctx } = canvas(outWidth, REC_HEIGHT);
  ctx.imageSmoothingQuality = 'high';
  const [p0, p1, , p3] = box.points;
  // Map the crop's own rectangle (box.width × box.height, then turned) onto outWidth × 48.
  ctx.scale(outWidth / s.width, REC_HEIGHT / s.height);
  if (s.turn) {
    // np.rot90: a quarter turn counterclockwise.
    ctx.translate(0, s.height);
    ctx.rotate(-Math.PI / 2);
  }
  // The affine map taking p0 → (0,0), p1 → (w,0), p3 → (0,h), inverted onto the source.
  const ux = (p1.x - p0.x) / s.box.width, uy = (p1.y - p0.y) / s.box.width;
  const vx = (p3.x - p0.x) / s.box.height, vy = (p3.y - p0.y) / s.box.height;
  const det = ux * vy - uy * vx;
  ctx.transform(vy / det, -uy / det, -vx / det, ux / det, (vx * p0.y - vy * p0.x) / det, (uy * p0.x - ux * p0.y) / det);
  ctx.drawImage(source, 0, 0);
  return ctx.getImageData(0, 0, outWidth, REC_HEIGHT).data;
}

async function recognize(m: Models, source: OffscreenCanvas, boxes: TextBox[]): Promise<ReadBox[]> {
  const sizes = boxes.map(cropSize);
  const read: ReadBox[] = boxes.map((b) => ({ points: b.points, text: '', score: 0 }));
  for (const batch of recBatches(sizes)) {
    const n = batch.indices.length;
    const plane = REC_HEIGHT * batch.width;
    const input = new Float32Array(n * 3 * plane);
    batch.indices.forEach((idx, k) => {
      const w = recResizedWidth(sizes[idx]!, batch.width);
      const pixels = drawCrop(source, boxes[idx]!, w);
      writeBgr(pixels, w, REC_HEIGHT, input, k * 3 * plane, batch.width, REC_HEIGHT, REC_MEAN, REC_STD);
    });
    const out = await m.rec.run({ [m.rec.inputNames[0]!]: new ort.Tensor('float32', input, [n, 3, REC_HEIGHT, batch.width]) });
    const t = out[m.rec.outputNames[0]!]!;
    const [, steps, classes] = t.dims as [number, number, number];
    if (classes !== m.classes.length) throw new Error(`recognizer has ${classes} classes, dictionary ${m.classes.length}`);
    const probs = t.data as Float32Array;
    batch.indices.forEach((idx, k) => {
      const { text, score } = ctcDecode(probs, k * steps * classes, steps, m.classes);
      read[idx] = { points: boxes[idx]!.points, text, score };
    });
  }
  return read;
}

export async function readImage(image: ImageData): Promise<OcrLine[]> {
  models ??= loadModels().catch((err: unknown) => {
    models = null; // let the next receipt try again
    throw err;
  });
  const m = await models;
  const source = new OffscreenCanvas(image.width, image.height);
  source.getContext('2d')!.putImageData(image, 0, 0);
  const boxes = await detect(m, source);
  return toLines(await recognize(m, source, boxes));
}

self.onmessage = async (event: MessageEvent<OcrRequest>) => {
  const { id, width, height, data } = event.data;
  let reply: OcrReply;
  try {
    reply = { id, lines: await readImage(new ImageData(data, width, height)) };
  } catch (err) {
    reply = { id, error: err instanceof Error ? err.name : 'error' };
  }
  self.postMessage(reply);
};
