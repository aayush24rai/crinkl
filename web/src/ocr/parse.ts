import type { CardBrand, PaymentMethod, ReceiptFields } from '../lib/types';

// Best-effort prefill from OCR words. Staff check and fix every field, so a wrong
// guess costs a correction, and a null leaves the field empty. A field read from
// low-confidence words is left empty or marked for staff to check.

export type OcrWord = { text: string; confidence: number };
// `height`: the line's tallest box in pixels, when OCR gives it (PP-OCR does).
export type OcrLine = { words: OcrWord[]; height?: number };
export type OcrField = keyof ReceiptFields;
export type OcrResult = { fields: ReceiptFields; check: OcrField[] };

// Word confidence, 0–100: the PP-OCR recognition score of the box the word is in,
// × 100. Calibrated on the local benchmark (scripts/ocr-bench.mjs) and chosen by the
// owner on 2026-12-02: below 60 nothing correct was dropped, and below 95 marks about
// 8% of correct fields. Some misreads still score 95 or more, and staff check every field.
export const DROP_BELOW = 60;
export const CHECK_BELOW = 95;

// A value, the confidence of the words it came from (the lowest word; the median
// for a vendor line), and whether staff should check it whatever the confidence
// (a guess, or numbers that don't add up).
type Found<T> = { value: T; confidence: number; check?: boolean };

// A line's text is its words joined by single spaces, so a match's position maps
// back to the words it came from.
type Line = { text: string; words: { start: number; end: number; confidence: number }[]; height?: number };

function toLine({ words, height }: OcrLine): Line {
  let text = '';
  const spans: Line['words'] = [];
  for (const word of words) {
    const t = word.text.trim();
    if (!t) continue;
    if (text) text += ' ';
    spans.push({ start: text.length, end: text.length + t.length, confidence: word.confidence });
    text += t;
  }
  return { text, words: spans, height };
}

// The confidences of the words overlapping text[start, end), lowest first.
function confidencesAt(line: Line, start: number, end: number): number[] {
  return line.words
    .filter((w) => w.start < end && w.end > start)
    .map((w) => w.confidence)
    .sort((a, b) => a - b);
}

// The lowest confidence of the words overlapping text[start, end).
function confidenceAt(line: Line, start: number, end: number): number {
  return confidencesAt(line, start, end)[0] ?? 0;
}

// Their median: the lower middle one for an even count, so one sure word can't
// vouch for one unsure word.
function medianConfidenceAt(line: Line, start: number, end: number): number {
  const hits = confidencesAt(line, start, end);
  return hits[(hits.length - 1) >> 1] ?? 0;
}

// Not preceded or followed by a digit or dot, so a dotted date like 11.20.2026 isn't an amount.
const AMOUNT = /(?<![\d.])(\d{1,3}(?:,\d{3})+|\d+)\.(\d{2})(?![\d.])/g;
const STRONG_TOTAL = /\b(grand\s*total|amount\s+due|balance\s+due|total\s+due)\b/i;
const TOTAL = /\btotal\b/i;
// "Total" with its first letter lost or misread ("otal", "[otal"): only as the line's
// first word, with at most one character before "otal".
const DAMAGED_TOTAL = /^\S?otal\b/i;
// Subtotal in any spelling, OCR damage included: "SUB-TOTAL", "ubtotal", "Sub otal".
const SUBTOTAL = /\bs?ub\s*-?\s*t?otal\b/i;
const TAX = /\btax\b/i;
// "PRE-TAX SUBTOTAL", "NON-TAX ITEMS": not a tax amount.
const NOT_TAX = /\b(pre|non)[\s-]?tax\b/i;
const TIP = /\b(tip|gratuity)\b/i;
// "TOTAL TAX", "TOTAL SAVINGS", "TOTAL ITEMS" (or a damaged "otal ITEMS"), tender and
// change lines: not the total.
const NOT_TOTAL = /\b(tax|tip|gratuity|savings|discount|change|tend|tender|tendered|cash|\S?otal\s+items?)\b/i;
const notGrandTotal = (text: string) => SUBTOTAL.test(text) || NOT_TOTAL.test(text);
const LETTER = /[A-Za-z]/;
const MONTHS = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
];

