// Builds one client's yearly archive of confirmed receipts as a ZIP, in the
// browser: the stored photos byte for byte, index.csv, README.txt and
// SHA256SUMS. Nothing is uploaded; the only requests are Supabase reads.
import type { Supabase } from '../lib/supabase';
import type { Receipt } from '../lib/types';
import { signedUrls } from '../receipts/api';
import { csvCell, plainAmount } from './csv';
import { zipWriter, type Sink } from './zip';

export type ArchiveReceipt = Pick<
  Receipt,
  | 'id'
  | 'vendor'
  | 'receipt_date'
  | 'total_cents'
  | 'payment_method'
  | 'card_brand'
  | 'card_last4'
  | 'storage_path'
  | 'created_at'
  | 'updated_at'
>;

const COLUMNS =
  'id, vendor, receipt_date, total_cents, payment_method, card_brand, card_last4, storage_path, created_at, updated_at';

// PostgREST caps a response at max_rows (1000 in supabase/config.toml). Paging
// stops only at an empty page, so a lower hosted cap can't end it early.
export const ARCHIVE_PAGE_SIZE = 1000;
// Signed URLs last 300 s, so they are made a few at a time, just before use:
// five 2 MB photos fit in 300 s even at about 300 kbit/s.
export const SIGN_BATCH = 5;

// Keyset paging on id: a receipt confirmed during the download can't make a
// row skip or repeat, as offset paging could.
async function allPages(
  supabase: Supabase,
  clientId: string,
  narrow: (q: ReturnType<typeof baseQuery>) => ReturnType<typeof baseQuery>,
  signal?: AbortSignal,
): Promise<ArchiveReceipt[]> {
  const rows: ArchiveReceipt[] = [];
  let last: string | null = null;
  for (;;) {
    signal?.throwIfAborted();
    let q = narrow(baseQuery(supabase, clientId));
    if (last !== null) q = q.gt('id', last);
    const { data, error } = await q.order('id').limit(ARCHIVE_PAGE_SIZE);
    if (error) throw new ArchiveError(`Could not load receipts: ${error.message}.`);
    if (data.length === 0) return rows;
    rows.push(...data);
    last = data[data.length - 1]!.id;
  }
}

function baseQuery(supabase: Supabase, clientId: string) {
  return supabase.from('receipts').select(COLUMNS).eq('status', 'confirmed').eq('client_id', clientId);
}

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

// Every confirmed receipt is in exactly one year: its receipt date's year, or,
// with no date, the UTC year it was uploaded (created_at).
// Four-digit years, as Postgres writes dates; the form allows 1 to 9999.
const yyyy = (year: number) => String(year).padStart(4, '0');

export async function yearReceipts(supabase: Supabase, clientId: string, year: number, signal?: AbortSignal) {
  const dated = await allPages(
    supabase,
    clientId,
    (q) => q.gte('receipt_date', `${yyyy(year)}-01-01`).lte('receipt_date', `${yyyy(year)}-12-31`),
    signal,
  );
  const undated = await allPages(
    supabase,
    clientId,
    (q) =>
      q
        .is('receipt_date', null)
        .gte('created_at', `${yyyy(year)}-01-01T00:00:00Z`)
        .lt('created_at', `${yyyy(year + 1)}-01-01T00:00:00Z`),
    signal,
  );
  dated.sort(
    (a, b) => byText(a.receipt_date!, b.receipt_date!) || byText(a.created_at, b.created_at) || byText(a.id, b.id),
  );
  undated.sort((a, b) => byText(a.created_at, b.created_at) || byText(a.id, b.id));
  return { dated, undated };
}

// ASCII letters and digits only, so the name works on every system and unzip tool.
export function slug(text: string | null, fallback: string, max = 40): string {
  const ascii = (text ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/, '');
  return ascii || fallback;
}

export function receiptPath(r: ArchiveReceipt): string {
  const total = r.total_cents === null ? 'no-total' : plainAmount(r.total_cents);
  const name = `${slug(r.vendor, 'no-vendor')}_${total}_${r.id}.jpg`;
  return r.receipt_date
    ? `receipts/${r.receipt_date.slice(0, 7)}/${r.receipt_date}_${name}`
    : `receipts/undated/no-date_${name}`;
}

export function archiveFileName(year: number, clientName: string): string {
  return `receipts-${year}-${slug(clientName, 'client')}.zip`;
}

export type IndexedReceipt = { receipt: ArchiveReceipt; path: string; sha256: string };

export const INDEX_COLUMNS = [
  'receipt_id',
  'client',
  'date',
  'vendor',
  'total',
  'payment_method',
  'card_brand',
  'card_last4',
  'file_path',
  'sha256',
  'created_at',
  'updated_at',
];

