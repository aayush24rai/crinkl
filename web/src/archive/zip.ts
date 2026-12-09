// A store-only ZIP writer (no compression, no ZIP64) that streams to a sink.
// Each entry is written whole, so sizes and CRC-32 go in the local header and
// no data descriptors are needed. Names are UTF-8 (general-purpose flag bit 11).

export type Sink = { write(bytes: Uint8Array<ArrayBuffer>): Promise<void> };

export class ZipLimitError extends Error {}

// Without ZIP64, entry counts are 16 bits and offsets and sizes 32 bits. The
// all-ones values mean "see the ZIP64 record", so they are never written.
export const ZIP_LIMITS = { entries: 0xfffe, bytes: 0xfffffffe };

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// MS-DOS date and time, local time, 2-second resolution, years from 1980.
function dosDateTime(d: Date): { time: number; date: number } {
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
    date: ((Math.max(d.getFullYear(), 1980) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

const UTF8_NAMES = 0x0800;
const VERSION = 20;

export function zipWriter(sink: Sink, modified: Date, limits = ZIP_LIMITS) {
  const encoder = new TextEncoder();
  const { time, date } = dosDateTime(modified);
  const central: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;

  async function put(bytes: Uint8Array<ArrayBuffer>) {
    await sink.write(bytes);
    offset += bytes.length;
  }

  return {
    async add(name: string, data: Uint8Array<ArrayBuffer>) {
      if (central.length >= limits.entries) {
        throw new ZipLimitError(`A ZIP can hold at most ${limits.entries} files.`);
      }
      const nameBytes = encoder.encode(name);
      if (offset + 30 + nameBytes.length + data.length > limits.bytes) {
        throw new ZipLimitError('The archive would be larger than 4 GB.');
      }
      const crc = crc32(data);

      const local = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, VERSION, true);
      lv.setUint16(6, UTF8_NAMES, true);
      lv.setUint16(8, 0, true); // stored
      lv.setUint16(10, time, true);
      lv.setUint16(12, date, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, data.length, true);
      lv.setUint32(22, data.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      local.set(nameBytes, 30);

      const entry = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(entry.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, VERSION, true);
      cv.setUint16(6, VERSION, true);
      cv.setUint16(8, UTF8_NAMES, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, time, true);
      cv.setUint16(14, date, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, data.length, true);
      cv.setUint32(24, data.length, true);
      cv.setUint16(28, nameBytes.length, true);
      // Extra length, comment length, disk number, internal and external attributes stay 0.
      cv.setUint32(42, offset, true);
      entry.set(nameBytes, 46);

      await put(local);
      await put(data);
      central.push(entry);
    },

    async finish() {
      const start = offset;
      const size = central.reduce((n, e) => n + e.length, 0);
      if (start + size + 22 > limits.bytes) throw new ZipLimitError('The archive would be larger than 4 GB.');
      for (const entry of central) await put(entry);
      const end = new Uint8Array(22);
      const ev = new DataView(end.buffer);
      ev.setUint32(0, 0x06054b50, true);
      ev.setUint16(8, central.length, true);
      ev.setUint16(10, central.length, true);
      ev.setUint32(12, size, true);
      ev.setUint32(16, start, true);
      await put(end);
    },
  };
}
