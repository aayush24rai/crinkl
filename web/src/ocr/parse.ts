import type { CardBrand, PaymentMethod, ReceiptFields } from '../lib/types';

// Best-effort prefill from OCR words. Staff check and fix every field, so a wrong
// guess costs a correction, and a null leaves the field empty. A field read from
// low-confidence words is left empty or marked for staff to check.

export type OcrWord = { text: string; confidence: number };
export type OcrLine = { words: OcrWord[] };
export type OcrField = keyof ReceiptFields;
export type OcrResult = { fields: ReceiptFields; check: OcrField[] };

// Tesseract word confidence, 0–100 (owner decision 2026-12-01).
export const DROP_BELOW = 50;
export const CHECK_BELOW = 80;

// A value, the lowest confidence of the words it came from, and whether staff
// should check it whatever the confidence (a guess, or numbers that don't add up).
type Found<T> = { value: T; confidence: number; check?: boolean };

// A line's text is its words joined by single spaces, so a match's position maps
// back to the words it came from.
type Line = { text: string; words: { start: number; end: number; confidence: number }[] };

function toLine({ words }: OcrLine): Line {
  let text = '';
  const spans: Line['words'] = [];
  for (const word of words) {
    const t = word.text.trim();
    if (!t) continue;
    if (text) text += ' ';
    spans.push({ start: text.length, end: text.length + t.length, confidence: word.confidence });
    text += t;
  }
  return { text, words: spans };
}

// The lowest confidence of the words overlapping text[start, end).
function confidenceAt(line: Line, start: number, end: number): number {
  const hits = line.words.filter((w) => w.start < end && w.end > start).map((w) => w.confidence);
  return hits.length > 0 ? Math.min(...hits) : 0;
}

// Not preceded or followed by a digit or dot, so a dotted date like 11.20.2026 isn't an amount.
const AMOUNT = /(?<![\d.])(\d{1,3}(?:,\d{3})+|\d+)\.(\d{2})(?![\d.])/g;
const STRONG_TOTAL = /\b(grand\s*total|amount\s+due|balance\s+due|total\s+due)\b/i;
const TOTAL = /\btotal\b/i;
const SUBTOTAL = /\bsub\s*-?\s*total\b/i;
const TAX = /\btax\b/i;
// "PRE-TAX SUBTOTAL", "NON-TAX ITEMS": not a tax amount.
const NOT_TAX = /\b(pre|non)[\s-]?tax\b/i;
const TIP = /\b(tip|gratuity)\b/i;
const NOT_TOTAL = /\b(sub\s*-?\s*total|tax|tip|gratuity|savings|discount|change|tend|tender|tendered|cash)\b/i;
const LETTER = /[A-Za-z]/;
const MONTHS = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
];

function amounts(line: Line): Found<number>[] {
  return [...line.text.matchAll(AMOUNT)].map((m) => ({
    value: Number(m[1]!.replace(/,/g, '')) * 100 + Number(m[2]),
    confidence: confidenceAt(line, m.index, m.index + m[0].length),
  }));
}

const last = <T,>(items: T[]): T | null => (items.length > 0 ? items[items.length - 1]! : null);

// The amount on a total line, or on the next line when the label stands alone
// (a two-column layout read as separate lines). A paid receipt often ends with
// "BALANCE DUE 0.00"; that isn't the total.
function labelledAmount(lines: Line[], i: number): Found<number> | null {
  const own = amounts(lines[i]!);
  if (own.length > 0) return last(own.filter((a) => a.value > 0));
  const next = lines[i + 1];
  if (!next || LETTER.test(next.text)) return null;
  return last(amounts(next).filter((a) => a.value > 0));
}

function labelledTotal(lines: Line[]): Found<number> | null {
  for (const label of [STRONG_TOTAL, TOTAL]) {
    for (let i = lines.length - 1; i >= 0; i--) {
      const text = lines[i]!.text;
      if (!label.test(text) || NOT_TOTAL.test(text)) continue;
      const found = labelledAmount(lines, i);
      if (found) return found;
    }
  }
  return null;
}

