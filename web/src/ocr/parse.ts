import type { CardBrand, PaymentMethod, ReceiptFields } from '../lib/types';

// Best-effort prefill from OCR text. Staff check and fix every field, so a wrong
// guess costs a correction, and a null leaves the field empty.

// Not preceded or followed by a digit or dot, so a dotted date like 11.20.2026 isn't an amount.
const AMOUNT = /(?<![\d.])(\d{1,3}(?:,\d{3})+|\d+)\.(\d{2})(?![\d.])/g;
const TOTAL_LINE = /\b(total|amount due|balance due|grand total)\b/i;
const NOT_TOTAL = /\b(sub\s?-?total|tax|tip|savings|discount|change)\b/i;
const MONTHS = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
];

function amounts(line: string): number[] {
  return [...line.matchAll(AMOUNT)].map((m) => Number(m[1]!.replace(/,/g, '')) * 100 + Number(m[2]));
}

export function parseTotal(lines: string[]): number | null {
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i]!;
    if (TOTAL_LINE.test(line) && !NOT_TOTAL.test(line)) {
      // A paid receipt often ends with "BALANCE DUE 0.00"; that isn't the total.
      const found = amounts(line).filter((a) => a > 0);
      if (found.length > 0) return found[found.length - 1]!;
    }
  }
  const all = lines.flatMap(amounts);
  return all.length > 0 ? Math.max(...all) : null;
}

function isoDate(year: number, month: number, day: number): string | null {
  if (year < 2000 || year > 2100) return null;
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  return d.toISOString().slice(0, 10);
}

export function findDate(line: string): string | null {
  const iso = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/.exec(line);
  if (iso) {
    const d = isoDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
    if (d) return d;
  }
  const us = /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/.exec(line);
  if (us) {
    const year = us[3]!.length === 2 ? 2000 + Number(us[3]) : Number(us[3]);
    const d = isoDate(year, Number(us[1]), Number(us[2]));
    if (d) return d;
  }
  const named = /\b([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})\b/.exec(line);
  if (named) {
    // "Nov", "NOVEMBER" and "Sept" count; "Market" doesn't.
    const word = named[1]!.toLowerCase();
    const month = MONTHS.findIndex((m) => m.startsWith(word)) + 1;
    if (month > 0) return isoDate(Number(named[3]), month, Number(named[2]));
  }
  return null;
}

const PHONE = /\(?\d{3}\)?[\s.-]?\d{3}[\s.-]\d{4}/;
// A street address starts with a number and has a street word: "42 Elm Avenue".
const ADDRESS = /^\d+\s+.*\b(st|street|ave|avenue|rd|road|blvd|suite|ste|dr|drive|hwy|ln|lane|way)\b/i;

export function parseVendor(lines: string[]): string | null {
  for (const raw of lines.slice(0, 8)) {
    const line = raw.replace(/\s+/g, ' ').replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9.)]+$/g, '').trim();
    const letters = (line.match(/[A-Za-z]/g) ?? []).length;
    const digits = (line.match(/\d/g) ?? []).length;
    if (letters < 3 || digits > letters) continue;
    if (PHONE.test(line) || ADDRESS.test(line) || findDate(line) || amounts(line).length > 0) continue;
    return line.slice(0, 80);
  }
  return null;
}

const METHODS: [PaymentMethod, RegExp][] = [
  ['cash', /\bcash\b/i],
  ['credit_card', /\bcredit\b/i],
  ['debit_card', /\bdebit\b/i],
];
const BRANDS: [CardBrand, RegExp][] = [
  ['visa', /\bvisa\b/i],
  ['mastercard', /\b(mastercard|mc)\b/i],
  ['amex', /\b(amex|american\s+express)\b/i],
  ['discover', /\bdiscover\b/i],
];
// A run that starts with X must not be inside a word ("TAXXXX"); * # . … may follow a word ("VISA**1234").
const RUN_START = String.raw`(?:(?<![A-Za-z0-9])|(?=[*#.…]))`;
// Exactly 4 digits, not followed by another digit or a date's next part ("2026-11-20").
const LAST4 = String.raw`([0-9]{4})(?![0-9]|[-/.][0-9])`;
// A masked card number: at least 4 mask characters, then exactly 4 digits.
const MASKED = new RegExp(String.raw`${RUN_START}(?:[Xx*#][ -]?){4,}${LAST4}`, 'g');
// With a card word on the line, 2 masks or an ellipsis are enough: "VISA **1234", "CARD ...1234".
const CARD_WORD = /\b(visa|mastercard|mc|amex|american\s+express|discover|card|acct)\b/i;
const SHORT_MASKED = new RegExp(String.raw`${RUN_START}(?:(?:[Xx*#][ -]?){2,}|\.{3}|…)\s?${LAST4}`, 'g');

// The one value found, or null when there is none or more than one.
function single<T>(found: T[]): T | null {
  const distinct = [...new Set(found)];
  return distinct.length === 1 ? distinct[0]! : null;
}

export function parsePayment(lines: string[]): Pick<ReceiptFields, 'payment_method' | 'card_brand' | 'card_last4'> {
  const text = lines.join('\n');
  // Only the last 4 digits are kept: never a full card number (CLAUDE.md rule 3).
  const last4 = lines.flatMap((line) =>
    [...line.matchAll(CARD_WORD.test(line) ? SHORT_MASKED : MASKED)].map((m) => m[1]!),
  );
  return {
    // A brand alone doesn't say credit or debit; staff choose.
    payment_method: single(METHODS.filter(([, re]) => re.test(text)).map(([m]) => m)),
    card_brand: single(BRANDS.filter(([, re]) => re.test(text)).map(([b]) => b)),
    card_last4: single(last4),
  };
}

export function parseReceipt(text: string): ReceiptFields {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  let receiptDate: string | null = null;
  for (const line of lines) {
    receiptDate = findDate(line);
    if (receiptDate) break;
  }
  return {
    vendor: parseVendor(lines),
    receipt_date: receiptDate,
    total_cents: parseTotal(lines),
    ...parsePayment(lines),
  };
}
