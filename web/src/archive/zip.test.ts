import { crc32 as nodeCrc32 } from 'node:zlib';
import { describe, expect, test } from 'vitest';
import { concat, readZip } from '../test/readZip';
import { crc32, zipWriter, ZipLimitError } from './zip';

function collector() {
  const chunks: Uint8Array[] = [];
  return {
    chunks,
    sink: { write: async (b: Uint8Array<ArrayBuffer>) => void chunks.push(b.slice()) },
    bytes() {
      return concat(chunks);
    },
  };
}

function random(length: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(length);
  for (let at = 0; at < length; at += 65536) crypto.getRandomValues(out.subarray(at, at + 65536));
  return out;
}

const bytes = (text: string) => new TextEncoder().encode(text);

describe('crc32', () => {
  test('matches the standard check value and node:zlib', () => {
    expect(crc32(bytes('123456789'))).toBe(0xcbf43926);
    for (const data of [new Uint8Array(0), bytes('a'), random(1000), random(1 << 20)]) {
      expect(crc32(data)).toBe(nodeCrc32(data) >>> 0);
    }
  });
});

describe('zipWriter', () => {
  test('writes a store-only ZIP that a strict reader accepts, byte for byte', async () => {
    const out = collector();
    const zip = zipWriter(out.sink, new Date(2026, 11, 3, 14, 30, 10));
    const files = [
      { name: 'receipts/2025-03/2025-03-04_Caf-Ole_12.50_x.jpg', data: random(5000) },
      { name: 'empty.txt', data: new Uint8Array(0) },
      { name: 'receipts/undated/Café ✓.txt', data: bytes('hello') },
    ];
    for (const f of files) await zip.add(f.name, f.data);
    await zip.finish();
    const entries = readZip(out.bytes());
    expect(entries.map((e) => e.name)).toEqual(files.map((f) => f.name));
    entries.forEach((e, i) => expect(Array.from(e.data)).toEqual(Array.from(files[i]!.data)));
  });

  test('entries carry the DOS date and time of the archive', async () => {
    const out = collector();
    const zip = zipWriter(out.sink, new Date(2026, 11, 3, 14, 30, 10));
    await zip.add('a', bytes('a'));
    await zip.finish();
    const v = new DataView(out.bytes().buffer);
    expect(v.getUint16(10, true)).toBe((14 << 11) | (30 << 5) | 5); // 14:30:10, 2-second units
    expect(v.getUint16(12, true)).toBe(((2026 - 1980) << 9) | (12 << 5) | 3); // 2026-12-03
  });

  test('an empty ZIP is valid', async () => {
    const out = collector();
    await zipWriter(out.sink, new Date()).finish();
    expect(readZip(out.bytes())).toEqual([]);
    expect(out.bytes().length).toBe(22);
  });

  test('refuses an entry past the entry limit before writing it', async () => {
    const out = collector();
    const zip = zipWriter(out.sink, new Date(), { entries: 2, bytes: 0xffffffff });
    await zip.add('a', bytes('a'));
    await zip.add('b', bytes('b'));
    const written = out.chunks.length;
    await expect(zip.add('c', bytes('c'))).rejects.toBeInstanceOf(ZipLimitError);
    expect(out.chunks.length).toBe(written);
  });

  test('refuses an entry past the size limit before writing it', async () => {
    const out = collector();
    const zip = zipWriter(out.sink, new Date(), { entries: 0xffff, bytes: 100 });
    await zip.add('a', new Uint8Array(40)); // 31 + 40 = 71 bytes
    const written = out.chunks.length;
    await expect(zip.add('b', new Uint8Array(0))).rejects.toBeInstanceOf(ZipLimitError); // 71 + 31 > 100
    expect(out.chunks.length).toBe(written);
  });

  test('refuses a central directory past the size limit before writing it', async () => {
    const out = collector();
    // 71 bytes of entry + 47 of central header + 22 of end record = 140.
    const zip = zipWriter(out.sink, new Date(), { entries: 0xffff, bytes: 139 });
    await zip.add('a', new Uint8Array(40));
    const written = out.chunks.length;
    await expect(zip.finish()).rejects.toBeInstanceOf(ZipLimitError);
    expect(out.chunks.length).toBe(written);
  });
});
