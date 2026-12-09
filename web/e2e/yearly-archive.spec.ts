// "Download yearly archive" builds the ZIP in the browser under the production
// CSP and streams it to a file. The save dialog is replaced by an in-memory
// file, and the bytes are checked in Node with a reader independent of the
// app's writer. Synthetic data only.
import { expect, test } from '@playwright/test';
import { checkSums, parseCsv, readZip } from '../src/test/readZip';
import { APP_ORIGIN, CLIENT, mockSupabase, signIn, SUPABASE_URL } from './support';

let n = 0;
function receipt(fields: Record<string, unknown>) {
  n += 1;
  const id = `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
  return {
    id,
    firm_id: CLIENT.firm_id,
    client_id: CLIENT.id,
    storage_path: `${CLIENT.firm_id}/${CLIENT.id}/${id}.jpg`,
    vendor: 'Sample Store',
    receipt_date: '2025-04-10',
    total_cents: 1000,
    payment_method: 'cash',
    card_last4: null,
    card_brand: null,
    status: 'confirmed',
    created_by: '00000000-0000-4000-8000-000000000001',
    created_at: '2025-04-11T09:00:00Z',
    updated_at: '2025-04-11T09:05:00Z',
    ...fields,
  };
}

type Saved = { name: string | null; chunks: number[][]; closed: boolean; aborted: boolean };

test('saves a checked yearly ZIP of confirmed receipts, without other requests', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Saving needs showSaveFilePicker (Chrome and Edge)');
  const state = await mockSupabase(context);
  const inYear = [
    receipt({ vendor: '=HYPERLINK("http://example.test")', receipt_date: '2025-01-01', total_cents: 1250 }),
    receipt({ vendor: 'Café Olé', receipt_date: '2025-12-31' }),
    receipt({ receipt_date: null, vendor: null, created_at: '2025-08-01T12:00:00Z' }),
  ];
  const leftOut = [
    receipt({ status: 'draft', payment_method: null }),
    receipt({ receipt_date: '2024-12-31' }),
    receipt({ receipt_date: null, created_at: '2026-01-01T00:30:00Z' }),
  ];
  state.receipts.push(...inYear, ...leftOut);
  for (const r of [...inYear, ...leftOut]) state.objects.set(r.storage_path, Buffer.from(`synthetic photo ${r.id}`));

  await context.addInitScript(() => {
    const saved: Saved = { name: null, chunks: [], closed: false, aborted: false };
    Object.assign(window, { __saved: saved });
    window.showSaveFilePicker = async (options) => {
      saved.name = options?.suggestedName ?? null;
      return {
        createWritable: async () => ({
          write: async (bytes: Uint8Array) => void saved.chunks.push(Array.from(bytes)),
          close: async () => void (saved.closed = true),
          abort: async () => void (saved.aborted = true),
        }),
      } as unknown as FileSystemFileHandle;
    };
  });

  await signIn(page);
  await page.getByRole('link', { name: 'Receipts', exact: true }).click();
  const form = page.locator('form', { has: page.getByRole('heading', { name: 'Yearly archive' }) });
  await form.getByLabel('Client').selectOption(CLIENT.id);
  await form.getByLabel('Year').fill('2025');
  await form.getByRole('button', { name: 'Download yearly archive' }).click();
  await expect(form.getByRole('status')).toHaveText('Saved 3 receipts for 2025, including 1 with no date (uploaded in 2025).');

  const saved = await page.evaluate(() => (window as unknown as { __saved: Saved }).__saved);
  expect(saved.name).toBe('receipts-2025-Sample-Client.zip');
  expect(saved).toMatchObject({ closed: true, aborted: false });
  const entries = readZip(new Uint8Array(saved.chunks.flat()));
  expect(entries.map((e) => e.name)).toEqual([
    `receipts/2025-01/2025-01-01_HYPERLINK-http-example-test_12.50_${inYear[0]!.id}.jpg`,
    `receipts/2025-12/2025-12-31_Cafe-Ole_10.00_${inYear[1]!.id}.jpg`,
    `receipts/undated/no-date_no-vendor_10.00_${inYear[2]!.id}.jpg`,
    'index.csv',
    'README.txt',
    'SHA256SUMS',
  ]);
  inYear.forEach((r, i) => expect(Buffer.from(entries[i]!.data).toString()).toBe(`synthetic photo ${r.id}`));
  checkSums(entries);
  const index = parseCsv(new TextDecoder('utf-8', { ignoreBOM: true }).decode(entries[3]!.data).slice(1));
  expect(index.slice(1).map((row) => [row[0], row[2], row[3]])).toEqual([
    [inYear[0]!.id, '2025-01-01', `'=HYPERLINK("http://example.test")`],
    [inYear[1]!.id, '2025-12-31', 'Café Olé'],
    [inYear[2]!.id, '', ''],
  ]);

  expect(state.signedExpiries.every((s) => s <= 300)).toBe(true);
  expect(state.blocked, 'requests to other origins').toEqual([]);
  expect(state.cspViolations, 'CSP violations').toEqual([]);
  const origins = new Set(state.requests.filter((u) => u.startsWith('http')).map((u) => new URL(u).origin));
  expect([...origins].sort()).toEqual([APP_ORIGIN, SUPABASE_URL].sort());
  expect(state.writes, 'the archive writes nothing').toEqual([]);
});

test('browsers without the save-file API get a plain message', async ({ page, context, browserName }) => {
  test.skip(browserName === 'chromium', 'Chromium has showSaveFilePicker');
  await mockSupabase(context);
  await signIn(page);
  await page.getByRole('link', { name: 'Receipts', exact: true }).click();
  const form = page.locator('form', { has: page.getByRole('heading', { name: 'Yearly archive' }) });
  await expect(form.getByRole('button', { name: 'Download yearly archive' })).toBeDisabled();
  await expect(form.getByText('Saving a yearly archive needs Chrome or Edge on a computer.', { exact: false })).toBeVisible();
});
