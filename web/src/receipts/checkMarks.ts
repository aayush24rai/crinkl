import type { OcrField } from '../ocr/parse';

// Prefilled fields OCR wasn't sure of, which the review screen marks "Check this".
// Like the card hints, they live in memory only (never in browser storage); a
// reload loses them (owner decision 2026-12-01).
const marks = new Map<string, OcrField[]>();

export function rememberCheckMarks(receiptId: string, fields: OcrField[]): void {
  if (fields.length > 0) marks.set(receiptId, fields);
}

export function checkMarks(receiptId: string): OcrField[] {
  return marks.get(receiptId) ?? [];
}

export function forgetCheckMarks(receiptId: string): void {
  marks.delete(receiptId);
}
