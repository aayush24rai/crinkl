// The archive's "Download CSV" builds the file in the browser under the production
// CSP: confirmed receipts only, formula-like text escaped, and no request to any
// origin but the app and Supabase. Synthetic data only.
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { APP_ORIGIN, CLIENT, mockSupabase, signIn, SUPABASE_URL } from './support';

function receipt(id: string, fields: Record<string, unknown>) {
  return {
    id,
    firm_id: CLIENT.firm_id,
    client_id: CLIENT.id,
    storage_path: `${CLIENT.firm_id}/${CLIENT.id}/${id}.jpg`,
    vendor: null,
    receipt_date: null,
    total_cents: null,
    payment_method: null,
    card_last4: null,
    card_brand: null,
    status: 'draft',
    created_by: '00000000-0000-4000-8000-000000000001',
    created_at: '2026-11-20T00:00:00Z',
    updated_at: '2026-11-20T00:00:00Z',
    ...fields,
  };
}

test('Download CSV saves confirmed receipts, escaped, without other requests', async ({ page, context }) => {
  const state = await mockSupabase(context);
  state.receipts.push(
    receipt('00000000-0000-4000-8000-0000000000a1', {
      status: 'confirmed',
      vendor: '=HYPERLINK("http://example.test","Click")',
      receipt_date: '2026-11-20',
      total_cents: 1250,
      payment_method: 'credit_card',
      card_brand: 'visa',
      card_last4: '4242',
    }),
    receipt('00000000-0000-4000-8000-0000000000a2', { vendor: 'Draft Store', total_cents: 500 }),
  );

  await signIn(page);
  await page.getByRole('link', { name: 'Receipts', exact: true }).click();
  await expect(page.getByText('Draft Store')).toBeVisible();

  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download CSV' }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/^receipts-\d{4}-\d{2}-\d{2}\.csv$/);
  const text = readFileSync(await download.path(), 'utf8');
  expect(text).toBe(
    '\uFEFF"Client","Date","Vendor","Total","Payment method","Card brand","Card last 4"\r\n' +
      `"Sample Client","2026-11-20","'=HYPERLINK(""http://example.test"",""Click"")","12.50","Credit card","Visa","4242"\r\n`,
  );

  expect(state.blocked, 'requests to other origins').toEqual([]);
  expect(state.cspViolations, 'CSP violations').toEqual([]);
  const origins = new Set(state.requests.filter((u) => u.startsWith('http')).map((u) => new URL(u).origin));
  expect([...origins].sort()).toEqual([APP_ORIGIN, SUPABASE_URL].sort());
  expect(state.writes, 'the export writes nothing').toEqual([]);
});
