// The part of libheif-js's wasm build that heic.worker.ts uses. The package ships
// only the raw Emscripten typings, without its HeifDecoder wrapper.
interface LibheifImage {
  is_primary(): boolean;
  get_width(): number;
  get_height(): number;
  display(target: ImageData, done: (result: ImageData | null) => void): void;
  free(): void;
}

interface LibheifModule {
  HeifDecoder: new () => { decode(bytes: Uint8Array): LibheifImage[] };
}

declare module 'libheif-js/libheif-wasm/libheif.js' {
  const libheif: (options: {
    wasmBinary: ArrayBuffer;
    onRuntimeInitialized: () => void;
    onAbort: () => void;
  }) => LibheifModule;
  export default libheif;
}
