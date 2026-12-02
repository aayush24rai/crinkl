import { describe, expect, test } from 'vitest';
import { findDate, parsePayment, parseReceipt, parseTotal, parseVendor } from './parse';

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
      payment_method: 'cash',
      card_brand: null,
      card_last4: null,
    });
  });

  test('empty text gives all nulls', () => {
    expect(parseReceipt('')).toEqual({
      vendor: null,
      receipt_date: null,
      total_cents: null,
      payment_method: null,
      card_brand: null,
      card_last4: null,
    });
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

// Synthetic card lines only; every "card number" here is made up.
describe('parsePayment', () => {
  const method = (...lines: string[]) => parsePayment(lines).payment_method;
  const brand = (...lines: string[]) => parsePayment(lines).card_brand;
  const last4 = (...lines: string[]) => parsePayment(lines).card_last4;

  test('CASH, CREDIT and DEBIT choose the method', () => {
    expect(method('CASH 20.00')).toBe('cash');
    expect(method('Credit 18.89')).toBe('credit_card');
    expect(method('DEBIT SALE')).toBe('debit_card');
  });

  test('whole words only; conflicting or missing methods give null', () => {
    expect(method('CASHIER: 04')).toBeNull();
    expect(method('DEBIT 25.00', 'CASH BACK 5.00')).toBeNull();
    expect(method('TOTAL 12.00')).toBeNull();
  });

  test('each brand and alias is read; a brand alone leaves the method empty', () => {
    expect(parsePayment(['VISA'])).toEqual({ payment_method: null, card_brand: 'visa', card_last4: null });
    expect(brand('MASTERCARD')).toBe('mastercard');
    expect(brand('MC 12.00')).toBe('mastercard');
    expect(brand('AMEX')).toBe('amex');
    expect(brand('American  Express')).toBe('amex');
    expect(brand('Discover')).toBe('discover');
  });

  test('two brands, or a brand inside a word, give null', () => {
    expect(brand('VISA', 'DISCOVER')).toBeNull();
    expect(brand('VISAGE SALON')).toBeNull();
  });

  test('last 4 from a run of at least 4 masks', () => {
    expect(last4('XXXX1234')).toBe('1234');
    expect(last4('************1234')).toBe('1234');
    expect(last4('#### #### #### 1234')).toBe('1234');
    expect(last4('xxxx-1234')).toBe('1234');
  });

  test('with a card word on the line, 2 masks or an ellipsis are enough', () => {
    expect(last4('VISA **1234')).toBe('1234');
    expect(last4('CARD ...1234')).toBe('1234');
    expect(last4('ACCT …5678')).toBe('5678');
    expect(last4('MC XX 4321')).toBe('4321');
    expect(last4('VISA**1234')).toBe('1234');
    expect(last4('VISA...1234')).toBe('1234');
    expect(last4('VISA…1234')).toBe('1234');
  });

  test('no last 4 from unmasked numbers, short masks or a fifth digit', () => {
    expect(last4('#1234')).toBeNull();
    expect(last4('ORDER **1234')).toBeNull();
    expect(last4('ORDER ...1234')).toBeNull();
    expect(last4('CARD #1234')).toBeNull();
    expect(last4('1234')).toBeNull();
    expect(last4('4000 0000 0000 0002')).toBeNull();
    expect(last4('4000000000000002')).toBeNull();
    expect(last4('XXXX12345')).toBeNull();
    expect(last4('TAXXXX1234')).toBeNull();
    expect(last4('CARD ... 2026-11-20')).toBeNull();
  });

  test('two different last 4s give null; the same one twice is kept', () => {
    expect(last4('XXXX1234', 'XXXX5678')).toBeNull();
    expect(last4('XXXX1234', 'VISA **1234')).toBe('1234');
  });

  test('a synthetic card receipt', () => {
    expect(parsePayment(['SALE', 'VISA CREDIT', 'CARD # XXXXXXXXXXXX4242', 'TOTAL 9.99'])).toEqual({
      payment_method: 'credit_card',
      card_brand: 'visa',
      card_last4: '4242',
    });
  });
});
