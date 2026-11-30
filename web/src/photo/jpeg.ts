// Checks on the processed image before it may be uploaded. Re-encoding through a
// canvas is what strips EXIF and GPS; this guard catches a regression.

export function isJpeg(bytes: Uint8Array): boolean {
  return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

// True if the JPEG has an APP1 segment (EXIF or XMP, either of which can hold GPS)
// before the image data starts. Fails closed: if the segments can't be walked
// cleanly up to the start of scan, it is treated as having metadata.
export function hasMetadataSegment(bytes: Uint8Array): boolean {
  let i = 2;
  while (i + 1 < bytes.length && bytes[i] === 0xff) {
    const marker = bytes[i + 1]!;
    if (marker === 0xff) {
      i += 1; // fill byte
      continue;
    }
    if (marker === 0xda) return false; // start of scan: no APP1 before the image data
    if (marker === 0xe1 || i + 3 >= bytes.length) return true;
    const length = (bytes[i + 2]! << 8) | bytes[i + 3]!;
    if (length < 2) return true;
    i += 2 + length;
  }
  return true;
}

export function isCleanJpeg(bytes: Uint8Array): boolean {
  return isJpeg(bytes) && !hasMetadataSegment(bytes);
}
