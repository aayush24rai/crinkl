import { describe, expect, test } from 'vitest';
import {
  findDate,
  localToday,
  parseOcr,
  parsePayment,
  parseReceipt,
  parseTotal,
  parseVendor,
  vendorReasons,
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
  Hammer            8.99
  Nails              3.38
  SUBTOTAL          12.37
  TAX                0.96
  TOTAL             13.33
  CASH              20.00
  CHANGE             6.67
`;

describe('parseReceipt', () => {
  test('reads vendor, date and total from a synthetic receipt', () => {
    expect(parseReceipt(sample, TODAY)).toEqual({
      vendor: 'SAMPLE HARDWARE CO',
      receipt_date: '2026-11-20',
      total_cents: 1333,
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
  test('a receipt with no text read gives all nulls and no marks', () => {
    expect(parseOcr([], TODAY)).toEqual({
      fields: { vendor: null, receipt_date: null, total_cents: null, payment_method: null, card_brand: null, card_last4: null },
      check: [],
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
    expect(parseTotal(['TOTAL 13.33', 'VISA 13.33', 'BALANCE DUE 0.00'])).toBe(1333);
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

// Synthetic OCR rows with a box height in pixels: [height, "word word@conf ..."].
// Made-up store names only.
function rows(...lines: [number, string][]): OcrLine[] {
  return lines.map(([height, text]) => ({ ...ocr(text)[0]!, height }));
}
const vendorOf = (...lines: [number, string][]) => {
  const r = parseOcr(rows(...lines), TODAY);
  return { vendor: r.fields.vendor, marked: r.check.includes('vendor') };
};

describe('vendor from position and size', () => {
  test('A: an order ID line under the name is never the vendor', () => {
    // The ID line larger than the name, then the same size.
    for (const idHeight of [44, 30]) {
      expect(
        vendorOf([30, 'NORTHWIND MARKET'], [idHeight, 'ORDER #A1234567'], [24, '11/20/2026 14:02'], [24, 'TOTAL 5.00']).vendor,
      ).toBe('NORTHWIND MARKET');
    }
    // Without the "#", the order word before a number skips it.
    expect(vendorOf([44, 'ORDER 5521'], [30, 'NORTHWIND MARKET']).vendor).toBe('NORTHWIND MARKET');
    expect(vendorOf([44, '#A1234567'], [30, 'NORTHWIND MARKET']).vendor).toBe('NORTHWIND MARKET');
  });
  test('B: a regular-font name at the top is picked, marked as a guess', () => {
    const lines: [number, string][] = [
      [24, 'BLUE HERON CAFE'],
      [20, 'Fresh coffee daily'],
      [24, 'Table 12 Server Sam'],
      [24, '11/20/2026'],
      [24, 'TOTAL 5.00'],
    ];
    expect(vendorOf(...lines)).toEqual({ vendor: 'BLUE HERON CAFE', marked: true });
    // The store website in the footer confirms it: not marked.
    expect(vendorOf(...lines, [20, 'Visit blueheroncafe.com'])).toEqual({ vendor: 'BLUE HERON CAFE', marked: false });
    expect(vendorOf(...lines, [20, 'www.blue-heron.com'])).toEqual({ vendor: 'BLUE HERON CAFE', marked: false });
  });
  test('a website that matches a lower line picks it', () => {
    expect(vendorOf([24, 'Welcome friends'], [24, 'Cedar Pharmacy'], [20, 'cedarpharmacy.com']).vendor).toBe('Cedar Pharmacy');
  });
  test('a website too short or unrelated is not evidence', () => {
    for (const site of ['ced.com', 'www.menu.com', 'samplepay.com']) {
      expect(vendorOf([24, 'Welcome friends'], [24, 'Lunch Menu'], [20, site])).toEqual({
        vendor: 'Welcome friends',
        marked: true,
      });
    }
  });
  test('a clearly larger logo line beats a smaller earlier line, unmarked', () => {
    expect(vendorOf([22, 'Welcome to'], [48, 'MAPLE HARDWARE'], [22, '42 Elm Ave'], [22, 'TOTAL 5.00'])).toEqual({
      vendor: 'MAPLE HARDWARE',
      marked: false,
    });
  });
  test('slightly larger is not clearly larger: the topmost of the largest, marked', () => {
    expect(vendorOf([22, 'Welcome to'], [26, 'MAPLE HARDWARE'], [22, 'Fresh daily'])).toEqual({
      vendor: 'Welcome to',
      marked: true,
    });
  });
  test('exactly 1.25 times every other candidate counts as clearly larger', () => {
    expect(vendorOf([40, 'Welcome to'], [50, 'MAPLE HARDWARE'], [22, 'TOTAL 5.00'])).toEqual({
      vendor: 'MAPLE HARDWARE',
      marked: false,
    });
  });
  test('larger than the other candidates but not than most lines: the topmost of the largest, marked', () => {
    expect(
      vendorOf([20, 'Welcome to'], [26, 'MAPLE HARDWARE'], [40, '1.00'], [40, '2.00'], [40, '3.00'], [40, 'TOTAL 6.00']),
    ).toEqual({ vendor: 'MAPLE HARDWARE', marked: true });
  });
  test('a website match beats a clearly larger line', () => {
    expect(vendorOf([48, 'WELCOME FRIENDS'], [22, 'Cedar Pharmacy'], [20, 'cedarpharmacy.com']).vendor).toBe('Cedar Pharmacy');
  });
  test('two tied large candidates: the topmost, marked', () => {
    expect(vendorOf([46, 'SUMMIT'], [44, 'GROCERY OUTLET'], [22, 'Fresh daily'], [22, 'TOTAL 5.00'])).toEqual({
      vendor: 'SUMMIT',
      marked: true,
    });
  });
  test('without geometry, several candidates give the topmost, marked; one gives it unmarked', () => {
    const several = parseOcr(ocr('RIVERSIDE DELI', 'Fresh daily', 'TOTAL 5.00'), TODAY);
    expect(several.fields.vendor).toBe('RIVERSIDE DELI');
    expect(several.check).toContain('vendor');
    const one = parseOcr(ocr('RIVERSIDE DELI', '11/20/2026', 'TOTAL 5.00'), TODAY);
    expect(one.fields.vendor).toBe('RIVERSIDE DELI');
    expect(one.check).not.toContain('vendor');
  });
  test.each([
    'TABLE 12',
    'Ticket 7',
    'Check #3301',
    'CHK Seven',
    'Order: 55',
    'Order Number: 5521',
    'ORDER NO 55',
    'Order Type: Dine In',
    'Check No. 3301',
    'Ticket No 7',
    'Table No 12',
    'Guest Count: 2',
    'ORD Pickup',
    'Server Alex',
    'Cashier Pat',
    'Register Two',
    'Guests 2',
    'TKT Seven',
    'TBL Seven',
    'INV Copy',
    'Transaction Approved',
    'TXN Approved',
    'REG Two',
    'Invoice Copy',
    'Trans Approved',
    'Terminal Two',
    'Station 2',
    'Receipt Copy',
    'Guests #2',
    'Reference ABCD12345',
    'Opened 14:02 PM',
    'hello@sample.example',
    'Visit samplestore.com',
  ])('a detail line (%s) is skipped', (detail) => {
    expect(parseVendor([detail, 'OAK STREET BOOKS'])).toBe('OAK STREET BOOKS');
  });
  test('a detail word inside a longer word is part of a name', () => {
    expect(parseVendor(['ORDERLY GOODS', 'Fresh daily'])).toBe('ORDERLY GOODS');
    expect(parseVendor(['CHECKERS CORNER', 'Fresh daily'])).toBe('CHECKERS CORNER');
  });
  test.each(['FARM TABLE BISTRO', 'HILLTOP STATION', 'GUEST HOUSE INN', 'CHECK POINT MARKET', 'TICKET STUB BOOKS', 'MAIL ORDER SUPPLY'])(
    'a name word without a number after it (%s) is kept',
    (name) => {
      expect(parseVendor([name, 'Fresh daily'])).toBe(name);
    },
  );
  test('a store number after the name is dropped and the name kept', () => {
    expect(vendorOf([48, 'SAMPLE STORE #12'], [24, 'Fresh daily'], [24, 'TOTAL 5.00'])).toEqual({
      vendor: 'SAMPLE STORE',
      marked: false,
    });
    expect(parseVendor(['SAMPLE MART 4521', 'Fresh daily'])).toBe('SAMPLE MART');
    expect(parseVendor(['SAMPLE MART # 4521', 'Fresh daily'])).toBe('SAMPLE MART');
    // Digits joined to a word are not a store number: the line stays a detail line.
    expect(parseVendor(['Reference ABCD12345', 'OAK STREET BOOKS'])).toBe('OAK STREET BOOKS');
    // A number-led name keeps its number.
    expect(parseVendor(['7 ELEVEN', '42 Elm Ave'])).toBe('7 ELEVEN');
  });
  test('the store number is dropped only from the name: other checks see the whole line', () => {
    expect(parseVendor(['Nov 20 2026', 'BLUE HERON CAFE'])).toBe('BLUE HERON CAFE');
    expect(parseVendor(['Order Number 5521', 'BLUE HERON CAFE'])).toBe('BLUE HERON CAFE');
    expect(parseVendor(['Springfield ST 00000', 'BLUE HERON CAFE'])).toBe('BLUE HERON CAFE');
    expect(parseVendor(['Springfield, ST 00000-0000', 'BLUE HERON CAFE'])).toBe('BLUE HERON CAFE');
    expect(vendorOf([30, 'NORTHWIND MARKET'], [44, 'Order Number: 5521'], [24, 'TOTAL 5.00']).vendor).toBe('NORTHWIND MARKET');
  });
  test('only the first 8 rows are candidates', () => {
    const filler = Array.from({ length: 8 }, () => '12.00');
    expect(parseVendor([...filler, 'LATE STORE NAME'])).toBeNull();
  });
  test('vendorReasons says what happened to each line, for the benchmark', () => {
    const lines = rows([30, 'NORTHWIND MARKET'], [30, 'ORDER 55'], [30, 'Fresh daily'], [24, 'Phone Sample Store Downtown (555) 010-0100']);
    expect(vendorReasons([...lines, ...ocr(...Array.from({ length: 5 }, () => '1.00'))]).map((r) => r.reason)).toEqual([
      'picked-topmost',
      'skipped-detail',
      'beaten-by-topmost',
      'skipped-phone',
      'skipped-letters',
      'skipped-letters',
      'skipped-letters',
      'skipped-letters',
      'below-top-rows',
    ]);
  });
});

// Synthetic card lines only; every "card number" here is made up.
describe('parsePayment', () => {
  const method = (...lines: string[]) => parsePayment(lines).payment_method;
  const brand = (...lines: string[]) => parsePayment(lines).card_brand;
  const last4 = (...lines: string[]) => parsePayment(lines).card_last4;

  test('CASH, CREDIT and DEBIT choose the method', () => {
    expect(method('CASH 20.00')).toBe('cash');
    expect(method('Credit 13.33')).toBe('credit_card');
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

  test('a clear 11/17/26 is read as 2026-11-17', () => {
    expect(parseReceipt('SAMPLE CAFE\n11/17/26 08:42\nTOTAL 5.00', TODAY).receipt_date).toBe('2026-11-17');
  });

  test('an unsure date is prefilled and marked; a very unsure one is left empty', () => {
    const unsure = parseOcr(ocr('SAMPLE CAFE', '01/17/26@62 08:42'), TODAY);
    expect(unsure.fields.receipt_date).toBe('2026-01-17');
    expect(unsure.check).toEqual(['receipt_date']);
    const garbled = parseOcr(ocr('SAMPLE CAFE', '01/17/26@40 08:42'), TODAY);
    expect(garbled.fields.receipt_date).toBeNull();
    expect(garbled.check).toEqual([]);
  });

  test('the total, not the subtotal', () => {
    const r = parseOcr(ocr('SAMPLE MARKET', 'SUBTOTAL 12.37', 'TAX 0.96', 'TOTAL 13.33', 'AMEX TEND 13.33'), TODAY);
    expect(r.fields.total_cents).toBe(1333);
    expect(r.check).not.toContain('total_cents');
  });

  test('AMERICAN EXPRESS 1234, printed unmasked, gives the brand, last 4 and credit card', () => {
    expect(parsePayment(['AMERICAN EXPRESS 1234', 'TOTAL 13.33'])).toEqual({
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
    // No total line: subtotal + tax (2026-12-01), never the subtotal, tendered or change amount.
    expect(parseTotal(['SUB TOTAL 10.00', 'SUB-TOTAL 10.00', 'TAX 0.80', 'TENDERED 20.00', 'CHANGE 9.20'])).toBe(1080);
    expect(parseTotal(['Item 3.00', 'CASH TEND 20.00', 'CHANGE DUE 17.00'])).toBe(300);
  });
  test('a total label with its amount on the next line', () => {
    expect(parseTotal(['SUBTOTAL 12.37', 'TAX 0.96', 'TOTAL', '$13.33'])).toBe(1333);
  });
  test('a total that is really the subtotal is replaced by subtotal + tax when that is printed', () => {
    const r = parseOcr(ocr('SUBTOTAL 12.37', 'TAX 0.96', 'TOTAL 12.37', 'VISA SALE 13.33'), TODAY);
    expect(r.fields.total_cents).toBe(1333);
    expect(r.check).toContain('total_cents');
  });
  test('numbers that do not add up keep the total and mark it', () => {
    const r = parseOcr(ocr('SUBTOTAL 12.37', 'TAX 0.96', 'TOTAL 19.99'), TODAY);
    expect(r.fields.total_cents).toBe(1999);
    expect(r.check).toContain('total_cents');
  });
  test('a total from the largest-amount fallback is marked', () => {
    const r = parseOcr(ocr('Coffee 3.50', 'Bagel 2.25', 'Paid 5.75'), TODAY);
    expect(r.fields.total_cents).toBe(575);
    expect(r.check).toContain('total_cents');
  });
  test('a low-confidence total amount is left empty', () => {
    expect(parseOcr(ocr('TOTAL 13.33@45'), TODAY).fields.total_cents).toBeNull();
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
    expect(last4('MASTERCARD #9999 13.33')).toBe('9999');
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
    expect(last4('AMEX 1234 TEND 13.33')).toBe('1234');
    expect(last4('VISAGE 1234')).toBeNull();
  });

  test('Amex alone means credit card', () => {
    expect(method('AMEX TEND 13.33')).toBe('credit_card');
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
    expect(brand('VISA SALE 13.33', 'WE ACCEPT VISA MASTERCARD AMEX DISCOVER')).toBe('visa');
    expect(brand('MC **9999', 'WE ACCEPT VISA MC AMEX')).toBe('mastercard');
    expect(brand('WE ACCEPT VISA MASTERCARD')).toBeNull();
  });

  test('a visa without a method word still leaves the method empty', () => {
    expect(method('VISA SALE 13.33')).toBeNull();
  });
});

describe('confidence', () => {
  test('fields below 95 are prefilled and marked; at 95 they are not', () => {
    const r = parseOcr(ocr('SAMPLE@94 CAFE', '11/20/2026', 'TOTAL 5.00@95', 'CASH@60'), TODAY);
    expect(r.fields).toMatchObject({ vendor: 'SAMPLE CAFE', total_cents: 500, payment_method: 'cash' });
    expect(r.check).toEqual(['vendor', 'payment_method']);
  });
  test('fields below 60 are left empty; at 60 they are prefilled', () => {
    expect(parseOcr(ocr('TOTAL 5.00@59'), TODAY).fields.total_cents).toBeNull();
    expect(parseOcr(ocr('TOTAL 5.00@60'), TODAY).fields.total_cents).toBe(500);
    expect(parseOcr(ocr('CASH@59'), TODAY).fields.payment_method).toBeNull();
  });
  test('the last 4 is dropped when its digits are unsure', () => {
    expect(parseOcr(ocr('VISA **1234@30'), TODAY).fields.card_last4).toBeNull();
  });
});

describe('helpers', () => {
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
    expect(parsePayment(['AMEX TEND 13.33', 'THANK YOU FOR YOUR PURCHASE WE ACCEPT VISA MC AMEX DISCOVER'])).toEqual({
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

// Synthetic lines for the parser fixes of 2026-12-01 (OCR damage on photographed receipts).
describe('OCR damage', () => {
  const total = (...lines: string[]) => parseOcr(ocr(...lines), TODAY);

  test('a cut-short AMERICAN EXPRES is Amex, with its last 4 and credit card', () => {
    expect(parsePayment(['AMERICAN EXPRES 13.33'])).toEqual({
      payment_method: 'credit_card',
      card_brand: 'amex',
      card_last4: null,
    });
    expect(parsePayment(['American Expres 1234']).card_last4).toBe('1234');
    expect(parsePayment(['AMERICAN EXPRESSWAY DINER']).card_brand).toBeNull();
  });

  test('subtotal lines, damaged or not, are never the total', () => {
    for (const sub of ['SUBTOTAL', 'SUB TOTAL', 'SUB-TOTAL', 'ubtotal', 'Sub otal', 'ub otal']) {
      expect(parseTotal([`${sub} 12.37`, 'TAX 0.96', 'TOTAL 13.33'])).toBe(1333);
      expect(parseTotal([`${sub} 12.37`])).toBeNull();
    }
  });

  test('a receipt with only a subtotal leaves the total empty, never the subtotal or an item', () => {
    expect(total('SAMPLE SHOP', 'SUBTOTAL 12.37').fields.total_cents).toBeNull();
    expect(total('SAMPLE SHOP', 'Item 8.99', 'Item 3.38', 'SUBTOTAL 12.37').fields.total_cents).toBeNull();
  });

  test('a subtotal and a tax with no total line give their sum, marked', () => {
    const r = total('SAMPLE SHOP', 'Item 8.99', 'Item 3.38', 'SUBTOTAL 12.37', 'TAX 0.96');
    expect(r.fields.total_cents).toBe(1333);
    expect(r.check).toContain('total_cents');
  });

  test('a subtotal or tax with its amount on the next line counts the same', () => {
    expect(total('Item 8.99', 'Item 3.38', 'SUBTOTAL', '12.37').fields.total_cents).toBeNull();
    const r = total('Item 8.99', 'Item 3.38', 'SUBTOTAL', '12.37', 'TAX', '0.96');
    expect(r.fields.total_cents).toBe(1333);
    expect(r.check).toContain('total_cents');
    const balanced = total('SUBTOTAL', '12.37', 'TAX', '0.96', 'TOTAL', '13.33');
    expect(balanced.fields.total_cents).toBe(1333);
    expect(balanced.check).not.toContain('total_cents');
  });

  test('only a bare tax or tip label takes the next line as its amount', () => {
    // "NO TAX", "SALES TAX INCLUDED": the next line is not a tax amount.
    expect(total('SUBTOTAL 12.37', 'NO TAX', '12.37').fields.total_cents).toBeNull();
    expect(total('SUBTOTAL 12.37', 'SALES TAX INCLUDED', '13.33').fields.total_cents).toBeNull();
    // A suggested-tip footer is not a tip, so the total still adds up.
    const footer = total('SUBTOTAL 12.37', 'TAX 0.96', 'TOTAL 13.33', 'SUGGESTED GRATUITY', '18% 2.40', '20% 2.67');
    expect(footer.fields.total_cents).toBe(1333);
    expect(footer.check).not.toContain('total_cents');
    const tip = total('SUBTOTAL 12.37', 'TAX 0.96', 'TIP:', '2.00', 'TOTAL 15.33');
    expect(tip.fields.total_cents).toBe(1533);
    expect(tip.check).not.toContain('total_cents');
  });

  test('TOTAL TAX, TOTAL SAVINGS and TOTAL ITEMS are not the total', () => {
    expect(parseTotal(['TOTAL 13.33', 'TOTAL TAX 0.96', 'TOTAL SAVINGS 2.00', 'TOTAL ITEMS 3.00'])).toBe(1333);
    // Damaged, too: set aside before a damaged label can count as the total.
    expect(parseTotal(['TOTAL 13.33', 'Iotal ITEMS 3.00', '[otal ITEMS 2.00'])).toBe(1333);
  });

  test('a damaged "otal TAX" line is not counted as a tax, like TOTAL TAX', () => {
    const r = total('SUBTOTAL 12.37', 'TAX 0.96', 'otal TAX 0.96', 'TOTAL 13.33');
    expect(r.fields.total_cents).toBe(1333);
    expect(r.check).not.toContain('total_cents');
  });

  test('a Total that lost its first letter counts as the first word of its line', () => {
    for (const label of ['otal', '[otal', 'fotal', 'lotal']) {
      const r = total('SUBTOTAL 12.37', 'TAX 0.96', `${label} 13.33`);
      expect(r.fields.total_cents).toBe(1333);
      expect(r.check).not.toContain('total_cents');
    }
  });

  test('a damaged-label total stays marked unless subtotal + tax gives the same amount', () => {
    // High confidence alone doesn't clear the mark.
    const alone = total('Coffee 3.50', 'otal 3.50@96');
    expect(alone.fields.total_cents).toBe(350);
    expect(alone.check).toContain('total_cents');
    const off = total('SUBTOTAL 12.37', 'TAX 0.96', 'otal 19.99');
    expect(off.fields.total_cents).toBe(1999);
    expect(off.check).toContain('total_cents');
  });

  test('a damaged label after another word, or with two junk characters, is not a total line', () => {
    for (const line of ['ITEM otal 3.50', '[[otal 3.50']) {
      // As a total line it would add up and be unmarked; as no total line, the sum is marked.
      expect(total('SUBTOTAL 3.00', 'TAX 0.50', line).check).toContain('total_cents');
    }
  });

  test('amounts are added in whole cents: no float rounding misses', () => {
    // As floats, 0.10 + 0.20, 12.37 + 0.96, 1.15 × 100 and 4.35 × 100 are all a hair off.
    for (const [sub, tax, sum] of [
      ['0.10', '0.20', '0.30'],
      ['12.37', '0.96', '13.33'],
      ['1.15', '0.10', '1.25'],
      ['4.35', '0.35', '4.70'],
    ]) {
      const r = total(`SUBTOTAL ${sub}`, `TAX ${tax}`, `TOTAL ${sum}`);
      expect(r.fields.total_cents).toBe(Math.round(Number(sum) * 100));
      expect(r.check).not.toContain('total_cents');
    }
  });

  test('of several totals, the one that adds up wins, then the latest', () => {
    const r = total('SUBTOTAL 12.37', 'TAX 0.96', 'TOTAL 13.33', 'TOTAL 20.00');
    expect(r.fields.total_cents).toBe(1333);
    expect(r.check).not.toContain('total_cents');
    expect(parseTotal(['TOTAL 10.00', 'TOTAL 12.00'])).toBe(1200);
  });

  test('a total with a "$" read as "5" is fixed when the fix adds up, and marked', () => {
    const r = total('SUBTOTAL 12.37', 'TAX 0.96', 'TOTAL 513.33');
    expect(r.fields.total_cents).toBe(1333);
    expect(r.check).toContain('total_cents');
  });

  test('a tax with a "$" read as "5" keeps the total over an unrelated printed sum, marked', () => {
    // Without the fix, 12.37 + 50.96 = 63.33 is printed below and would replace the total.
    const r = total('SUBTOTAL 12.37', 'TAX 50.96', 'TOTAL 13.33', 'CASH 63.33');
    expect(r.fields.total_cents).toBe(1333);
    expect(r.check).toContain('total_cents');
  });

  test('no "5" fix when a "$" is already there or the fix does not add up', () => {
    const dollar = total('SUBTOTAL 12.37', 'TAX 0.96', 'TOTAL $513.33');
    expect(dollar.fields.total_cents).toBe(51333);
    expect(dollar.check).toContain('total_cents');
    const off = total('SUBTOTAL 12.37', 'TAX 0.96', 'TOTAL 519.99');
    expect(off.fields.total_cents).toBe(51999);
    expect(off.check).toContain('total_cents');
    // A "$" OCR split off as its own word is still a "$".
    expect(total('SUBTOTAL 12.37', 'TAX 0.96', 'TOTAL $ 513.33').fields.total_cents).toBe(51333);
  });

  test('a date that starts mid-word, or right after a symbol OCR uses for a "1", is not read', () => {
    for (const text of ['{1/17/26 08:42', '}1/17/26', ']1/17/26', '!1/17/26', 'x11/17/2026', 'A2026-11-20']) {
      expect(findDate(text)).toBeNull();
    }
    expect(parseReceipt('SAMPLE CAFE\n{1/17/26 08:42\nTOTAL 5.00', TODAY).receipt_date).toBeNull();
  });

  test('a date right after "[" or "|" is read and marked (owner, 2026-12-01)', () => {
    for (const [line, iso] of [
      ['[11/17/2026]', '2026-11-17'],
      ['|11/17/2026|', '2026-11-17'],
      ['|1/17/26', '2026-01-17'], // maybe a misread 11/17/26: staff check it
      ['[2026-11-20]', '2026-11-20'],
    ]) {
      const r = parseOcr(ocr('SAMPLE CAFE', line!, 'TOTAL 5.00'), TODAY);
      expect(r.fields.receipt_date).toBe(iso);
      expect(r.check).toContain('receipt_date');
    }
    // Other punctuation is not marked on its own.
    expect(parseOcr(ocr('SAMPLE CAFE', '#11/17/2026', 'TOTAL 5.00'), TODAY).check).not.toContain('receipt_date');
  });

  test('a date after a space or punctuation is read, and a later date on the line still counts', () => {
    for (const text of [
      'DATE: 11/17/26',
      'DATE:11/17/2026',
      '(11/17/2026)',
      'TUE,11/17/26',
      'DATE-11/17/26',
      'DATE.11/17/26',
      '#11/17/2026',
      '*11/17/2026',
    ]) {
      expect(findDate(text)).toBe('2026-11-17');
    }
    expect(findDate('Tue,Nov 17, 2026')).toBe('2026-11-17');
    expect(parseReceipt('SAMPLE CAFE\n{1/17/26 11/20/2026', TODAY).receipt_date).toBe('2026-11-20');
  });

  test('a vendor line is scored by its median word, not its lowest', () => {
    const r = total('SAMPLE@40 HARDWARE@95 CO@95', 'TOTAL 5.00');
    expect(r.fields.vendor).toBe('SAMPLE HARDWARE CO');
    expect(r.check).not.toContain('vendor');
    // One sure word can't carry a garbled line.
    expect(total('Xqv@20 Rrw@30 CAFE@96', 'SAMPLE BOOKS', 'TOTAL 5.00').fields.vendor).toBe('SAMPLE BOOKS');
    // An even count takes the lower middle word: one sure word can't vouch for one unsure word.
    expect(total('SAMPLE@30 CAFE@95', 'OTHER STORE', 'TOTAL 5.00').fields.vendor).toBe('OTHER STORE');
  });
});
