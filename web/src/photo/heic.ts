import { loadImage, PhotoRejected, UNREADABLE } from './canvas';
import type { HeicReply, HeicRequest } from './heic.worker';
import { isHeif } from './jpeg';

export const HEIC_UNAVAILABLE = "This HEIC photo couldn't be opened. Try again, or save it as JPEG.";

// A decode that takes longer than this is given up and its worker replaced, so one
// stuck photo can't hold up the batch.
export const HEIC_TIMEOUT_MS = 60_000;

// The decoder runs in a module worker from the app's own origin (ADR 0017), started on
// the first HEIC the browser can't decode itself, so other photos never load it.
let worker: Worker | null = null;
let nextId = 0;
const pending = new Map<number, { resolve: (png: Blob) => void; reject: (err: Error) => void }>();

function getWorker(): Worker {
  if (worker) return worker;
  const w = new Worker(new URL('./heic.worker.ts', import.meta.url), { type: 'module' });
  w.onmessage = (event: MessageEvent<HeicReply>) => {
    const reply = event.data;
    if ('error' in reply) {
      // A failed decode can leave the wasm heap unusable, so the worker is replaced.
      // Decodes run one at a time, so the error belongs to whichever is pending.
      fail(w, new PhotoRejected(reply.error === 'decode' ? UNREADABLE : HEIC_UNAVAILABLE));
      return;
    }
    const p = pending.get(reply.id);
    if (!p) return;
    pending.delete(reply.id);
    p.resolve(reply.png);
  };
  w.onerror = (event) => {
    event.preventDefault();
    fail(w, new PhotoRejected(HEIC_UNAVAILABLE));
  };
  worker = w;
  return w;
}

// Stops a broken worker and fails what it was decoding; the next HEIC starts afresh.
function fail(w: Worker, err: Error) {
  if (worker === w) worker = null;
  w.terminate();
  for (const p of pending.values()) p.reject(err);
  pending.clear();
}

function decodeHeic(file: Blob): Promise<Blob> {
  const w = getWorker();
  const id = nextId++;
  const request: HeicRequest = { id, file };
  return new Promise<Blob>((resolve, reject) => {
    const timer = setTimeout(() => fail(w, new PhotoRejected(HEIC_UNAVAILABLE)), HEIC_TIMEOUT_MS);
    const settle = <T>(f: (v: T) => void) => (v: T) => {
      clearTimeout(timer);
      f(v);
    };
    pending.set(id, { resolve: settle(resolve), reject: settle(reject) });
    w.postMessage(request);
  });
}

async function decodesNatively(file: Blob): Promise<boolean> {
  const url = URL.createObjectURL(file);
  try {
    await loadImage(url);
    return true;
  } catch {
    return false;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// A photo every later step can decode: the file itself, or, for a HEIC the browser
// can't decode (Chrome, Edge), a lossless PNG of it that stays in memory. The stored
// image is still the JPEG that processPhoto makes; the HEIC is never uploaded.
export async function toDecodable(file: File): Promise<File> {
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (!isHeif(head) || (await decodesNatively(file))) return file;
  const png = await decodeHeic(file);
  return new File([png], file.name.replace(/\.[^.]*$/, '') + '.png', { type: 'image/png' });
}

export function stopHeic(): void {
  if (worker) fail(worker, new PhotoRejected(HEIC_UNAVAILABLE));
}
