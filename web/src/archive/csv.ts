import type { Receipt } from '../lib/types';
import { brandLabel, methodLabel } from '../receipts/payment';

export type CsvReceipt = Pick<
  Receipt,
  'client_id' | 'receipt_date' | 'vendor' | 'total_cents' | 'payment_method' | 'card_brand' | 'card_last4'
>;

const HEADER = ['Client', 'Date', 'Vendor', 'Total', 'Payment method', 'Card brand', 'Card last 4'];

// Spreadsheet apps run a cell that starts with one of these as a formula
// (CSV injection). A leading ' makes Excel and QuickBooks read it as text.
const FORMULA_START = /^[=+\-@\t\r]/;

export function csvCell(value: string): string {
  const text = FORMULA_START.test(value) ? `'${value}` : value;
  return `"${text.replace(/"/g, '""')}"`;
}

// Integer cents to "12.50": no currency sign or thousands separator.
export function plainAmount(cents: number | null): string {
  if (cents === null) return '';
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;
}

// UTF-8 BOM so Excel reads accented names; CRLF line ends (RFC 4180).
export function receiptsCsv(rows: CsvReceipt[], clientName: Map<string, string>): string {
  const lines = [
    HEADER,
    ...rows.map((r) => [
      clientName.get(r.client_id) ?? '',
      r.receipt_date ?? '',
      r.vendor ?? '',
      plainAmount(r.total_cents),
      methodLabel(r.payment_method),
      brandLabel(r.card_brand),
      r.card_last4 ?? '',
    ]),
  ];
  return `\uFEFF${lines.map((cells) => cells.map(csvCell).join(',')).join('\r\n')}\r\n`;
}