// Same escaping as the Download CSV export: BOM, CRLF, every cell quoted.
export function indexCsv(entries: IndexedReceipt[], clientName: string): string {
  const lines = [
    INDEX_COLUMNS,
    ...entries.map(({ receipt: r, path, sha256 }) => [
      r.id,
      clientName,
      r.receipt_date ?? '',
      r.vendor ?? '',
      plainAmount(r.total_cents),
      r.payment_method ?? '',
      r.card_brand ?? '',
      r.card_last4 ?? '',
      path,
      sha256,
      r.created_at,
      r.updated_at,
    ]),
  ];
  return `\uFEFF${lines.map((cells) => cells.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

export type ReadmeInfo = { clientName: string; year: number; dated: number; undated: number; madeAt: Date };

export function readme({ clientName, year, dated, undated, madeAt }: ReadmeInfo): string {
  const lines = [
    `Crinkl yearly receipt archive`,
    `=============================`,
    ``,
    `Client: ${clientName}`,
    `Year: ${year}`,
    `Receipts: ${dated + undated} (${dated} dated in ${year}, ${undated} with no date, uploaded in ${year} UTC)`,
    `Made: ${madeAt.toISOString()} (UTC), in the web browser of the person who downloaded it`,
    ``,
    `WHAT THIS IS`,
    ``,
    `Every receipt of this client for ${year} that was confirmed when this archive was made`,
    `(see Made above), as stored in Crinkl, with an index`,
    `(index.csv) and a checksum for every file (SHA256SUMS). Every confirmed receipt is in`,
    `exactly one yearly archive:`,
    `- a receipt with a date is in the archive for the year of that date;`,
    `- a receipt with no date is in the archive for the year it was uploaded, by the UTC`,
    `  clock (created_at). Its date column in index.csv is empty.`,
    `Drafts (receipts not yet confirmed) are not included.`,
    `Archives can be made for the years 1 to 9999. A receipt dated after the year 9999 (only`,
    `possible through a typing mistake) is in no yearly archive.`,
    ``,
    `This file describes the electronic storage system and its indexing system, as`,
    `Rev. Proc. 97-22 section 4.01(5)(a) and (b) asks taxpayers to keep. It is a`,
    `description only. Whether the firm's records practice meets that revenue procedure`,
    `is for the firm to decide.`,
    ``,
    `THE STORAGE SYSTEM AND HOW IT IS USED (section 4.01(5)(a))`,
    ``,
    `- Firm staff sign in with a password and a time-based one-time code (TOTP). Each`,
    `  firm sees only its own clients and receipts; the database enforces this with`,
    `  row-level security.`,
    `- Staff photograph a paper receipt or choose a photo. Before upload, the browser crops`,
    `  it if staff crop it, converts it to grayscale with stretched contrast, sizes it so`,
    `  the receipt stays readable within the 2 MB storage limit, and re-encodes it as JPEG`,
    `  with every metadata segment (such as camera and location data) removed. Only the`,
    `  processed JPEG is stored; the original photo is never uploaded. This describes the`,
    `  app when this archive was made. A photo stored earlier was processed by the app`,
    `  version in use at the time, which may have used different settings.`,
    `- The photo is stored in a private storage bucket (Supabase Storage, encrypted at`,
    `  rest). The app reads it only through signed links that expire within 5 minutes.`,
    `- Staff check the receipt's details (vendor, date, total, payment method, card brand,`,
    `  last 4 card digits; never a full card number) against the photo, then confirm it.`,
    `- A confirmed receipt is locked: the database refuses any change to its details or`,
    `  its photo, and its deletion, by app users. Database maintenance by the system`,
    `  owner can still change a record (see updated_at below).`,
    `- Each photo in this archive is the stored file exactly as it is, byte for byte.`,
    ``,
    `THE INDEXING SYSTEM (section 4.01(5)(b) and section 4.02)`,
    ``,
    `Each stored receipt has a unique identification number (receipt_id, a UUID). The`,
    `index, index.csv, has one row per receipt with its description and the path of its`,
    `photo in this archive. Photos are filed by month of the receipt date:`,
    `  receipts/YYYY-MM/<date>_<vendor>_<total>_<receipt_id>.jpg`,
    `and receipts with no date in:`,
    `  receipts/undated/no-date_<vendor>_<total>_<receipt_id>.jpg`,
    `The vendor in a file name is shortened to plain letters and digits; index.csv has it`,
    `in full.`,
    ``,
    `INDEX.CSV COLUMNS`,
    ``,
    `UTF-8 with a byte order mark, comma-separated, every value in double quotes. A value`,
    `that starts with = + - @, a tab or a carriage return gets an apostrophe (') in front,`,
    `so spreadsheet apps read it as text, not as a formula.`,
    ``,
    `receipt_id     The receipt's unique identification number.`,
    `client         The client's name in Crinkl.`,
    `date           The date on the receipt (YYYY-MM-DD). Empty when the receipt has no date.`,
    `vendor         The vendor as entered. Empty when not entered.`,
    `total          The receipt total in dollars, like 12.50. Empty when not entered.`,
    `payment_method How it was paid, as a stored code:`,
    `                 cash, credit_card, debit_card, check, other,`,
    `                 unknown (not known; also every receipt confirmed before payment`,
    `                 fields existed, set on 2026-12-01).`,
    `card_brand     The card brand, as a stored code: visa, mastercard, amex (American`,
    `               Express), discover. Empty when not a card or not known.`,
    `card_last4     The last 4 digits of the card. Empty when not a card or not known.`,
    `file_path      Where the photo is in this archive.`,
    `sha256         SHA-256 checksum of the photo, computed when this archive was made.`,
    `created_at     When the receipt was uploaded (database time, with time zone).`,
    `updated_at     When the receipt's record last changed (database time, with time`,
    `               zone). A confirmed receipt is locked, so this is normally when it`,
    `               was confirmed. Exception: two database maintenance changes on`,
    `               2026-12-01 (payment method set to unknown on receipts confirmed`,
    `               before then) and 2026-12-02 (blank vendors set to no vendor) changed`,
    `               some confirmed receipts, and for those updated_at is the time of`,
    `               that change.`,
    ``,
    `HOW TO CHECK THE FILES`,
    ``,
    `SHA256SUMS lists a SHA-256 checksum for every other file in this archive, including`,
    `index.csv and this README.txt. Unzip the archive, open a terminal in the unzipped`,
    `folder, and run:`,
    `  macOS:       shasum -a 256 -c SHA256SUMS`,
    `  Linux:       sha256sum -c SHA256SUMS`,
    `  Windows:     Get-FileHash -Algorithm SHA256 <file>   (in PowerShell, one file at a`,
    `               time; compare with the line for that file in SHA256SUMS)`,
    `Every line should report OK. A file that fails was changed after this archive was`,
    `made. To check the ZIP itself later, record its own checksum when you file it.`,
    ``,
    `This archive is not encrypted. Keep it somewhere safe.`,
  ];
  return `${lines.join('\r\n')}\r\n`;
}

