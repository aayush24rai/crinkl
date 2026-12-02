import { describe, expect, test } from 'vitest';
import {
  findDate,
  linesFromBlocks,
  localToday,
  parseOcr,
  parsePayment,
  parseReceipt,
  parseTotal,
  parseVendor,
  type OcrLine,
} from './parse';

const TODAY = '2026-12-01';

// Synthetic OCR lines: each word is "text" or "text@confidence" (default 95).
function ocr(...lines: string[]): OcrLine[] {
  return lines.map((line) => ({
    words: line.split(' ').map((w) => {
      const at = w.lastIndexOf('@');
      return at > 0 ? { text: w.slice(0, at), confidence: Number(w.slice(at + 1)) } : { text: w, confidence: 95 };
    }),
  }));
}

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
    expect(parseReceipt(sample, TODAY)).toEqual({
      vendor: 'SAMPLE HARDWARE CO',
      receipt_date: '2026-11-20',
      total_cents: 1889,
      payment_method: 'cash',
      card_brand: null,
      card_last4: null,
    });
  });

  test('empty text gives all nulls', () => {
    expect(parseReceipt('', TODAY)).toEqual({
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

// One case for each misread on the owner's real receipts (described, never committed).
describe('reported failures', () => {
  test('a vendor line of random characters is left empty, not filled', () => {
    expect(parseOcr(ocr('~Qx/ %:%$ ;Ii', '11/20/2026', 'TOTAL 5.00'), TODAY).fields.vendor).toBeNull();
    // Letters but low confidence: the same garbage, read as letters.
    expect(parseOcr(ocr('Eeiaw@31 Rnmm@28', 'TOTAL 5.00'), TODAY).fields.vendor).toBeNull();
  });

  test('a clear 11/24/26 is read as 2026-11-24', () => {
    expect(parseReceipt('SAMPLE CAFE\n11/24/26 09:14\nTOTAL 5.00', TODAY).receipt_date).toBe('2026-11-24');
  });

  test('an unsure date is prefilled and marked; a very unsure one is left empty', () => {
    const unsure = parseOcr(ocr('SAMPLE CAFE', '01/24/26@62 09:14'), TODAY);
    expect(unsure.fields.receipt_date).toBe('2026-01-24');
    expect(unsure.check).toEqual(['receipt_date']);
    const garbled = parseOcr(ocr('SAMPLE CAFE', '01/24/26@40 09:14'), TODAY);
    expect(garbled.fields.receipt_date).toBeNull();
    expect(garbled.check).toEqual([]);
  });

  test('the total, not the subtotal', () => {
    const r = parseOcr(ocr('SAMPLE MARKET', 'SUBTOTAL 17.49', 'TAX 1.40', 'TOTAL 18.89', 'AMEX TEND 18.89'), TODAY);
    expect(r.fields.total_cents).toBe(1889);
    expect(r.check).not.toContain('total_cents');
  });

  test('AMERICAN EXPRESS 1234, printed unmasked, gives the brand, last 4 and credit card', () => {
    expect(parsePayment(['AMERICAN EXPRESS 1234', 'TOTAL 18.89'])).toEqual({
      payment_method: 'credit_card',
      card_brand: 'amex',
      card_last4: '1234',
    });
  });

  test('a date in the future is never prefilled; an earlier date on the receipt is used', () => {
    expect(parseReceipt('SAMPLE CAFE\n12/02/2026\nTOTAL 5.00', TODAY).receipt_date).toBeNull();
    expect(parseReceipt('SAMPLE CAFE\nEXP 03/2027 12/31/2026\n11/20/2026\nTOTAL 5.00', TODAY).receipt_date).toBe('2026-11-20');
    expect(parseReceipt('SAMPLE CAFE\n12/01/2026', TODAY).receipt_date).toBe('2026-12-01');
  });
});

describe('total lines', () => {
  test('grand total, amount due and balance due beat a plain total', () => {
    expect(parseTotal(['TOTAL 10.00', 'GRAND TOTAL 12.00', 'THANK YOU'])).toBe(1200);
    expect(parseTotal(['AMOUNT DUE 9.00', 'TOTAL SAVINGS 3.00'])).toBe(900);
  });
  test('subtotal in any spelling, tax, tendered and change are never the total', () => {
    expect(parseTotal(['SUB TOTAL 10.00', 'SUB-TOTAL 10.00', 'TAX 0.80', 'TENDERED 20.00', 'CHANGE 9.20'])).toBeNull();
    expect(parseTotal(['Item 3.00', 'CASH TEND 20.00', 'CHANGE DUE 17.00'])).toBe(300);
  });
  test('a total label with its amount on the next line', () => {
    expect(parseTotal(['SUBTOTAL 17.49', 'TAX 1.40', 'TOTAL', '$18.89'])).toBe(1889);
  });
  test('a total that is really the subtotal is replaced by subtotal + tax when that is printed', () => {
    const r = parseOcr(ocr('SUBTOTAL 17.49', 'TAX 1.40', 'TOTAL 17.49', 'VISA SALE 18.89'), TODAY);
    expect(r.fields.total_cents).toBe(1889);
    expect(r.check).toContain('total_cents');
  });
  test('numbers that do not add up keep the total and mark it', () => {
    const r = parseOcr(ocr('SUBTOTAL 17.49', 'TAX 1.40', 'TOTAL 19.99'), TODAY);
    expect(r.fields.total_cents).toBe(1999);
    expect(r.check).toContain('total_cents');
  });
  test('a total from the largest-amount fallback is marked', () => {
    const r = parseOcr(ocr('Coffee 3.50', 'Bagel 2.25', 'Paid 5.75'), TODAY);
    expect(r.fields.total_cents).toBe(575);
    expect(r.check).toContain('total_cents');
  });
  test('a low-confidence total amount is left empty', () => {
    expect(parseOcr(ocr('TOTAL 18.89@45'), TODAY).fields.total_cents).toBeNull();
  });
});

describe('card after a brand, tender lines, Amex', () => {
  const last4 = (...lines: string[]) => parsePayment(lines).card_last4;
  const method = (...lines: string[]) => parsePayment(lines).payment_method;
  const brand = (...lines: string[]) => parsePayment(lines).card_brand;

  test('exactly 4 digits right after a brand', () => {
    expect(last4('AMEX 0000')).toBe('0000');
    expect(last4('VISA 1234')).toBe('1234');
    expect(last4('VISA: 1234')).toBe('1234');
    expect(last4('MASTERCARD #9999 18.89')).toBe('9999');
  });

  test('never from a full card number, an amount, a date or 5 digits', () => {
    expect(last4('VISA 9999 9999 9999 9999')).toBeNull();
    expect(last4('VISA 9999-9999-9999-9999')).toBeNull();
    expect(last4('AMEX 9999 999999 99999')).toBeNull();
    expect(last4('VISA 1234.56')).toBeNull();
    expect(last4('VISA 1,234.56')).toBeNull();
    expect(last4('VISA 2026-11-20')).toBeNull();
    expect(last4('AMEX 12345')).toBeNull();
    // OCR noise in the second group of a full number: still not a last 4.
    expect(last4('VISA 9999 O999 9999 9999')).toBeNull();
    expect(last4('VISA 9999 - 9999 - 9999 - 9999')).toBeNull();
    expect(last4('VISA 9999\u00a09999 9999 9999')).toBeNull();
    // A word after the 4 digits is fine.
    expect(last4('AMEX 1234 TEND 18.89')).toBe('1234');
    expect(last4('VISAGE 1234')).toBeNull();
  });

  test('Amex alone means credit card', () => {
    expect(method('AMEX TEND 18.89')).toBe('credit_card');
    expect(method('AMEX', 'CREDIT')).toBe('credit_card');
  });

  test('CHECK is not a method word: Amex on a restaurant check is still credit card (owner, 2026-12-01)', () => {
    expect(method('GUEST CHECK #12', 'AMEX TEND 5.00', 'CHECK 5.00')).toBe('credit_card');
  });

  test('Amex with CASH or DEBIT leaves the method for staff to choose', () => {
    expect(parsePayment(['WE ACCEPT AMEX', 'CASH 20.00'])).toEqual({
      payment_method: null,
      card_brand: 'amex',
      card_last4: null,
    });
    expect(method('AMEX', 'DEBIT')).toBeNull();
  });

  test('the tender line brand wins over a "we accept" footer', () => {
    expect(brand('VISA SALE 18.89', 'WE ACCEPT VISA MASTERCARD AMEX DISCOVER')).toBe('visa');
    expect(brand('MC **9999', 'WE ACCEPT VISA MC AMEX')).toBe('mastercard');
    expect(brand('WE ACCEPT VISA MASTERCARD')).toBeNull();
  });

  test('a visa without a method word still leaves the method empty', () => {
    expect(method('VISA SALE 18.89')).toBeNull();
  });
});

describe('confidence', () => {
  test('fields below 80 are prefilled and marked; at 80 they are not', () => {
    const r = parseOcr(ocr('SAMPLE@79 CAFE', '11/20/2026', 'TOTAL 5.00@80', 'CASH@60'), TODAY);
    expect(r.fields).toMatchObject({ vendor: 'SAMPLE CAFE', total_cents: 500, payment_method: 'cash' });
    expect(r.check).toEqual(['vendor', 'payment_method']);
  });
  test('the last 4 is dropped when its digits are unsure', () => {
    expect(parseOcr(ocr('VISA **1234@30'), TODAY).fields.card_last4).toBeNull();
  });
});

describe('helpers', () => {
  test('linesFromBlocks keeps only each word text and confidence', () => {
    const blocks = [
      {
        paragraphs: [
          { lines: [{ words: [{ text: 'SAMPLE', confidence: 91, bbox: {} }, { text: 'CAFE', confidence: 88 }] }] },
          { lines: [{ words: [{ text: 'TOTAL', confidence: 90 }] }] },
        ],
      },
    ];
    expect(linesFromBlocks(blocks)).toEqual([
      { words: [{ text: 'SAMPLE', confidence: 91 }, { text: 'CAFE', confidence: 88 }] },
      { words: [{ text: 'TOTAL', confidence: 90 }] },
    ]);
  });
  test('localToday is the local calendar date', () => {
    expect(localToday(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
});

// Cases from the code review.
describe('review cases', () => {
  test('a garbled logo line above the name gives way to the name', () => {
    expect(parseOcr(ocr('Wea@20 Rrm@25', 'SAMPLE HARDWARE', 'TOTAL 5.00'), TODAY).fields.vendor).toBe('SAMPLE HARDWARE');
  });
  test('a "thank you for your purchase, we accept …" footer does not hide the tender brand', () => {
    expect(parsePayment(['AMEX TEND 18.89', 'THANK YOU FOR YOUR PURCHASE WE ACCEPT VISA MC AMEX DISCOVER'])).toEqual({
      payment_method: 'credit_card',
      card_brand: 'amex',
      card_last4: null,
    });
    expect(parsePayment(['SALE ITEMS FINAL - WE ACCEPT VISA MC', 'MC TEND 9.99']).card_brand).toBe('mastercard');
  });
  test('a tip is part of the total that adds up', () => {
    const r = parseOcr(ocr('SUBTOTAL 20.00', 'TAX 1.65', 'AMOUNT 21.65', 'TIP 4.00', 'TOTAL 25.65'), TODAY);
    expect(r.fields.total_cents).toBe(2565);
    expect(r.check).not.toContain('total_cents');
  });
  test('a fallback total stays marked even when it adds up', () => {
    const r = parseOcr(ocr('SUBTOTAL 10.00', 'TAX 0.80', 'VISA 10.80'), TODAY);
    expect(r.fields.total_cents).toBe(1080);
    expect(r.check).toContain('total_cents');
  });
  test('a pre-tax subtotal is not a tax amount', () => {
    const r = parseOcr(ocr('PRE-TAX SUBTOTAL 10.00', 'SALES TAX 0.80', 'TOTAL 10.80'), TODAY);
    expect(r.fields.total_cents).toBe(1080);
    expect(r.check).not.toContain('total_cents');
  });
  test('a future date earlier on a line does not hide a past date later on it', () => {
    expect(parseReceipt('SAMPLE SHOP\nRETURN BY 12/31/2026 SOLD 11/20/2026', TODAY).receipt_date).toBe('2026-11-20');
  });
  test('a misread too unsure to prefill does not cancel a clear last 4', () => {
    expect(parseOcr(ocr('VISA **1234', 'VISA **1284@30'), TODAY).fields.card_last4).toBe('1234');
  });
});
