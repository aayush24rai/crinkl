import { describe, expect, test } from 'vitest';
import { CLIENT_ID, FIRM_ID, fakeSupabase, type Op, type Result } from '../test/fakeSupabase';
import { checkSums, concat, parseCsv, readZip, sha256 } from '../test/readZip';
import {
  ARCHIVE_PAGE_SIZE,
  archiveFileName,
  ArchiveError,
  INDEX_COLUMNS,
  receiptPath,
  slug,
  writeYearlyArchive,
  type ArchiveReceipt,
} from './buildArchive';

type Row = ArchiveReceipt & { status: string; client_id: string };

let next = 0;
function row(fields: Partial<Row> = {}): Row {
  next += 1;
  const id = `00000000-0000-4000-8000-${String(next).padStart(12, '0')}`;
  return {
    id,
    client_id: CLIENT_ID,
    status: 'confirmed',
    vendor: 'Sample Store',
    receipt_date: '2025-06-15',
    total_cents: 1250,
    payment_method: 'cash',
    card_brand: null,
    card_last4: null,
    storage_path: `${FIRM_ID}/${CLIENT_ID}/${id}.jpg`,
    created_at: '2025-06-16T10:00:00+00:00',
    updated_at: '2025-06-16T10:05:00+00:00',
    ...fields,
  };
}

// Answers a receipts query the way PostgREST would, from the recorded ops.
// `cap` stands in for a hosted max-rows setting lower than the page size.
function answer(rows: Row[], ops: Op[], cap = Infinity): Result {
  let out = rows.slice();
  for (const { op, args } of ops) {
    const [column, value] = args as [keyof Row, string | null];
    if (op === 'eq') out = out.filter((r) => r[column] === value);
    if (op === 'is') out = out.filter((r) => r[column] === value);
    if (op === 'gt') out = out.filter((r) => String(r[column]) > String(value));
    if (op === 'gte') out = out.filter((r) => r[column] !== null && String(r[column]) >= String(value));
    if (op === 'lte') out = out.filter((r) => r[column] !== null && String(r[column]) <= String(value));
    if (op === 'lt') out = out.filter((r) => r[column] !== null && String(r[column]) < String(value));
    if (op === 'order') out.sort((a, b) => (a.id < b.id ? -1 : 1));
  }
  const limit = ops.find((o) => o.op === 'limit')?.args[0] as number;
  return { data: out.slice(0, Math.min(limit, cap)), error: null };
}

function setup(rows: Row[], { cap = Infinity, missing = new Set<string>() } = {}) {
  const fake = fakeSupabase({}, { receipts: (ops) => answer(rows, ops, cap) });
  const photos = new Map(rows.map((r) => [r.storage_path, new TextEncoder().encode(`photo of ${r.id}`)]));
  const fetched: string[] = [];
  const chunks: Uint8Array[] = [];
  const deps = {
    supabase: fake.client,
    client: { id: CLIENT_ID, name: 'Sample Client' },
    year: 2025,
    sink: { write: async (b: Uint8Array<ArrayBuffer>) => void chunks.push(b.slice()) },
    now: new Date('2026-12-03T12:00:00Z'),
    fetchBytes: async (url: string) => {
      fetched.push(url);
      const path = url.replace('https://fake.supabase.test/signed/', '');
      const bytes = photos.get(path);
      if (!bytes || missing.has(path)) throw new Error('HTTP 404');
      return bytes;
    },
  };
  const zip = () => readZip(concat(chunks));
  return { fake, deps, photos, fetched, chunks, zip };
}

const text = (data: Uint8Array) => new TextDecoder('utf-8', { ignoreBOM: true }).decode(data);

describe('file names', () => {
  test('slug keeps ASCII letters and digits only', () => {
    expect(slug('Café Olé', 'x')).toBe('Cafe-Ole');
    expect(slug('../etc/passwd', 'x')).toBe('etc-passwd');
    expect(slug('=HYPERLINK("a")', 'x')).toBe('HYPERLINK-a');
    expect(slug('東京', 'no-vendor')).toBe('no-vendor');
    expect(slug(null, 'no-vendor')).toBe('no-vendor');
    expect(slug('a'.repeat(39) + ' b', 'x')).toBe('a'.repeat(39));
    expect(slug('x'.repeat(60), 'x')).toHaveLength(40);
  });

  test('receipt paths by month, and undated in their own folder', () => {
    const r = row({ vendor: 'Café/Bar', total_cents: 5, receipt_date: '2025-03-04' });
    expect(receiptPath(r)).toBe(`receipts/2025-03/2025-03-04_Cafe-Bar_0.05_${r.id}.jpg`);
    const u = row({ vendor: null, total_cents: null, receipt_date: null });
    expect(receiptPath(u)).toBe(`receipts/undated/no-date_no-vendor_no-total_${u.id}.jpg`);
  });

  test('the ZIP name has the year and the client-name slug', () => {
    expect(archiveFileName(2025, 'Müller & Sons, LLC')).toBe('receipts-2025-Muller-Sons-LLC.zip');
    expect(archiveFileName(2025, '東京')).toBe('receipts-2025-client.zip');
  });
});

