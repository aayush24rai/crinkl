import type { CropBox } from '../photo/math';
import { prepareOcrImage } from '../photo/ocrImage';
import { localToday, parseOcr, type OcrLine, type OcrResult } from './parse';
import type { OcrReply, OcrRequest } from './ppocr.worker';

// PP-OCR runs in a module worker served from the app's own origin (ADR 0016). It is
// started on the first receipt, so the models load only when OCR is needed.
let worker: Worker | null = null;
let nextId = 0;
const pending = new Map<number, { resolve: (lines: OcrLine[]) => void; reject: (err: Error) => void }>();

function getWorker(): Worker {
  if (worker) return worker;
  const w = new Worker(new URL('./ppocr.worker.ts', import.meta.url), { type: 'module' });
  w.onmessage = (event: MessageEvent<OcrReply>) => {
    const reply = event.data;
    if ('error' in reply) {
      // A failed read can leave the runtime unusable (out of memory, say), so the worker
      // is replaced and the next receipt starts afresh, models and all.
      fail(w, new Error(`OCR failed (${reply.error})`));
      return;
    }
    const p = pending.get(reply.id);
    if (!p) return;
    pending.delete(reply.id);
    p.resolve(reply.lines);
  };
  w.onerror = (event) => {
    event.preventDefault();
    fail(w, new Error('OCR worker failed'));
  };
  worker = w;
  return w;
}

// Stops a broken worker and fails what it was reading; the next receipt starts afresh.
function fail(w: Worker, err: Error) {
  if (worker === w) worker = null;
  w.terminate();
  for (const p of pending.values()) p.reject(err);
  pending.clear();
}

// Reads a separate full-resolution colour copy of the photo, not the stored JPEG. The
// copy's pixels are handed to the worker, not copied, and dropped after reading.
export async function readLines(file: Blob, crop: CropBox): Promise<OcrLine[]> {
  const image = await prepareOcrImage(file, crop);
  const w = getWorker();
  const id = nextId++;
  const request: OcrRequest = { id, width: image.width, height: image.height, data: image.data };
  return new Promise<OcrLine[]>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    try {
      w.postMessage(request, [image.data.buffer]);
    } catch (err) {
      pending.delete(id);
      reject(err instanceof Error ? err : new Error('OCR failed'));
    }
  });
}

export async function readReceipt(file: Blob, crop: CropBox): Promise<OcrResult> {
  return parseOcr(await readLines(file, crop), localToday());
}

export async function stopOcr(): Promise<void> {
  if (worker) fail(worker, new Error('OCR stopped'));
}
