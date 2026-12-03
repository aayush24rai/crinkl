import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { HeicReply, HeicRequest } from './heic.worker';

// jsdom decodes no images: `native` says whether the browser stand-in decodes the photo.
const browser = vi.hoisted(() => ({ native: false }));
vi.mock('./canvas', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./canvas')>()),
  loadImage: async () => {
    if (!browser.native) throw new Error('image did not load');
    return { naturalWidth: 1, naturalHeight: 1 };
  },
}));

// A stand-in for the HEIC worker: records how it was started and what it was sent,
// and answers each request with `answer`.
class FakeWorker {
  static made: FakeWorker[] = [];
  static answer: ((req: HeicRequest) => HeicReply) | null; // null: never answers
  onmessage: ((e: MessageEvent<HeicReply>) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  sent: HeicRequest[] = [];
  terminated = false;
  constructor(
    public url: URL,
    public options: WorkerOptions,
  ) {
    FakeWorker.made.push(this);
  }
  postMessage(req: HeicRequest) {
    this.sent.push(req);
    const answer = FakeWorker.answer;
    if (answer) queueMicrotask(() => this.onmessage?.({ data: answer(req) } as MessageEvent<HeicReply>));
  }
  terminate() {
    this.terminated = true;
  }
}

// The start of a HEIF file: an 'ftyp' box with the 'heic' brand.
const HEIF_HEAD = [0, 0, 0, 0x18, ...new TextEncoder().encode('ftypheic')];
const heicFile = () => new File([new Uint8Array([...HEIF_HEAD, 1, 2, 3])], 'IMG_0001.HEIC', { type: 'image/heic' });
const PNG = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: 'image/png' });

let heic: typeof import('./heic');

beforeEach(async () => {
  browser.native = false;
  FakeWorker.made = [];
  FakeWorker.answer = (req) => ({ id: req.id, png: PNG });
  vi.stubGlobal('Worker', FakeWorker);
  URL.createObjectURL = () => 'blob:x';
  URL.revokeObjectURL = () => {};
  vi.resetModules();
  heic = await import('./heic');
});
afterEach(() => vi.unstubAllGlobals());

describe('toDecodable', () => {
  test('returns a photo that is not HEIF unchanged, without starting the decoder', async () => {
    const jpeg = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])], 'a.jpg');
    expect(await heic.toDecodable(jpeg)).toBe(jpeg);
    expect(FakeWorker.made).toHaveLength(0);
  });

  test('returns a HEIC the browser decodes itself (Safari) unchanged, without starting the decoder', async () => {
    browser.native = true;
    const file = heicFile();
    expect(await heic.toDecodable(file)).toBe(file);
    expect(FakeWorker.made).toHaveLength(0);
  });

  test('turns any other HEIC into a PNG in a same-origin module worker, reused for the next one', async () => {
    const file = heicFile();
    const out = await heic.toDecodable(file);
    expect(out.name).toBe('IMG_0001.png');
    expect(out.type).toBe('image/png');
    expect(new Uint8Array(await out.arrayBuffer())).toEqual(new Uint8Array([0x89, 0x50, 0x4e, 0x47]));
    const [w] = FakeWorker.made;
    expect(w!.options).toEqual({ type: 'module' });
    expect(w!.url.origin).toBe(location.origin);
    expect(w!.sent[0]!.file).toBe(file);
    await heic.toDecodable(heicFile());
    expect(FakeWorker.made).toHaveLength(1);
  });

  test('a HEIC the decoder cannot read is rejected as unreadable, and the worker is replaced', async () => {
    FakeWorker.answer = (req) => ({ id: req.id, error: 'decode' });
    await expect(heic.toDecodable(heicFile())).rejects.toThrow("This photo can't be read.");
    expect(FakeWorker.made[0]!.terminated).toBe(true);
    FakeWorker.answer = (req) => ({ id: req.id, png: PNG });
    await heic.toDecodable(heicFile());
    expect(FakeWorker.made).toHaveLength(2);
  });

  test('a decoder that fails to load is rejected with what to do, and the next HEIC starts a new worker', async () => {
    FakeWorker.answer = (req) => ({ id: req.id, error: 'load' });
    const rejected = heic.toDecodable(heicFile());
    await expect(rejected).rejects.toBeInstanceOf((await import('./canvas')).PhotoRejected);
    await expect(rejected).rejects.toThrow(heic.HEIC_UNAVAILABLE);
    expect(FakeWorker.made[0]!.terminated).toBe(true);
    FakeWorker.answer = (req) => ({ id: req.id, png: PNG });
    await heic.toDecodable(heicFile());
    expect(FakeWorker.made).toHaveLength(2);
  });

  test('a worker that crashes rejects the photo', async () => {
    FakeWorker.answer = null;
    const pending = heic.toDecodable(heicFile());
    await vi.waitFor(() => expect(FakeWorker.made[0]?.sent).toHaveLength(1));
    const w = FakeWorker.made[0]!;
    w.onerror!({ preventDefault: () => {} } as ErrorEvent);
    await expect(pending).rejects.toThrow(heic.HEIC_UNAVAILABLE);
    expect(w.terminated).toBe(true);
  });
});

test('a decode that never answers is given up after the timeout, and its worker replaced', async () => {
  vi.useFakeTimers();
  try {
    FakeWorker.answer = null;
    const pending = heic.toDecodable(heicFile());
    const settled = expect(pending).rejects.toThrow(heic.HEIC_UNAVAILABLE);
    await vi.waitFor(() => expect(FakeWorker.made[0]?.sent).toHaveLength(1));
    await vi.advanceTimersByTimeAsync(heic.HEIC_TIMEOUT_MS);
    await settled;
    expect(FakeWorker.made[0]!.terminated).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});

test('an error the worker reports without an id (a libheif abort) rejects the pending photo', async () => {
  FakeWorker.answer = () => ({ id: -1, error: 'decode' });
  await expect(heic.toDecodable(heicFile())).rejects.toThrow("This photo can't be read.");
});

describe('stopHeic', () => {
  test('terminates the worker', async () => {
    await heic.toDecodable(heicFile());
    heic.stopHeic();
    expect(FakeWorker.made[0]!.terminated).toBe(true);
  });
});
