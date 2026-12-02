import type { CardBrand, PaymentMethod } from '../lib/types';

export const PAYMENT_METHODS: { value: PaymentMethod; label: string }[] = [
  { value: 'cash', label: 'Cash' },
  { value: 'credit_card', label: 'Credit card' },
  { value: 'debit_card', label: 'Debit card' },
  { value: 'check', label: 'Check' },
  { value: 'other', label: 'Other' },
  { value: 'unknown', label: 'Unknown' },
];

export const CARD_BRANDS: { value: CardBrand; label: string }[] = [
  { value: 'visa', label: 'Visa' },
  { value: 'mastercard', label: 'Mastercard' },
  { value: 'amex', label: 'American Express' },
  { value: 'discover', label: 'Discover' },
];

export function isPaymentMethod(value: string | null): value is PaymentMethod {
  return PAYMENT_METHODS.some((m) => m.value === value);
}

export function isCardBrand(value: string | null): value is CardBrand {
  return CARD_BRANDS.some((b) => b.value === value);
}

// The database accepts a brand or last 4 only with one of these methods.
export function isCardMethod(method: PaymentMethod | null): boolean {
  return method === 'credit_card' || method === 'debit_card';
}

// Exactly 4 ASCII digits, the same as the database check `^[0-9]{4}$`.
export function isLast4(value: string): boolean {
  return /^[0-9]{4}$/.test(value);
}

export function methodLabel(method: PaymentMethod | null): string {
  return PAYMENT_METHODS.find((m) => m.value === method)?.label ?? '';
}

export function brandLabel(brand: CardBrand | null): string {
  return CARD_BRANDS.find((b) => b.value === brand)?.label ?? '';
}

// "Visa ··1234", "Credit card", "Cash"; empty when no method is set.
export function paymentSummary(r: {
  payment_method: PaymentMethod | null;
  card_brand: CardBrand | null;
  card_last4: string | null;
}): string {
  const card = [brandLabel(r.card_brand), r.card_last4 ? `··${r.card_last4}` : ''].filter(Boolean).join(' ');
  return card || methodLabel(r.payment_method);
}
