import type { CardBrand } from '../lib/types';

// Card details OCR found on a receipt with no card method. The database rejects
// them without one, so they wait here (in memory only, never in browser
// storage) until the review screen shows them. A reload loses them.
export type CardHint = { card_brand: CardBrand | null; card_last4: string | null };

const hints = new Map<string, CardHint>();

export function rememberCardHint(receiptId: string, hint: CardHint): void {
  hints.set(receiptId, hint);
}

export function cardHint(receiptId: string): CardHint | null {
  return hints.get(receiptId) ?? null;
}

// After a save the receipt row holds what staff chose, so the hint is done.
export function forgetCardHint(receiptId: string): void {
  hints.delete(receiptId);
}
