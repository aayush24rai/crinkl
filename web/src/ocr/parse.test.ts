import { describe, expect, test } from 'vitest';
import { findDate, parseReceipt, parseTotal, parseVendor } from './parse';

// Synthetic receipt texts only.
const sample = `
  ** SAMPLE HARDWARE CO **
  123 Main St
  Springfield, ST 00000
  (555) 010-0100
  11/20/2026  14:02
  Hammer            12.99
  Nails              4.50
  SUBTOTAL          17.49
  TAX                1.40
  TOTAL             18.89
  CASH              20.00
  CHANGE             1.11
`;

describe('parseReceipt', () => {
  test('reads vendor, date and total from a synthetic receipt', () => {
    expect(parseReceipt(sample)).toEqual({
      vendor: 'SAMPLE HARDWARE CO',
      receipt_date: '2026-11-20',
      total_cents: 1889,
    });
  });

  test('empty text gives all nulls', () => {
    expect(parseReceipt('')).toEqual({ vendor: null, receipt_date: null, total_cents: null });
  });
});

describe('parseTotal', () => {
  test('the total line beats subtotal, tax and tip', () => {
    expect(parseTotal(['Subtotal 10.00', 'Tax 0.80', 'Tip 2.00', 'Total 12.80'])).toBe(1280);
  });
  test('amount due counts as a total; thousands separators work', () => {
    expect(parseTotal(['AMOUNT DUE $1,234.56'])).toBe(123456);
  });
  test('falls back to the largest amount', () => {
    expect(parseTotal(['Coffee 3.50', 'Bagel 2.25', 'Paid 5.75'])).toBe(575);
  });
  test('a zero balance due after payment is not the total', () => {
    expect(parseTotal(['TOTAL 18.89', 'VISA 18.89', 'BALANCE DUE 0.00'])).toBe(1889);
  });
  test('a dotted date is not an amount', () => {
    expect(parseTotal(['11.20.2026', 'Coffee 3.50'])).toBe(350);
  });
  test('no amounts gives null', () => {
    expect(parseTotal(['Thank you'])).toBeNull();
  });
});

describe('findDate', () => {
  test.each([
    ['11/20/2026', '2026-11-20'],
    ['1/5/26', '2026-01-05'],
    ['2026-03-09', '2026-03-09'],
    ['Nov 3, 2026', '2026-11-03'],
    ['December 31 2026', '2026-12-31'],
    ['NOVEMBER 3, 2026', '2026-11-03'],
    ['Sept 9, 2026', '2026-09-09'],
  ])('%s → %s', (text, iso) => {
    expect(findDate(`Date: ${text}`)).toBe(iso);
  });
  test.each(['02/30/2026', '13/01/2026', '1999-01-01', 'Foo 3, 2026', 'Market 3, 2026'])('rejects %s', (text) => {
    expect(findDate(text)).toBeNull();
  });
});

describe('parseVendor', () => {
  test('skips phone, address and date lines', () => {
    expect(parseVendor(['(555) 010-0100', '42 Elm Avenue', '11/20/2026', 'Corner Cafe'])).toBe('Corner Cafe');
  });
  test('skips lines that are mostly digits or symbols', () => {
    expect(parseVendor(['#### 0012345 ##', '--', 'Sample Books'])).toBe('Sample Books');
  });
  test('a street word without a house number is a name, and a number-led name is kept', () => {
    expect(parseVendor(['Main Street Bakery', 'Coffee 3.50'])).toBe('Main Street Bakery');
    expect(parseVendor(['7 ELEVEN', '42 Elm Ave'])).toBe('7 ELEVEN');
  });
  test('price lines are not vendors', () => {
    expect(parseVendor(['Coffee 3.50', 'Corner Cafe'])).toBe('Corner Cafe');
  });
  test('trims to 80 characters', () => {
    expect(parseVendor(['A'.repeat(120)])).toHaveLength(80);
  });
});
