// The HEIC decoder (ADR 0017): libheif compiled to WebAssembly, served from the
// app's own origin and started only when the browser can't decode a HEIC itself.
// It turns the photo into a lossless PNG that stays in memory; the stored image is
// still made by processPhoto. It never posts or logs file contents.
import libheif from 'libheif-js/libheif-wasm/libheif.js';
import wasmUrl from 'libheif-js/libheif-wasm/libheif.wasm?url';

export type HeicRequest = { id: number; file: Blob };
export type HeicReply = { id: number; png: Blob } | { id: number; error: 'load' | 'decode' };

type Decoder = InstanceType<LibheifModule['HeifDecoder']>;

// Well above an iPhone's 48 MP; a file claiming more is rejected before any pixels
// are allocated.
const MAX_PIXELS = 50_000_000;

// One decoder for the worker's life: each decode frees the previous file's context
// (once its image handles are freed).
let runtime: Promise<Decoder> | null = null;

async function load(): Promise<Decoder> {
  const response = await fetch(wasmUrl);
  if (!response.ok) throw new Error(`wasm: HTTP ${response.status}`);
  const wasmBinary = await response.arrayBuffer();
  return new Promise((resolve, reject) => {
    // With the wasm passed in, the runtime can be ready before libheif() returns, so
    // the decoder is made one microtask later, once `module` is assigned.
    const module = libheif({
      wasmBinary,
      onRuntimeInitialized: () => queueMicrotask(() => resolve(new module.HeifDecoder())),
      onAbort: () => reject(new Error('libheif aborted')),
    });
  });
}

// The primary image as RGBA, with the file's rotation and mirroring applied.
async function decode(decoder: Decoder, bytes: Uint8Array): Promise<ImageData> {
  const images = decoder.decode(bytes);
  try {
    const image = images.find((i) => i.is_primary()) ?? images[0];
    if (!image) throw new Error('no image');
    const width = image.get_width();
    const height = image.get_height();
    if (!width || !height || width * height > MAX_PIXELS) throw new Error('bad size');
    const pixels = new ImageData(width, height);
    const done = await new Promise<ImageData | null>((resolve) => image.display(pixels, resolve));
    if (!done) throw new Error('decode failed');
    return done;
  } finally {
    for (const i of images) i.free();
  }
}

async function toPng(pixels: ImageData): Promise<Blob> {
  const canvas = new OffscreenCanvas(pixels.width, pixels.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no canvas');
  ctx.putImageData(pixels, 0, 0);
  return canvas.convertToBlob({ type: 'image/png' });
}

async function handle({ id, file }: HeicRequest) {
  let decoder: Decoder;
  try {
    decoder = await (runtime ??= load());
  } catch {
    self.postMessage({ id, error: 'load' } satisfies HeicReply);
    return;
  }
  try {
    const png = await toPng(await decode(decoder, new Uint8Array(await file.arrayBuffer())));
    self.postMessage({ id, png } satisfies HeicReply);
  } catch {
    self.postMessage({ id, error: 'decode' } satisfies HeicReply);
  }
}

// One file at a time: the decoder frees a file's context when it reads the next.
let queue = Promise.resolve();
self.onmessage = (event: MessageEvent<HeicRequest>) => {
  queue = queue.then(() => handle(event.data));
};

// libheif's display() throws inside its own setTimeout on a wasm abort, and then never
// calls back. Report it, so the page replaces this worker rather than waiting.
self.onunhandledrejection = () => {
  self.postMessage({ id: -1, error: 'decode' } satisfies HeicReply);
};