export function sha256Sums(files: { path: string; sha256: string }[]): string {
  return files.map((f) => `${f.sha256}  ${f.path}\n`).join('');
}

export async function sha256Hex(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
}

// The stored file exactly as it is: no decode, no re-encode.
async function fetchPhoto(url: string, signal?: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
  const response = await fetch(url, { credentials: 'omit', cache: 'no-store', signal });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

export type ArchiveDeps = {
  supabase: Supabase;
  client: { id: string; name: string };
  year: number;
  sink: Sink;
  now?: Date;
  signal?: AbortSignal;
  onProgress?: (done: number, total: number) => void;
  fetchBytes?: (url: string, signal?: AbortSignal) => Promise<Uint8Array<ArrayBuffer>>;
};

export class ArchiveError extends Error {}

// Writes the whole archive to the sink, or throws. The caller discards the
// sink's output on a throw, so a partial archive is never kept.
export async function writeYearlyArchive({
  supabase,
  client,
  year,
  sink,
  now = new Date(),
  signal,
  onProgress,
  fetchBytes = fetchPhoto,
}: ArchiveDeps): Promise<{ dated: number; undated: number }> {
  const { dated, undated } = await yearReceipts(supabase, client.id, year, signal);
  const receipts = [...dated, ...undated];
  const zip = zipWriter(sink, now);
  const encoder = new TextEncoder();
  const entries: IndexedReceipt[] = [];
  onProgress?.(0, receipts.length);

  for (let start = 0; start < receipts.length; start += SIGN_BATCH) {
    const batch = receipts.slice(start, start + SIGN_BATCH);
    signal?.throwIfAborted();
    const urls = await signedUrls(
      supabase,
      batch.map((r) => r.storage_path),
    );
    for (const [i, receipt] of batch.entries()) {
      signal?.throwIfAborted();
      const n = start + i + 1;
      const url = urls.get(receipt.storage_path);
      let bytes: Uint8Array<ArrayBuffer>;
      try {
        if (!url) throw new Error('no signed URL');
        bytes = await fetchBytes(url, signal);
      } catch (e) {
        signal?.throwIfAborted();
        throw new ArchiveError(`Could not get photo ${n} of ${receipts.length}.`, { cause: e });
      }
      const path = receiptPath(receipt);
      await zip.add(path, bytes);
      entries.push({ receipt, path, sha256: await sha256Hex(bytes) });
      onProgress?.(n, receipts.length);
    }
  }

  signal?.throwIfAborted();
  const index = encoder.encode(indexCsv(entries, client.name));
  const about = encoder.encode(
    readme({ clientName: client.name, year, dated: dated.length, undated: undated.length, madeAt: now }),
  );
  await zip.add('index.csv', index);
  await zip.add('README.txt', about);
  const sums = [
    ...entries.map(({ path, sha256 }) => ({ path, sha256 })),
    { path: 'index.csv', sha256: await sha256Hex(index) },
    { path: 'README.txt', sha256: await sha256Hex(about) },
  ];
  await zip.add('SHA256SUMS', encoder.encode(sha256Sums(sums)));
  signal?.throwIfAborted();
  await zip.finish();
  return { dated: dated.length, undated: undated.length };
}
