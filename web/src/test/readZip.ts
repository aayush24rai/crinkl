// A strict reader for the store-only ZIPs the archive writes, for tests (unit
// and e2e). It checks the end record, central directory and local headers
// against each other, and every CRC with Node's zlib, not with our own crc32.
import { createHash } from 'node:crypto';
import { crc32 } from 'node:zlib';

export type ZipEntry = { name: string; data: Uint8Array };

// Joins the chunks a sink received into one file.
export function concat(chunks: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

function check(ok: boolean, what: string): asserts ok {
  if (!ok) throw new Error(`Bad ZIP: ${what}`);
}

export function readZip(zip: Uint8Array): ZipEntry[] {
  const v = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const u16 = (at: number) => v.getUint16(at, true);
  const u32 = (at: number) => v.getUint32(at, true);
  const text = (at: number, length: number) => new TextDecoder('utf-8', { fatal: true }).decode(zip.subarray(at, at + length));

  const end = zip.length - 22;
  check(end >= 0 && u32(end) === 0x06054b50, 'end record signature');
  check(u16(end + 4) === 0 && u16(end + 6) === 0, 'single disk');
  const count = u16(end + 10);
  check(u16(end + 8) === count, 'entry counts agree');
  const cdSize = u32(end + 12);
  const cdOffset = u32(end + 16);
  check(cdOffset + cdSize === end, 'central directory ends at the end record');
  check(u16(end + 20) === 0, 'no archive comment');

  const entries: ZipEntry[] = [];
  let at = cdOffset;
  let nextLocal = 0;
  for (let i = 0; i < count; i++) {
    check(u32(at) === 0x02014b50, `central header ${i} signature`);
    const flags = u16(at + 8);
    const method = u16(at + 10);
    const crc = u32(at + 16);
    const size = u32(at + 20);
    const nameLength = u16(at + 28);
    check(u16(at + 6) === 20, 'version needed 2.0');
    check(flags === 0x0800, 'flags: UTF-8 names only');
    check(method === 0, 'stored, not compressed');
    check(u32(at + 24) === size, 'compressed size equals size');
    check(u16(at + 30) === 0 && u16(at + 32) === 0, 'no extra field or comment');
    const local = u32(at + 42);
    const name = text(at + 46, nameLength);
    check(local === nextLocal, `${name}: entries are contiguous`);

    check(u32(local) === 0x04034b50, `${name}: local header signature`);
    check(u16(local + 6) === flags && u16(local + 8) === method, `${name}: local flags and method`);
    check(u16(local + 10) === u16(at + 12) && u16(local + 12) === u16(at + 14), `${name}: local time and date`);
    check(u32(local + 14) === crc, `${name}: local CRC`);
    check(u32(local + 18) === size && u32(local + 22) === size, `${name}: local sizes`);
    check(u16(local + 26) === nameLength && u16(local + 28) === 0, `${name}: local name length, no extra`);
    check(text(local + 30, nameLength) === name, `${name}: local name`);
    const data = zip.subarray(local + 30 + nameLength, local + 30 + nameLength + size);
    check(data.length === size, `${name}: data inside the file`);
    check(crc32(data) >>> 0 === crc, `${name}: CRC-32 of the data`);
    entries.push({ name, data });
    nextLocal = local + 30 + nameLength + size;
    at += 46 + nameLength;
  }
  check(nextLocal === cdOffset, 'central directory follows the last entry');
  check(at === end, 'central directory size');
  return entries;
}

export function sha256(data: Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}

// Checks every SHA256SUMS line against the file it names, and that it names
// every other file exactly once.
export function checkSums(entries: ZipEntry[]): void {
  const files = new Map(entries.map((e) => [e.name, e.data]));
  const sums = files.get('SHA256SUMS');
  check(sums !== undefined, 'SHA256SUMS present');
  const lines = new TextDecoder().decode(sums).split('\n');
  check(lines.pop() === '', 'SHA256SUMS ends with a newline');
  const named = lines.map((line) => {
    const match = /^([0-9a-f]{64}) {2}(.+)$/.exec(line);
    check(match !== null, `SHA256SUMS line format: ${line}`);
    const data = files.get(match[2]!);
    check(data !== undefined, `SHA256SUMS names a file in the ZIP: ${match[2]}`);
    check(sha256(data) === match[1], `SHA-256 of ${match[2]}`);
    return match[2]!;
  });
  const expected = [...files.keys()].filter((n) => n !== 'SHA256SUMS').sort();
  check(JSON.stringify([...named].sort()) === JSON.stringify(expected), 'SHA256SUMS covers every other file once');
}

// RFC 4180 reader for index.csv (quoted cells, doubled quotes, CRLF).
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  const cell = /"((?:[^"]|"")*)"(,|\r\n)/gy;
  let row: string[] = [];
  let match: RegExpExecArray | null;
  let read = 0;
  while ((match = cell.exec(text))) {
    read = cell.lastIndex;
    row.push(match[1]!.replace(/""/g, '"'));
    if (match[2] === '\r\n') {
      rows.push(row);
      row = [];
    }
  }
  check(read === text.length && row.length === 0, 'CSV parsed to the end');
  return rows;
}