// An amount, and its value if a leading "5" that starts the word is a misread "$"
// ("$3.47" read as "53.47"). "$53.47" has its "$", so its 5 is a digit.
type Amount = Found<number> & { misread: number | null };

const cents = (whole: string, fraction: string) => Number(whole.replace(/,/g, '')) * 100 + Number(fraction);

function amounts(line: Line): Amount[] {
  return [...line.text.matchAll(AMOUNT)].map((m) => {
    // Starts its word, and the word before isn't a lone "$" ("TOTAL $ 13.33").
    const startsWord = m.index === 0 || (line.text[m.index - 1] === ' ' && !line.text.slice(0, m.index).endsWith('$ '));
    return {
      value: cents(m[1]!, m[2]!),
      confidence: confidenceAt(line, m.index, m.index + m[0].length),
      misread: startsWord && /^5\d/.test(m[1]!) ? cents(m[1]!.slice(1), m[2]!) : null,
    };
  });
}

const last = <T,>(items: T[]): T | null => (items.length > 0 ? items[items.length - 1]! : null);

// The amounts on line i, or on the next line when the label stands alone
// (a two-column layout read as separate lines).
function amountsFor(lines: Line[], i: number): Amount[] {
  const own = amounts(lines[i]!);
  if (own.length > 0) return own;
  const next = lines[i + 1];
  return next && !LETTER.test(next.text) ? amounts(next) : [];
}

// The amount on a total line. A paid receipt often ends with "BALANCE DUE 0.00";
// that isn't the total.
const labelledAmount = (lines: Line[], i: number) => last(amountsFor(lines, i).filter((a) => a.value > 0));

type Candidate = Amount & { strong: boolean };

// The amount of every total line, top to bottom. Subtotal and other "total …" lines
// are set aside first, so a damaged "otal" label can't be one of them. A damaged
// label is a guess: its total stays marked unless subtotal + tax gives the same amount.
function totalCandidates(lines: Line[], expected: number | null): Candidate[] {
  return lines.flatMap((line, i) => {
    if (notGrandTotal(line.text)) return [];
    const strong = STRONG_TOTAL.test(line.text);
    const damaged = !strong && !TOTAL.test(line.text);
    if (damaged && !DAMAGED_TOTAL.test(line.text)) return [];
    const found = labelledAmount(lines, i);
    return found ? [{ ...found, strong, check: damaged && found.value !== expected }] : [];
  });
}

// One "$ read as 5" fix, on the total or on one part of the sum, that makes the
// numbers add up exactly. More than one fix that works is a guess: none is used.
function fiveAsDollar(total: Amount, parts: Amount[], expected: number): Found<number> | null {
  const fixes: Found<number>[] = [];
  if (total.misread === expected) fixes.push({ value: total.misread, confidence: total.confidence });
  for (const part of parts) {
    if (part.misread !== null && total.value === expected - part.value + part.misread) fixes.push(total);
  }
  return fixes.length === 1 ? fixes[0]! : null;
}

