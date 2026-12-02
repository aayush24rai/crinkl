// Re-encoding through a canvas drops the photo's own EXIF and GPS, but some
// encoders add segments of their own (Safari's writes an APP1 Exif and an APP13).
// stripMetadata removes every segment that can carry metadata; isCleanJpeg is the
// final guard before upload.

export function isJpeg(bytes: Uint8Array): boolean {
  return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

// True for a HEIF/HEIC file (an ISO BMFF 'ftyp' box with a HEIF brand), the format
// iPhones save by default. Used only to explain why a photo couldn't be decoded.
const HEIF_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'hevm', 'hevs', 'mif1', 'msf1']);
export function isHeif(bytes: Uint8Array): boolean {
  const text = (from: number) => String.fromCharCode(...bytes.subarray(from, from + 4));
  return bytes.length >= 12 && text(4) === 'ftyp' && HEIF_BRANDS.has(text(8));
}

// APP1–APP15 (Exif, XMP, ICC, Photoshop/IPTC, ...) and COM. APP0 (JFIF) and the
// decoding tables stay.
const isMetadataMarker = (marker: number) => (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;

const EXIF_ID = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00]; // "Exif\0\0"

type Header = { segments: { marker: number; start: number; end: number }[]; sos: number };

// Walks the segments from SOI to the start of scan. Fails closed: returns null if
// the walk can't reach the start of scan cleanly.
function walkHeader(bytes: Uint8Array): Header | null {
  if (!isJpeg(bytes)) return null;
  const segments: Header['segments'] = [];
  let i = 2;
  while (i + 1 < bytes.length && bytes[i] === 0xff) {
    const marker = bytes[i + 1]!;
    if (marker === 0xff) {
      i += 1; // fill byte
      continue;
    }
    if (marker === 0xda) return { segments, sos: i };
    // TEM, RSTn, SOI and EOI have no length and don't belong before the scan.
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) return null;
    if (i + 3 >= bytes.length) return null;
    const end = i + 2 + ((bytes[i + 2]! << 8) | bytes[i + 3]!);
    if (end < i + 4 || end > bytes.length) return null;
    segments.push({ marker, start: i, end });
    i = end;
  }
  return null;
}

// The same JPEG without its metadata segments; the image data from the start of
// scan on is copied unchanged. Null if the header can't be walked.
export function stripMetadata(bytes: Uint8Array): Uint8Array<ArrayBuffer> | null {
  const header = walkHeader(bytes);
  if (!header) return null;
  const parts = [bytes.subarray(0, 2)];
  for (const s of header.segments) if (!isMetadataMarker(s.marker)) parts.push(bytes.subarray(s.start, s.end));
  parts.push(bytes.subarray(header.sos));
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

// A JPEG whose header walks cleanly to the start of scan, has no metadata segment,
// and nowhere contains the Exif identifier.
export function isCleanJpeg(bytes: Uint8Array): boolean {
  const header = walkHeader(bytes);
  if (!header || header.segments.some((s) => isMetadataMarker(s.marker))) return false;
  return !contains(bytes.subarray(0, header.sos), EXIF_ID);
}

function contains(bytes: Uint8Array, needle: number[]): boolean {
  outer: for (let i = 0; i + needle.length <= bytes.length; i++) {
    for (let j = 0; j < needle.length; j++) if (bytes[i + j] !== needle[j]) continue outer;
    return true;
  }
  return false;
}