function parseTotalFound(lines: Line[]): Found<number> | null {
  let total = labelledTotal(lines);
  if (!total) {
    // No total line: guess the largest amount not on a subtotal, tax, tender or change line.
    const candidates = lines.filter((l) => !NOT_TOTAL.test(l.text)).flatMap(amounts);
    const largest = candidates.reduce<Found<number> | null>((a, b) => (a && a.value >= b.value ? a : b), null);
    total = largest && { ...largest, check: true };
  }
  const subtotal = last(lines.filter((l) => SUBTOTAL.test(l.text)).flatMap((l) => last(amounts(l)) ?? []));
  // The last amount on each tax or tip line that isn't itself a total or subtotal.
  const lastOn = (re: RegExp) =>
    lines
      .filter((l) => re.test(l.text) && !TOTAL.test(l.text) && !SUBTOTAL.test(l.text) && !NOT_TAX.test(l.text))
      .flatMap((l) => last(amounts(l)) ?? []);
  const taxes = lastOn(TAX);
  if (!subtotal || taxes.length === 0) return total;
  // The card is charged the tip too.
  const expected = [...taxes, ...lastOn(TIP)].reduce((sum, t) => sum + t.value, subtotal.value);
  if (total?.value === expected) return total;
  // The numbers don't add up. Prefer their sum when it is printed somewhere.
  const sum = last(lines.flatMap(amounts).filter((a) => a.value === expected));
  if (sum) return { ...sum, check: true };
  return total && { ...total, check: true };
}

export function parseTotal(lines: string[]): number | null {
  return parseTotalFound(lines.map(textLine))?.value ?? null;
}

function isoDate(year: number, month: number, day: number): string | null {
  if (year < 2000 || year > 2100) return null;
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  return d.toISOString().slice(0, 10);
}

type DateMatch = { iso: string; start: number; end: number };

function matchDate(text: string): DateMatch | null {
  const at = (m: RegExpExecArray, iso: string | null) =>
    iso ? { iso, start: m.index, end: m.index + m[0].length } : null;
  const iso = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/.exec(text);
  if (iso) {
    const d = at(iso, isoDate(Number(iso[1]), Number(iso[2]), Number(iso[3])));
    if (d) return d;
  }
  const us = /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/.exec(text);
  if (us) {
    const year = us[3]!.length === 2 ? 2000 + Number(us[3]) : Number(us[3]);
    const d = at(us, isoDate(year, Number(us[1]), Number(us[2])));
    if (d) return d;
  }
  const named = /\b([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})\b/.exec(text);
  if (named) {
    // "Nov", "NOVEMBER" and "Sept" count; "Market" doesn't.
    const word = named[1]!.toLowerCase();
    const month = MONTHS.findIndex((m) => m.startsWith(word)) + 1;
    if (month > 0) return at(named, isoDate(Number(named[3]), month, Number(named[2])));
  }
  return null;
}

export function findDate(line: string): string | null {
  return matchDate(line)?.iso ?? null;
}

// The first date on the receipt that isn't after `today`: a future date is a misread.
function parseDateFound(lines: Line[], today: string): Found<string> | null {
  for (const line of lines) {
    // Every date on the line, left to right: "RETURN BY 12/31/2026 SOLD 11/20/2026".
    for (let offset = 0, m; (m = matchDate(line.text.slice(offset))); offset += m.end) {
      const start = offset + m.start;
      if (m.iso <= today) return { value: m.iso, confidence: confidenceAt(line, start, offset + m.end) };
    }
  }
  return null;
}

const PHONE = /\(?\d{3}\)?[\s.-]?\d{3}[\s.-]\d{4}/;
// A street address starts with a number and has a street word: "42 Elm Avenue".
const ADDRESS = /^\d+\s+.*\b(st|street|ave|avenue|rd|road|blvd|suite|ste|dr|drive|hwy|ln|lane|way)\b/i;
// A vendor line is mostly letters; OCR noise from a logo is mostly symbols.
const MIN_LETTER_SHARE = 0.6;