function parseTotalFound(lines: Line[]): Found<number> | null {
  // The last amount on each `label` line, zero included ("TAX 0.00" is a tax of zero).
  // Only a bare label ("TAX", "TIP:") takes the next line's amount: after "NO TAX" or
  // "SUGGESTED GRATUITY" the next line is something else.
  const amountsOn = (label: RegExp, keep?: (text: string) => boolean) =>
    lines.flatMap((l, i) => {
      if (!label.test(l.text) || (keep && !keep(l.text))) return [];
      const bare = !LETTER.test(l.text.replace(label, ''));
      return last(bare ? amountsFor(lines, i) : amounts(l)) ?? [];
    });
  const subtotal = last(amountsOn(SUBTOTAL));
  // The last amount on each tax or tip line that isn't itself a total or subtotal.
  const lastOn = (re: RegExp) =>
    amountsOn(re, (t) => !TOTAL.test(t) && !DAMAGED_TOTAL.test(t) && !SUBTOTAL.test(t) && !NOT_TAX.test(t));
  const taxes = lastOn(TAX);
  // The card is charged the tip too.
  const parts = subtotal && taxes.length > 0 ? [subtotal, ...taxes, ...lastOn(TIP)] : null;
  const expected = parts && parts.reduce((sum, p) => sum + p.value, 0);

  // Prefer the total that adds up, then GRAND TOTAL, AMOUNT DUE or BALANCE DUE, then the latest.
  const candidates = totalCandidates(lines, expected);
  let total: Amount | null =
    last(candidates.filter((c) => c.value === expected)) ?? last(candidates.filter((c) => c.strong)) ?? last(candidates);
  if (!total && subtotal) {
    // A subtotal but no total line: subtotal + tax, marked, or nothing. Never the
    // subtotal alone or an item price.
    if (!parts || expected === null) return null;
    return { value: expected, confidence: Math.min(...parts.map((p) => p.confidence)), check: true };
  }
  if (!total) {
    // No total or subtotal line: guess the largest amount not on a tax, tender or change line.
    const others = lines.filter((l) => !notGrandTotal(l.text)).flatMap(amounts);
    const largest = others.reduce<Amount | null>((a, b) => (a && a.value >= b.value ? a : b), null);
    total = largest && { ...largest, check: true };
  }
  if (!parts || expected === null || total?.value === expected) return total;
  // The numbers don't add up. A "$" read as "5" may explain it; the fix is still checked.
  const fixed = total && fiveAsDollar(total, parts, expected);
  if (fixed) return { ...fixed, check: true };
  // Otherwise prefer their sum when it is printed somewhere.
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

// `unsure`: right after "[" or "|", which may be a table border or a misread "1".
type DateMatch = { iso: string; start: number; end: number; unsure: boolean };

// A date doesn't start mid-word: not right after a letter, a digit, or a symbol OCR
// puts in place of a "1" ("{", "}", "]", "!"). "{1/17/26" is "11/17/26" garbled, not
// January 17. After "[" or "|" it is read but marked (owner, 2026-12-01): "[11/17/2026]"
// is a real date, "|1/17/26" may be a misread "11/17/26". Punctuation such as
// "TUE,11/17/26", "DATE-11/17/26" or "#11/17/2026" is fine.
const DATE_START = String.raw`(?<![A-Za-z0-9{}\]!])`;
const UNSURE_BEFORE_DATE = new Set(['[', '|']);
const ISO_DATE = new RegExp(String.raw`${DATE_START}(\d{4})-(\d{1,2})-(\d{1,2})\b`, 'g');
const US_DATE = new RegExp(String.raw`${DATE_START}(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b`, 'g');
const NAMED_DATE = new RegExp(String.raw`${DATE_START}([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})\b`, 'g');

// The first date in `text` at or after `from`.
function matchDate(text: string, from = 0): DateMatch | null {
  const exec = (re: RegExp) => {
    re.lastIndex = from;
    return re.exec(text);
  };
  const at = (m: RegExpExecArray, iso: string | null) =>
    iso
      ? { iso, start: m.index, end: m.index + m[0].length, unsure: UNSURE_BEFORE_DATE.has(text[m.index - 1] ?? '') }
      : null;
  const iso = exec(ISO_DATE);
  if (iso) {
    const d = at(iso, isoDate(Number(iso[1]), Number(iso[2]), Number(iso[3])));
    if (d) return d;
  }
  const us = exec(US_DATE);
  if (us) {
    const year = us[3]!.length === 2 ? 2000 + Number(us[3]) : Number(us[3]);
    const d = at(us, isoDate(year, Number(us[1]), Number(us[2])));
    if (d) return d;
  }
  const named = exec(NAMED_DATE);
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
    for (let from = 0, m; (m = matchDate(line.text, from)); from = m.end) {
      if (m.iso <= today) return { value: m.iso, confidence: confidenceAt(line, m.start, m.end), check: m.unsure };
    }
  }
  return null;
}