describe('writeYearlyArchive', () => {
  test('writes photos, index, README and checksums that all check out', async () => {
    const card = row({
      vendor: '=HYPERLINK("http://example.test")',
      receipt_date: '2025-02-01',
      total_cents: 123456789,
      payment_method: 'credit_card',
      card_brand: 'amex',
      card_last4: '1005',
    });
    const accented = row({ vendor: 'Café Olé', receipt_date: '2025-12-31', total_cents: 0 });
    const undated = row({ vendor: null, receipt_date: null, total_cents: null, created_at: '2025-03-01T08:00:00+00:00' });
    const t = setup([accented, undated, card]);
    t.deps.client.name = '-Client, "Quoted"';
    const counts = await writeYearlyArchive(t.deps);
    expect(counts).toEqual({ dated: 2, undated: 1 });

    const entries = t.zip();
    expect(entries.map((e) => e.name)).toEqual([
      `receipts/2025-02/2025-02-01_HYPERLINK-http-example-test_1234567.89_${card.id}.jpg`,
      `receipts/2025-12/2025-12-31_Cafe-Ole_0.00_${accented.id}.jpg`,
      `receipts/undated/no-date_no-vendor_no-total_${undated.id}.jpg`,
      'index.csv',
      'README.txt',
      'SHA256SUMS',
    ]);
    // Photos are the stored bytes, unchanged.
    for (const [i, r] of [card, accented, undated].entries()) {
      expect(text(entries[i]!.data)).toBe(text(t.photos.get(r.storage_path)!));
    }
    checkSums(entries);

    const csv = text(entries[3]!.data);
    expect(csv.startsWith('﻿')).toBe(true);
    const [header, ...lines] = parseCsv(csv.slice(1));
    expect(header).toEqual(INDEX_COLUMNS);
    expect(lines).toEqual([
      [
        card.id,
        `'-Client, "Quoted"`,
        '2025-02-01',
        `'=HYPERLINK("http://example.test")`,
        '1234567.89',
        'credit_card',
        'amex',
        '1005',
        entries[0]!.name,
        sha256(entries[0]!.data),
        card.created_at,
        card.updated_at,
      ],
      [
        accented.id,
        `'-Client, "Quoted"`,
        '2025-12-31',
        'Café Olé',
        '0.00',
        'cash',
        '',
        '',
        entries[1]!.name,
        sha256(entries[1]!.data),
        accented.created_at,
        accented.updated_at,
      ],
      [
        undated.id,
        `'-Client, "Quoted"`,
        '',
        '',
        '',
        'cash',
        '',
        '',
        entries[2]!.name,
        sha256(entries[2]!.data),
        undated.created_at,
        undated.updated_at,
      ],
    ]);

    const about = text(entries[4]!.data);
    expect(about).toContain('Client: -Client, "Quoted"');
    expect(about).toContain('Year: 2025');
    expect(about).toContain('Receipts: 3 (2 dated in 2025, 1 with no date, uploaded in 2025 UTC)');
    expect(about).toContain('Rev. Proc. 97-22 section 4.01(5)');
    expect(about).toContain('shasum -a 256 -c SHA256SUMS');
    for (const column of INDEX_COLUMNS) expect(about).toMatch(new RegExp(`^${column} `, 'm'));
    expect(about).not.toMatch(/confirmed_at/);
  });

  test('queries ask for confirmed receipts of the client in the year, dated and undated', async () => {
    const t = setup([]);
    await writeYearlyArchive(t.deps);
    const [dated, undated] = t.fake.queries.filter((q) => q.table === 'receipts').map((q) => q.ops);
    for (const ops of [dated!, undated!]) {
      expect(ops.filter((o) => o.op === 'eq' && o.args[0] === 'status')).toEqual([
        { op: 'eq', args: ['status', 'confirmed'] },
      ]);
      expect(ops).toContainEqual({ op: 'eq', args: ['client_id', CLIENT_ID] });
      expect(ops).toContainEqual({ op: 'order', args: ['id'] });
      expect(ops).toContainEqual({ op: 'limit', args: [ARCHIVE_PAGE_SIZE] });
    }
    expect(dated).toContainEqual({ op: 'gte', args: ['receipt_date', '2025-01-01'] });
    expect(dated).toContainEqual({ op: 'lte', args: ['receipt_date', '2025-12-31'] });
    expect(undated).toContainEqual({ op: 'is', args: ['receipt_date', null] });
    expect(undated).toContainEqual({ op: 'gte', args: ['created_at', '2025-01-01T00:00:00Z'] });
    expect(undated).toContainEqual({ op: 'lt', args: ['created_at', '2026-01-01T00:00:00Z'] });
  });

  test('every confirmed receipt lands in exactly one year', async () => {
    const lastDay = row({ receipt_date: '2025-12-31', created_at: '2026-01-02T00:00:00+00:00' });
    const newYearUpload = row({ receipt_date: null, created_at: '2026-01-01T00:30:00+00:00' });
    const lateUpload = row({ receipt_date: null, created_at: '2025-12-31T23:59:59.999+00:00' });
    const draft = row({ status: 'draft' });
    const otherClient = row({ client_id: '00000000-0000-4000-8000-0000000000c2' });
    const all = [lastDay, newYearUpload, lateUpload, draft, otherClient];
    const ids = async (year: number) => {
      const t = setup(all);
      await writeYearlyArchive({ ...t.deps, year });
      return parseCsv(text(t.zip()[t.zip().length - 3]!.data).slice(1))
        .slice(1)
        .map((l) => l[0]);
    };
    expect(await ids(2025)).toEqual([lastDay.id, lateUpload.id]);
    expect(await ids(2026)).toEqual([newYearUpload.id]);
  });

  test('pages by id until an empty page, even after a short one', async () => {
    const rows = Array.from({ length: 1003 }, () => row());
    const t = setup(rows, { cap: 400 });
    await writeYearlyArchive(t.deps);
    const dated = t.fake.queries.filter((q) => q.table === 'receipts' && !q.ops.some((o) => o.op === 'is'));
    expect(dated.map((q) => q.ops.find((o) => o.op === 'gt')?.args[1] ?? null)).toEqual([
      null,
      rows[399]!.id,
      rows[799]!.id,
      rows[1002]!.id,
    ]);
    expect(t.zip()).toHaveLength(1003 + 3);
  });

  test('pages of the full size are followed by the next page', async () => {
    const rows = Array.from({ length: 1003 }, () => row());
    const t = setup(rows);
    await writeYearlyArchive(t.deps);
    const dated = t.fake.queries.filter((q) => q.table === 'receipts' && !q.ops.some((o) => o.op === 'is'));
    expect(dated.map((q) => q.ops.find((o) => o.op === 'gt')?.args[1] ?? null)).toEqual([
      null,
      rows[999]!.id,
      rows[1002]!.id,
    ]);
    expect(t.zip()).toHaveLength(1003 + 3);
  });

  test('year bounds use four-digit years', async () => {
    const t = setup([]);
    await writeYearlyArchive({ ...t.deps, year: 999 });
    const [dated, undated] = t.fake.queries.filter((q) => q.table === 'receipts').map((q) => q.ops);
    expect(dated).toContainEqual({ op: 'gte', args: ['receipt_date', '0999-01-01'] });
    expect(undated).toContainEqual({ op: 'lt', args: ['created_at', '1000-01-01T00:00:00Z'] });
  });

  test('signs at most 5 photos at a time, for 300 s or less', async () => {
    const t = setup(Array.from({ length: 12 }, () => row()));
    await writeYearlyArchive(t.deps);
    expect(t.fake.storage.createSignedUrls.mock.calls.map(([paths, seconds]) => [paths.length, seconds])).toEqual([
      [5, 300],
      [5, 300],
      [2, 300],
    ]);
    expect(t.fake.storage.getPublicUrl).not.toHaveBeenCalled();
  });

  test('a photo that fails to download stops the archive, with no receipt data in the message', async () => {
    const rows = [row({ vendor: 'Secret Vendor', total_cents: 4242 }), row()];
    const t = setup(rows, { missing: new Set([rows[1]!.storage_path]) });
    const error = await writeYearlyArchive(t.deps).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ArchiveError);
    expect((error as Error).message).toBe('Could not get photo 2 of 2.');
    expect(t.fetched).toHaveLength(2);
  });

  test('a load error stops the archive before any photo', async () => {
    const t = setup([row()]);
    const fake = fakeSupabase({}, { receipts: () => ({ data: null, error: { message: 'permission denied' } }) });
    const error = await writeYearlyArchive({ ...t.deps, supabase: fake.client }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ArchiveError);
    expect((error as Error).message).toBe('Could not load receipts: permission denied.');
    expect(t.chunks).toHaveLength(0);
  });

  test('an abort stops before the next photo', async () => {
    const t = setup([row(), row(), row()]);
    const abort = new AbortController();
    const error = await writeYearlyArchive({
      ...t.deps,
      signal: abort.signal,
      onProgress: (n) => n === 1 && abort.abort(),
    }).catch((e: unknown) => e);
    expect((error as Error).name).toBe('AbortError');
    expect(t.fetched).toHaveLength(1);
  });

  test('an abort after the last photo writes no index, README or checksums', async () => {
    const t = setup([row()]);
    const abort = new AbortController();
    const error = await writeYearlyArchive({
      ...t.deps,
      signal: abort.signal,
      onProgress: (n) => n === 1 && abort.abort(),
    }).catch((e: unknown) => e);
    expect((error as Error).name).toBe('AbortError');
    expect(t.chunks).toHaveLength(2); // the photo's header and bytes only
  });

  test('an abort before loading queries nothing', async () => {
    const t = setup([row()]);
    const abort = new AbortController();
    abort.abort();
    await expect(writeYearlyArchive({ ...t.deps, signal: abort.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(t.fake.queries).toHaveLength(0);
  });
});
