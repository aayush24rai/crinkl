// The two Node built-ins the ZIP tests use as independent checks. Declared here
// instead of loading @types/node, whose globals would leak into the app's types.
declare module 'node:zlib' {
  export function crc32(data: Uint8Array): number;
}
declare module 'node:crypto' {
  export function createHash(algorithm: 'sha256'): {
    update(data: Uint8Array): { digest(encoding: 'hex'): string };
  };
}