function parseVendorFound(lines: Line[]): Found<string> | null {
  for (const line of lines.slice(0, 8)) {
    const start = line.text.search(/[A-Za-z0-9]/);
    const text = line.text.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9.)]+$/g, '');
    const letters = (text.match(/[A-Za-z]/g) ?? []).length;
    const digits = (text.match(/\d/g) ?? []).length;
    const visible = text.replace(/\s/g, '').length;
    if (letters < 3 || digits > letters || letters < visible * MIN_LETTER_SHARE) continue;
    if (PHONE.test(text) || ADDRESS.test(text) || matchDate(text) || text.search(AMOUNT) >= 0) continue;
    const confidence = confidenceAt(line, start, start + text.length);
    // An unsure line (a garbled logo) gives way to the next readable one.
    if (confidence < DROP_BELOW) continue;
    return { value: text.slice(0, 80), confidence };
  }
  return null;
}

export function parseVendor(lines: string[]): string | null {
  return parseVendorFound(lines.map(textLine))?.value ?? null;
}

const METHODS: [PaymentMethod, RegExp][] = [
  ['cash', /\bcash\b/gi],
  ['credit_card', /\bcredit\b/gi],
  ['debit_card', /\bdebit\b/gi],
];
const BRAND_WORDS = String.raw`visa|master\s?card|mc|amex|american\s+express|discover`;
const BRANDS: [CardBrand, RegExp][] = [
  ['visa', /\bvisa\b/gi],
  ['mastercard', /\b(master\s?card|mc)\b/gi],
  ['amex', /\b(amex|american\s+express)\b/gi],
  ['discover', /\bdiscover\b/gi],
];
// The line that says how the receipt was paid: "AMEX TEND", "VISA SALE".
const TENDER = /\b(tend|tender|tendered|sale)\b/i;
// "WE ACCEPT VISA MC AMEX": lists brands, says nothing about this payment.
const ACCEPT = /\baccept/i;
// A run that starts with X must not be inside a word ("TAXXXX"); * # . … may follow a word ("VISA**1234").
const RUN_START = String.raw`(?:(?<![A-Za-z0-9])|(?=[*#.…]))`;
// Exactly 4 digits, not followed by another digit or a date's next part ("2026-11-20").
const LAST4 = String.raw`([0-9]{4})(?![0-9]|[-/.][0-9])`;
// A masked card number: at least 4 mask characters, then exactly 4 digits.
const MASKED = new RegExp(String.raw`${RUN_START}(?:[Xx*#][ -]?){4,}${LAST4}`, 'g');
// With a card word on the line, 2 masks or an ellipsis are enough: "VISA **1234", "CARD ...1234".
const CARD_WORD = new RegExp(String.raw`\b(${BRAND_WORDS}|card|acct)\b`, 'i');
const SHORT_MASKED = new RegExp(String.raw`${RUN_START}(?:(?:[Xx*#][ -]?){2,}|\.{3}|…)\s?${LAST4}`, 'g');
// Unmasked, right after a brand: "AMERICAN EXPRESS 1234", "VISA: 9999". Not the
// start of a full number ("VISA 9999 9999 …", even misread as "VISA 9999 O999" or
// "VISA 9999 - 9999"), an amount ("VISA 1234.56") or a date ("VISA 2026-11-20").
const BRAND_LAST4 = new RegExp(
  String.raw`\b(?:${BRAND_WORDS})\b\s*[:#]?\s*([0-9]{4})(?![0-9]|[-/.,][0-9]|[\s\-–]*[0-9OoIl]{4})`,
  'gi',
);

// Every match of `re` on `line`, with the confidence of its words.
function matches<T>(line: Line, re: RegExp, value: T): Found<T>[] {
  return [...line.text.matchAll(re)].map((m) => ({
    value,
    confidence: confidenceAt(line, m.index, m.index + m[0].length),
  }));
}

// Every last 4 (capture group 1) of `re` on `line`, with the confidence of the digits' word.
function last4s(line: Line, re: RegExp): Found<string>[] {
  return [...line.text.matchAll(re)].map((m) => {
    const start = m.index + m[0].length - 4;
    return { value: m[1]!, confidence: confidenceAt(line, start, start + 4) };
  });
}

// The one value found, with its best confidence, or null when there is none or more
// than one. A misread too unsure to prefill doesn't count as a conflict.
function single<T>(all: Found<T>[]): Found<T> | null {
  const found = all.filter((f) => f.confidence >= DROP_BELOW);
  const distinct = new Set(found.map((f) => f.value));
  if (distinct.size !== 1) return null;
  return { value: found[0]!.value, confidence: Math.max(...found.map((f) => f.confidence)) };
}