const PHONE = /\(?\d{3}\)?[\s.-]?\d{3}[\s.-]\d{4}/;
// A street address starts with a number and has a street word: "42 Elm Avenue".
const ADDRESS = /^\d+\s+.*\b(st|street|ave|avenue|rd|road|blvd|suite|ste|dr|drive|hwy|ln|lane|way)\b/i;
// A city line ends with a state code and a ZIP: "Springfield, ST 00000-0000".
const CITY_LINE = /\b[A-Z]{2}\s+\d{5}(?:-\d{4})?$/;
// A vendor line is mostly letters; OCR noise from a logo is mostly symbols.
const MIN_LETTER_SHARE = 0.6;
// A store number after the name ("SAMPLE STORE #12", "SAMPLE MART 4521") is dropped
// from the name, and isn't held against it by the letter and DETAIL checks (owner,
// 2026-12-03). Every other check sees the whole line, so "Nov 20 2026" is a date.
const STORE_NUMBER = /(?:\s*#\s*\d+|\s+\d{4,})$/;
// Order, ticket and table numbers, times, and the staff and till lines printed
// near the name: a "#", 4 digits in a row, a time, or one of these whole words.
const DETAIL = /#|\d{4}|\b\d{1,2}:\d{2}\b/;
const DETAIL_WORD = /\b(ord|tkt|tbl|chk|invoice|inv|receipt|trans|transaction|txn|server|cashier|register|reg|terminal)\b/i;
// Words that are also in store names ("FARM TABLE BISTRO", "HILLTOP STATION") count
// only before a number, "#" or ":", with an optional label between: "TABLE 12",
// "Check No. 3301", "Order Number: 5521", "Order Type: Dine In" (owner, 2026-12-03).
const NUMBERED_DETAIL =
  /\b(order|ticket|table|check|guest|station)s?\b\.?\s*(?:(?:no|nbr|num|number|count|type|id)\b\.?\s*)?(?:#|:|\d)/i;
const EMAIL = /\S@\S/;
// A store website, usually in the footer: "blueheroncafe.com", "www.blue-heron.co".
// A label is at most 63 characters, which also keeps the match fast on long lines.
const WEBSITE = /\b(?:www\.)?([a-z0-9][a-z0-9-]{0,62})\.(?:com|net|org|co|us|shop|store)\b/gi;
// The vendor is one of the receipt's first rows.
const VENDOR_ROWS = 8;
// Clearly the largest: this many times every other candidate's height, and the
// receipt's median line height.
const LARGER_THAN_OTHERS = 1.25;
const LARGER_THAN_MEDIAN = 1.15;

// Why a top row is not a vendor candidate.
type VendorSkip = 'letters' | 'phone' | 'address' | 'date' | 'amount' | 'detail' | 'confidence';
// How the vendor was chosen among the candidates.
type VendorRule = 'only' | 'website' | 'largest' | 'topmost';
type VendorRow = { text: string; confidence: number; height?: number; skip: VendorSkip | null };

function vendorRow(line: Line): VendorRow {
  const start = line.text.search(/[A-Za-z0-9]/);
  const trimmed = line.text.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9.)]+$/g, '');
  const text = trimmed.replace(STORE_NUMBER, '');
  const letters = (text.match(/[A-Za-z]/g) ?? []).length;
  const digits = (text.match(/\d/g) ?? []).length;
  const visible = text.replace(/\s/g, '').length;
  // Scored by the median word, so one smudged word doesn't sink a clear name.
  const confidence = medianConfidenceAt(line, start, start + text.length);
  const skip: VendorSkip | null =
    letters < 3 || digits > letters || letters < visible * MIN_LETTER_SHARE ? 'letters'
    : PHONE.test(trimmed) ? 'phone'
    : ADDRESS.test(trimmed) || CITY_LINE.test(trimmed) ? 'address'
    : matchDate(trimmed) ? 'date'
    : trimmed.search(AMOUNT) >= 0 ? 'amount'
    : DETAIL.test(text) ||
        DETAIL_WORD.test(trimmed) ||
        NUMBERED_DETAIL.test(trimmed) ||
        EMAIL.test(trimmed) ||
        trimmed.search(WEBSITE) >= 0
      ? 'detail'
    // An unsure line (a garbled logo) gives way to the next readable one.
    : confidence < DROP_BELOW ? 'confidence'
    : null;
  return { text: text.slice(0, 80), confidence, height: line.height, skip };
}

const compact = (text: string) => text.toUpperCase().replace(/[^A-Z0-9]/g, '');

// "BLUE HERON CAFE" and blueheroncafe.com or blueheron.com: one contains the other,
// and the shorter has at least 6 characters, so "Lunch Menu" and menu.com don't match.
function sameName(a: string, b: string): boolean {
  return Math.min(a.length, b.length) >= 6 && (a.includes(b) || b.includes(a));
}

