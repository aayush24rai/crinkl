import { describe, expect, test } from 'vitest';
import { csvCell, receiptsCsv, type CsvReceipt } from './csv';

const CLIENT = '00000000-0000-4000-8000-0000000000c1';
const names = new Map([[CLIENT, 'Sample Client']]);

function receipt(overrides: Partial<CsvReceipt> = {}): CsvReceipt {
  return {
    client_id: CLIENT,
    receipt_date: '2026-11-20',
    vendor: 'Sample Hardware',
    total_cents: 1250,
    payment_method: 'credit_card',
    card_brand: 'visa',
    card_last4: '4242',
    ...overrides,
  };
}

// A minimal RFC 4180 reader, to check the output round-trips.
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted && c === '"' && text[i + 1] === '"') {
      cell += '"';
      i++;
    } else if (quoted && c === '"') {
      quoted = false;
    } else if (quoted) {
      cell += c;
    } else if (c === '"') {
      quoted = true;
    } else if (c === ',') {
      row.push(cell);
      cell = '';
    } else if (c === '\r' && text[i + 1] === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i++;
    } else {
      throw new Error(`unquoted character ${JSON.stringify(c)} at ${i}`);
    }
  }
  if (cell || row.length) throw new Error('missing final CRLF');
  return rows;
}

function body(csv: string): string[][] {
  expect(csv.startsWith('\uFEFF')).toBe(true);
  return parseCsv(csv.slice(1));
}

describe('csvCell', () => {
  test.each([
    ['=SUM(A1:A9)', `"'=SUM(A1:A9)"`],
    ['+1+2', `"'+1+2"`],
    ['-5', `"'-5"`],
    ['@SUM(A1)', `"'@SUM(A1)"`],
    ['\tTab Store', `"'\tTab Store"`],
    ['\rCR Store', `"'\rCR Store"`],
    ['=HYPERLINK("http://example.test","x")', `"'=HYPERLINK(""http://example.test"",""x"")"`],
  ])('a cell starting with a formula character is escaped: %j', (value, expected) => {
    expect(csvCell(value)).toBe(expected);
  });

  test.each([
    ['Sample Hardware', '"Sample Hardware"'],
    ['A+B Supply', '"A+B Supply"'],
    ['Store-Mart = 1', '"Store-Mart = 1"'],
    ['shop@example.test', '"shop@example.test"'],
    [' =1+1', '" =1+1"'],
    ['', '""'],
    ['12.50', '"12.50"'],
    ['2026-11-20', '"2026-11-20"'],
  ])('a cell without a leading formula character is unchanged: %j', (value, expected) => {
    expect(csvCell(value)).toBe(expected);
  });

  test('quotes, commas and newlines stay inside one quoted cell', () => {
    expect(csvCell('Joe\'s "Best", Inc.\nUnit 2')).toBe('"Joe\'s ""Best"", Inc.\nUnit 2"');
  });
});

describe('receiptsCsv', () => {
  test('BOM, header in order, CRLF, labels and plain values', () => {
    const csv = receiptsCsv([receipt()], names);
    expect(csv).toBe(
      '\uFEFF"Client","Date","Vendor","Total","Payment method","Card brand","Card last 4"\r\n' +
        '"Sample Client","2026-11-20","Sample Hardware","12.50","Credit card","Visa","4242"\r\n',
    );
  });

  test('no receipts gives only the header', () => {
    expect(body(receiptsCsv([], names))).toEqual([
      ['Client', 'Date', 'Vendor', 'Total', 'Payment method', 'Card brand', 'Card last 4'],
    ]);
  });

  test.each([
    [0, '0.00'],
    [5, '0.05'],
    [1999, '19.99'],
    [123456789, '1234567.89'],
  ])('total of %i cents is written as %s', (cents, expected) => {
    expect(body(receiptsCsv([receipt({ total_cents: cents })], names))[1]![3]).toBe(expected);
  });

  test('nulls and an unknown client give empty cells', () => {
    const row = receipt({
      client_id: '00000000-0000-4000-8000-0000000000c9',
      receipt_date: null,
      vendor: null,
      total_cents: null,
      payment_method: 'cash',
      card_brand: null,
      card_last4: null,
    });
    expect(body(receiptsCsv([row], names))[1]).toEqual(['', '', '', '', 'Cash', '', '']);
  });

  test('labels for every method and brand', () => {
    const rows = [
      receipt({ payment_method: 'debit_card', card_brand: 'mastercard' }),
      receipt({ payment_method: 'credit_card', card_brand: 'amex' }),
      receipt({ payment_method: 'credit_card', card_brand: 'discover' }),
      receipt({ payment_method: 'check', card_brand: null, card_last4: null }),
      receipt({ payment_method: 'other', card_brand: null, card_last4: null }),
      receipt({ payment_method: 'unknown', card_brand: null, card_last4: null }),
    ];
    expect(body(receiptsCsv(rows, names)).slice(1).map((r) => [r[4], r[5]])).toEqual([
      ['Debit card', 'Mastercard'],
      ['Credit card', 'American Express'],
      ['Credit card', 'Discover'],
      ['Check', ''],
      ['Other', ''],
      ['Unknown', ''],
    ]);
  });

  test('injection in the vendor and client name is escaped and round-trips', () => {
    const evil = new Map([[CLIENT, '=cmd|"/c calc"!A1']]);
    const rows = [
      receipt({ vendor: '=HYPERLINK("http://example.test","Click")' }),
      receipt({ vendor: '+1+2' }),
      receipt({ vendor: '-2+3' }),
      receipt({ vendor: '@SUM(A1:A2)' }),
      receipt({ vendor: '\t=1+1' }),
      receipt({ vendor: '\r=1+1' }),
      receipt({ vendor: 'Café "Ünïcode", Ltd.\r\nNorth' }),
    ];
    const parsed = body(receiptsCsv(rows, evil)).slice(1);
    expect(parsed.map((r) => r[0])).toEqual(Array(rows.length).fill(`'=cmd|"/c calc"!A1`));
    expect(parsed.map((r) => r[2])).toEqual([
      `'=HYPERLINK("http://example.test","Click")`,
      `'+1+2`,
      `'-2+3`,
      `'@SUM(A1:A2)`,
      `'\t=1+1`,
      `'\r=1+1`,
      'Café "Ünïcode", Ltd.\r\nNorth',
    ]);
  });
});