type PaymentFound = {
  payment_method: Found<PaymentMethod> | null;
  card_brand: Found<CardBrand> | null;
  card_last4: Found<string> | null;
};

function parsePaymentFound(lines: Line[]): PaymentFound {
  // Only the last 4 digits are kept: never a full card number (CLAUDE.md rule 3).
  const last4ByLine = lines.map((line) => [
    ...last4s(line, CARD_WORD.test(line.text) ? SHORT_MASKED : MASKED),
    ...last4s(line, BRAND_LAST4),
  ]);
  const brandsOn = (line: Line) => BRANDS.flatMap(([b, re]) => matches(line, re, b));
  // A brand on the tender line or next to the last 4 beats a "we accept …" footer.
  const paidWith = lines.filter(
    (line, i) => !ACCEPT.test(line.text) && (TENDER.test(line.text) || last4ByLine[i]!.length > 0),
  );
  const strong = paidWith.flatMap(brandsOn);
  const card_brand = single(strong.length > 0 ? strong : lines.flatMap(brandsOn));
  const methods = lines.flatMap((line) => METHODS.flatMap(([m, re]) => matches(line, re, m)));
  // Amex means credit card when no other method word is on the receipt. CASH or
  // DEBIT conflicts with it, so the method stays null and staff choose (owner, 2026-12-01).
  if (card_brand?.value === 'amex') methods.push({ value: 'credit_card', confidence: card_brand.confidence });
  return {
    payment_method: single(methods),
    card_brand,
    card_last4: single(last4ByLine.flat()),
  };
}

export function parsePayment(lines: string[]): Pick<ReceiptFields, 'payment_method' | 'card_brand' | 'card_last4'> {
  const found = parsePaymentFound(lines.map(textLine));
  return {
    payment_method: found.payment_method?.value ?? null,
    card_brand: found.card_brand?.value ?? null,
    card_last4: found.card_last4?.value ?? null,
  };
}

// Applies the confidence cut-offs: below DROP_BELOW the field stays empty; below
// CHECK_BELOW (or when flagged) it is filled and marked for staff to check.
export function parseOcr(ocrLines: OcrLine[], today: string): OcrResult {
  const lines = ocrLines.map(toLine).filter((l) => l.text);
  const found: { [K in OcrField]: Found<NonNullable<ReceiptFields[K]>> | null } = {
    vendor: parseVendorFound(lines),
    receipt_date: parseDateFound(lines, today),
    total_cents: parseTotalFound(lines),
    ...parsePaymentFound(lines),
  };
  const fields: ReceiptFields = {
    vendor: null,
    receipt_date: null,
    total_cents: null,
    payment_method: null,
    card_brand: null,
    card_last4: null,
  };
  const check: OcrField[] = [];
  for (const key of Object.keys(fields) as OcrField[]) {
    const f = found[key];
    if (!f || f.confidence < DROP_BELOW) continue;
    (fields as Record<OcrField, unknown>)[key] = f.value;
    if (f.check || f.confidence < CHECK_BELOW) check.push(key);
  }
  return { fields, check };
}

// Plain text as OCR lines with high confidence, for tests and callers without word data.
const TEXT_CONFIDENCE = 95;

function textOcrLine(text: string): OcrLine {
  return { words: text.split(/\s+/).map((t) => ({ text: t, confidence: TEXT_CONFIDENCE })) };
}

function textLine(text: string): Line {
  return toLine(textOcrLine(text));
}

export function parseReceipt(text: string, today: string): ReceiptFields {
  return parseOcr(text.split(/\r?\n/).map(textOcrLine), today).fields;
}

// Tesseract's blocks → paragraphs → lines → words, keeping only each word's text
// and confidence.
type TesseractBlock = {
  paragraphs: { lines: { words: { text: string; confidence: number }[] }[] }[];
};

export function linesFromBlocks(blocks: TesseractBlock[]): OcrLine[] {
  return blocks.flatMap((b) =>
    b.paragraphs.flatMap((p) =>
      p.lines.map((l) => ({ words: l.words.map(({ text, confidence }) => ({ text, confidence })) })),
    ),
  );
}

// Today's date in the phone's time zone, as YYYY-MM-DD.
export function localToday(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