const medianOf = (values: number[]) => [...values].sort((a, b) => a - b)[(values.length - 1) >> 1] ?? 0;

// The top rows, each with why it was skipped, and the chosen candidate. One candidate
// wins. Of several, a name that matches the store's website wins, then a clearly
// larger line; otherwise the topmost of the largest is a guess, filled and marked.
function vendorRows(lines: Line[]): { rows: VendorRow[]; pick: { row: VendorRow; rule: VendorRule } | null } {
  const rows = lines.slice(0, VENDOR_ROWS).map(vendorRow);
  const candidates = rows.filter((r) => !r.skip);
  if (candidates.length <= 1) return { rows, pick: candidates[0] ? { row: candidates[0], rule: 'only' } : null };
  const sites = lines.flatMap((l) => [...l.text.matchAll(WEBSITE)].map((m) => compact(m[1]!)));
  const site = candidates.find((c) => sites.some((s) => sameName(compact(c.text), s)));
  if (site) return { rows, pick: { row: site, rule: 'website' } };
  const tallest = Math.max(...candidates.map((c) => c.height ?? 0));
  // The tallest and those less than 1.25 times shorter: exactly 1.25 times is clearly larger.
  const tall = candidates.filter((c) => (c.height ?? 0) === tallest || (c.height ?? 0) * LARGER_THAN_OTHERS > tallest);
  const median = medianOf(lines.flatMap((l) => l.height ?? []));
  const rule = tall.length === 1 && tallest >= median * LARGER_THAN_MEDIAN ? 'largest' : 'topmost';
  return { rows, pick: { row: tall[0]!, rule } };
}

function parseVendorFound(lines: Line[]): Found<string> | null {
  const { pick } = vendorRows(lines);
  return pick && { value: pick.row.text, confidence: pick.row.confidence, check: pick.rule === 'topmost' };
}

// For the local OCR benchmark's --vendor-reasons count (scripts/ocr-bench.mjs): every
// line's text and what happened to it as a vendor candidate. The text is receipt
// data: it must never reach logs, errors or the UI.
export function vendorReasons(ocrLines: OcrLine[]): { text: string; reason: string }[] {
  const lines = ocrLines.map(toLine).filter((l) => l.text);
  const { rows, pick } = vendorRows(lines);
  return lines.map((line, i) => {
    const row = rows[i];
    const reason = !row ? 'below-top-rows'
      : row.skip ? `skipped-${row.skip}`
      : row === pick?.row ? `picked-${pick.rule}`
      : `beaten-by-${pick!.rule}`;
    return { text: line.text, reason };
  });
}

export function parseVendor(lines: string[]): string | null {
  return parseVendorFound(lines.map(textLine))?.value ?? null;
}

const METHODS: [PaymentMethod, RegExp][] = [
  ['cash', /\bcash\b/gi],
  ['credit_card', /\bcredit\b/gi],
  ['debit_card', /\bdebit\b/gi],
];
// "AMERICAN EXPRES": some printers cut the brand short.
const BRAND_WORDS = String.raw`visa|master\s?card|mc|amex|american\s+express?|discover`;
const BRANDS: [CardBrand, RegExp][] = [
  ['visa', /\bvisa\b/gi],
  ['mastercard', /\b(master\s?card|mc)\b/gi],
  ['amex', /\b(amex|american\s+express?)\b/gi],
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
type FoundFields = { [K in OcrField]: Found<NonNullable<ReceiptFields[K]>> | null };

// Every field's best value and its confidence, before the final cut-offs (vendor and
// payment already skip words below DROP_BELOW). Exported for the local OCR benchmark
// (scripts/ocr-bench.mjs), which calibrates the cut-offs.
export function findFields(ocrLines: OcrLine[], today: string): FoundFields {
  const lines = ocrLines.map(toLine).filter((l) => l.text);
  return {
    vendor: parseVendorFound(lines),
    receipt_date: parseDateFound(lines, today),
    total_cents: parseTotalFound(lines),
    ...parsePaymentFound(lines),
  };
}

export function parseOcr(ocrLines: OcrLine[], today: string): OcrResult {
  const found = findFields(ocrLines, today);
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

// Today's date in the phone's time zone, as YYYY-MM-DD.
export function localToday(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
