import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { FULL_CROP } from '../photo/math';
import type { OcrReply, OcrRequest } from './ppocr.worker';

vi.mock('../photo/ocrImage', () => ({
  prepareOcrImage: vi.fn(async () => ({ width: 2, height: 1, data: new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 255, 255]) })),
}));

// A stand-in for the PP-OCR worker: records how it was started and what it was sent,
// and answers each request with `answer`.
class FakeWorker {
  static made: FakeWorker[] = [];
  static answer: (req: OcrRequest) => OcrReply;
  onmessage: ((e: MessageEvent<OcrReply>) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  sent: { req: OcrRequest; transfer: Transferable[] }[] = [];
  terminated = false;
  constructor(public url: URL, public options: WorkerOptions) {
    FakeWorker.made.push(this);
  }
  postMessage(req: OcrRequest, transfer: Transferable[]) {
    this.sent.push({ req, transfer });
    queueMicrotask(() => this.onmessage?.({ data: FakeWorker.answer(req) } as MessageEvent<OcrReply>));
  }
  terminate() {
    this.terminated = true;
  }
}

// Stops a worker answering, so a request stays pending.
function silence(w: FakeWorker) {
  w.postMessage = (req, transfer) => void w.sent.push({ req, transfer });
  return w;
}

const file = new Blob(['x']);
let ocr: typeof import('./worker');

beforeEach(async () => {
  FakeWorker.made = [];
  FakeWorker.answer = (req) => ({ id: req.id, lines: [{ words: [{ text: 'SAMPLE', confidence: 99 }] }] });
  vi.stubGlobal('Worker', FakeWorker);
  vi.resetModules();
  ocr = await import('./worker');
});
afterEach(() => vi.unstubAllGlobals());

describe('OCR worker front end', () => {
  test('runs in a same-origin module worker, started on the first receipt, with the pixels transferred', async () => {
    expect(FakeWorker.made).toHaveLength(0);
    expect(await ocr.readLines(file, FULL_CROP)).toEqual([{ words: [{ text: 'SAMPLE', confidence: 99 }] }]);
    const [w] = FakeWorker.made;
    expect(w!.options).toEqual({ type: 'module' });
    expect(w!.url.origin).toBe(location.origin);
    const { req, transfer } = w!.sent[0]!;
    expect([req.width, req.height]).toEqual([2, 1]);
    expect(transfer).toEqual([req.data.buffer]);
    await ocr.readLines(file, FULL_CROP);
    expect(FakeWorker.made).toHaveLength(1); // reused
  });

  test('a failed read (a failed model load, say) rejects; the next receipt starts a new worker and succeeds', async () => {
    FakeWorker.answer = (req) => ({ id: req.id, error: 'Error' });
    await expect(ocr.readReceipt(file, FULL_CROP)).rejects.toThrow('OCR failed (Error)');
    expect(FakeWorker.made[0]!.terminated).toBe(true);
    FakeWorker.answer = (req) => ({ id: req.id, lines: [{ words: [{ text: 'TOTAL', confidence: 99 }, { text: '5.00', confidence: 99 }] }] });
    expect((await ocr.readReceipt(file, FULL_CROP)).fields.total_cents).toBe(500);
    expect(FakeWorker.made).toHaveLength(2);
  });

  test('a worker that crashes fails what it was reading and is replaced', async () => {
    await ocr.readLines(file, FULL_CROP);
    const w = silence(FakeWorker.made[0]!);
    const reading = ocr.readLines(file, FULL_CROP);
    await vi.waitFor(() => expect(w.sent).toHaveLength(2));
    w.onerror!({ preventDefault() {} } as ErrorEvent);
    await expect(reading).rejects.toThrow('OCR worker failed');
    expect(w.terminated).toBe(true);
    await ocr.readLines(file, FULL_CROP);
    expect(FakeWorker.made).toHaveLength(2);
  });

  test('stopOcr terminates the worker and fails what was pending', async () => {
    await ocr.readLines(file, FULL_CROP);
    const w = silence(FakeWorker.made[0]!);
    const reading = ocr.readLines(file, FULL_CROP);
    await vi.waitFor(() => expect(w.sent).toHaveLength(2));
    await ocr.stopOcr();
    await expect(reading).rejects.toThrow('OCR stopped');
    expect(w.terminated).toBe(true);
  });

  test('nothing is written to the console', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((k) => vi.spyOn(console, k));
    FakeWorker.answer = (req) => ({ id: req.id, lines: [{ words: [{ text: 'SAMPLE', confidence: 99 }] }] });
    await ocr.readReceipt(file, FULL_CROP);
    FakeWorker.answer = (req) => ({ id: req.id, error: 'Error' });
    await ocr.readReceipt(file, FULL_CROP).catch(() => {});
    for (const s of spies) expect(s).not.toHaveBeenCalled();
  });
});
