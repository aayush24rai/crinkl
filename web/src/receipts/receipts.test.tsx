import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { CapturePage, DETECT_TIMEOUT_MS, type CaptureServices } from '../capture/CapturePage';
import { CHECK_FAILED_MESSAGE } from '../lib/errors';
import { SIGNED_URL_SECONDS } from '../lib/supabase';
import type { Receipt, ReceiptFields } from '../lib/types';
import type { OcrResult } from '../ocr/parse';
import { HEIC_UNAVAILABLE, stopHeic } from '../photo/heic';
import { addMargin, OCR_MARGIN, STORED_MARGIN } from '../photo/math';
import { PhotoRejected } from '../photo/process';
import { CLIENT_ID, draftReceipt, FIRM_ID, fakeSupabase, type Op } from '../test/fakeSupabase';
import { renderWith } from '../test/render';
import {
  captureReceipt,
  CHANGED_ELSEWHERE_MESSAGE,
  deleteDraft,
  saveDraft,
  signedUrl,
  signedUrls,
  storagePath,
} from './api';
import { cardHint, rememberCardHint } from './cardHints';
import { checkMarks, rememberCheckMarks } from './checkMarks';

vi.mock('../photo/heic', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../photo/heic')>()),
  stopHeic: vi.fn(),
}));

afterEach(cleanup);
beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:http://localhost/preview');
  URL.revokeObjectURL = vi.fn();
});

const jpeg = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: 'image/jpeg' });
// Synthetic values only.
const fields: ReceiptFields = {
  vendor: 'Sample Hardware',
  receipt_date: '2026-11-20',
  total_cents: 1234,
  payment_method: 'credit_card',
  card_brand: 'visa',
  card_last4: '1234',
};
const read = (f: ReceiptFields, check: OcrResult['check'] = []) => async (): Promise<OcrResult> => ({ fields: f, check });
const PHOTO_CHECK = 'The photo shows the whole receipt and every number is readable.';
const isWrite = (ops: Op[], op: string) => ops.some((o) => o.op === op);

describe('captureReceipt (upload order)', () => {
  test('process → insert draft → upload without upsert → save OCR fields', async () => {
    const fake = fakeSupabase();
    const result = await captureReceipt(
      { supabase: fake.client, prepare: async () => jpeg, ocr: read(fields) },
      FIRM_ID,
      CLIENT_ID,
    );
    expect(fake.log).toEqual(['db:receipts:insert', 'storage:upload', 'db:receipts:update']);
    const insert = fake.queries[0]!.ops.find((o) => o.op === 'insert')!.args[0] as Record<string, string>;
    expect(insert).toMatchObject({ firm_id: FIRM_ID, client_id: CLIENT_ID, status: 'draft' });
    expect(insert.storage_path).toBe(storagePath(FIRM_ID, CLIENT_ID, result.receiptId));
    const [path, body, opts] = fake.storage.upload.mock.calls[0]!;
    expect(path).toBe(insert.storage_path);
    expect(body).toBe(jpeg);
    expect(opts).toEqual({ upsert: false, contentType: 'image/jpeg' });
    expect(fake.queries[1]!.ops.find((o) => o.op === 'update')!.args[0]).toEqual(fields);
    expect(result.prefilled).toBe(true);
  });

  test('OCR reads after the upload, and the upload is still the processed JPEG', async () => {
    const fake = fakeSupabase();
    const ocr = vi.fn(async () => {
      fake.log.push('ocr');
      return { fields, check: [] };
    });
    await captureReceipt({ supabase: fake.client, prepare: async () => jpeg, ocr }, FIRM_ID, CLIENT_ID);
    expect(fake.log).toEqual(['db:receipts:insert', 'storage:upload', 'ocr', 'db:receipts:update']);
    expect(fake.storage.upload.mock.calls[0]![1]).toBe(jpeg);
    expect(ocr).toHaveBeenCalledWith();
  });

  test('check marks are kept for prefilled fields only, after the prefill saves', async () => {
    const fake = fakeSupabase();
    const result = await captureReceipt(
      {
        supabase: fake.client,
        prepare: async () => jpeg,
        ocr: read({ ...fields, vendor: null }, ['vendor', 'total_cents']),
      },
      FIRM_ID,
      CLIENT_ID,
    );
    expect(checkMarks(result.receiptId)).toEqual(['total_cents']);
  });

  test('card fields that are neither saved nor kept as a hint get no check marks', async () => {
    const fake = fakeSupabase();
    const result = await captureReceipt(
      {
        supabase: fake.client,
        prepare: async () => jpeg,
        ocr: read({ ...fields, payment_method: 'cash' }, ['card_brand', 'card_last4', 'total_cents']),
      },
      FIRM_ID,
      CLIENT_ID,
    );
    expect(checkMarks(result.receiptId)).toEqual(['total_cents']);
  });

  test('a failed prefill update keeps no check marks', async () => {
    const fake = fakeSupabase({}, {
      receipts: (ops) => (isWrite(ops, 'update') ? { data: null, error: { message: 'denied' } } : { data: null, error: null }),
    });
    const result = await captureReceipt(
      { supabase: fake.client, prepare: async () => jpeg, ocr: read(fields, ['total_cents']) },
      FIRM_ID,
      CLIENT_ID,
    );
    expect(result.prefilled).toBe(false);
    expect(checkMarks(result.receiptId)).toEqual([]);
  });

  test('a photo that fails processing writes nothing', async () => {
    const fake = fakeSupabase();
    await expect(
      captureReceipt(
        {
          supabase: fake.client,
          prepare: async () => {
            throw new PhotoRejected('unreadable');
          },
          ocr: read(fields),
        },
        FIRM_ID,
        CLIENT_ID,
      ),
    ).rejects.toThrow('unreadable');
    expect(fake.log).toEqual([]);
  });

  function failingUpload(receipts?: () => { data: unknown; error: null }) {
    const fake = fakeSupabase({}, receipts ? { receipts } : {});
    fake.storage.upload.mockImplementationOnce(async () => {
      fake.log.push('storage:upload');
      return { data: null, error: { message: 'network error' } };
    });
    return fake;
  }
  const capture = (fake: ReturnType<typeof fakeSupabase>) =>
    captureReceipt({ supabase: fake.client, prepare: async () => jpeg, ocr: read(fields) }, FIRM_ID, CLIENT_ID);

  test('a failed upload removes the photo, then deletes the row', async () => {
    const fake = failingUpload(() => ({ data: [{ id: 'deleted' }], error: null }));
    await expect(capture(fake)).rejects.toThrow('The photo did not upload: network error');
    expect(fake.log).toEqual(['db:receipts:insert', 'storage:upload', 'storage:remove', 'db:receipts:delete']);
  });

  test('a failed cleanup says a draft was left behind', async () => {
    const blockedDelete = failingUpload(() => ({ data: [], error: null })); // RLS: zero rows
    await expect(capture(blockedDelete)).rejects.toThrow('unfinished draft was left behind');

    const failedRemove = failingUpload();
    failedRemove.storage.remove.mockImplementationOnce(async () => ({ data: null, error: { message: 'denied' } }));
    await expect(capture(failedRemove)).rejects.toThrow('unfinished draft was left behind');
    expect(failedRemove.log).not.toContain('db:receipts:delete');
  });

  test('an OCR failure keeps the draft with empty fields', async () => {
    const fake = fakeSupabase();
    const result = await captureReceipt(
      {
        supabase: fake.client,
        prepare: async () => jpeg,
        ocr: async () => {
          throw new Error('ocr');
        },
      },
      FIRM_ID,
      CLIENT_ID,
    );
    expect(result.prefilled).toBe(false);
    expect(fake.log).toEqual(['db:receipts:insert', 'storage:upload']);
  });

  test('without a card method, the brand and last 4 are kept as a hint, not saved', async () => {
    const fake = fakeSupabase();
    const ocrFields: ReceiptFields = { ...fields, payment_method: null, card_brand: 'amex', card_last4: '9876' };
    const result = await captureReceipt(
      { supabase: fake.client, prepare: async () => jpeg, ocr: read(ocrFields) },
      FIRM_ID,
      CLIENT_ID,
    );
    const update = fake.queries[1]!.ops.find((o) => o.op === 'update')!.args[0];
    expect(update).toEqual({ vendor: 'Sample Hardware', receipt_date: '2026-11-20', total_cents: 1234, payment_method: null });
    expect(cardHint(result.receiptId)).toEqual({ card_brand: 'amex', card_last4: '9876' });
    expect(result.prefilled).toBe(true);
  });

  test('with a cash method, card details are neither saved nor kept as a hint', async () => {
    const fake = fakeSupabase();
    const result = await captureReceipt(
      { supabase: fake.client, prepare: async () => jpeg, ocr: read({ ...fields, payment_method: 'cash' }) },
      FIRM_ID,
      CLIENT_ID,
    );
    const update = fake.queries[1]!.ops.find((o) => o.op === 'update')!.args[0];
    expect(update).toMatchObject({ payment_method: 'cash' });
    expect(update).not.toHaveProperty('card_last4');
    expect(update).not.toHaveProperty('card_brand');
    expect(cardHint(result.receiptId)).toBeNull();
  });
});

describe('deleteDraft', () => {
  test('removes the photo before the row, and only deletes drafts', async () => {
    const r = draftReceipt();
    const fake = fakeSupabase({}, { receipts: () => ({ data: [{ id: r.id }], error: null }) });
    await deleteDraft(fake.client, r);
    expect(fake.log).toEqual(['storage:remove', 'db:receipts:delete']);
    expect(fake.storage.remove).toHaveBeenCalledWith([r.storage_path]);
    expect(fake.queries[0]!.ops).toContainEqual({ op: 'eq', args: ['status', 'draft'] });
  });
});

describe('signed URLs', () => {
  test('expire in 300 seconds or less; no public URLs', async () => {
    expect(SIGNED_URL_SECONDS).toBeLessThanOrEqual(300);
    const fake = fakeSupabase();
    await signedUrl(fake.client, 'a/b/c.jpg');
    await signedUrls(fake.client, ['a/b/c.jpg', 'a/b/d.jpg']);
    expect(fake.storage.createSignedUrl.mock.calls[0]![1]).toBeLessThanOrEqual(300);
    expect(fake.storage.createSignedUrls.mock.calls[0]![1]).toBeLessThanOrEqual(300);
    expect(fake.storage.getPublicUrl).not.toHaveBeenCalled();
  });
});

describe('review page', () => {
  test('a confirmed receipt has no edit, confirm or delete controls', async () => {
    const r = draftReceipt({ status: 'confirmed' });
    const fake = fakeSupabase({}, {
      receipts: () => ({ data: r, error: null }),
      clients: () => ({ data: { name: 'Sample Client' }, error: null }),
    });
    renderWith(fake, `/receipts/${r.id}`);
    expect(await screen.findByText(/Confirmed\. It can't be changed/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Confirm|Save|Delete/ })).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(fake.storage.createSignedUrl.mock.calls[0]![1]).toBeLessThanOrEqual(300);
  });

  test('a draft whose photo is missing offers only Delete', async () => {
    const r = draftReceipt();
    const fake = fakeSupabase({}, {
      receipts: () => ({ data: r, error: null }),
      clients: () => ({ data: { name: 'Sample Client' }, error: null }),
    });
    fake.storage.createSignedUrl.mockImplementation(async () => ({ data: null, error: { message: 'Object not found' } }));
    renderWith(fake, `/receipts/${r.id}`);
    expect(await screen.findByText('The photo for this receipt is missing.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Confirm|Save/ })).toBeNull();
    expect(screen.queryByLabelText(PHOTO_CHECK)).toBeNull();
  });

  test('confirm saves the fields and the confirmed status in one update', async () => {
    const r = draftReceipt(fields);
    let confirmed = false;
    const fake = fakeSupabase({}, {
      receipts: (ops) => {
        if (isWrite(ops, 'update')) {
          confirmed = true;
          return { data: [{ ...r, status: 'confirmed' }], error: null };
        }
        return { data: r, error: null };
      },
      clients: () => ({ data: { name: 'Sample Client' }, error: null }),
    });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderWith(fake, `/receipts/${r.id}`);
    fireEvent.click(await screen.findByLabelText(PHOTO_CHECK));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByText(/Confirmed\. It can't be changed/)).toBeTruthy();
    expect(confirmed).toBe(true);
    const update = fake.queries.find((q) => isWrite(q.ops, 'update'))!;
    expect(update.ops.find((o) => o.op === 'update')!.args[0]).toEqual({ ...fields, status: 'confirmed' });
  });

  // A draft review page whose update answers with the row it was sent.
  function reviewDraft(overrides: Partial<Receipt> = {}) {
    const r = draftReceipt(overrides);
    const fake = fakeSupabase({}, {
      receipts: (ops) => {
        const update = ops.find((o) => o.op === 'update');
        if (update) return { data: [{ ...r, ...(update.args[0] as object) }], error: null };
        return { data: r, error: null };
      },
      clients: () => ({ data: { name: 'Sample Client' }, error: null }),
    });
    renderWith(fake, `/receipts/${r.id}`);
    const sent = () => fake.queries.find((q) => isWrite(q.ops, 'update'))?.ops.find((o) => o.op === 'update')!.args[0];
    return { fake, r, sent };
  }

  // Types a vendor and saves the draft for later.
  async function saveVendor(value: string) {
    fireEvent.change(await screen.findByLabelText('Vendor'), { target: { value } });
    fireEvent.click(screen.getByRole('button', { name: 'Save for later' }));
  }

  test('the vendor input allows at most 200 characters', async () => {
    reviewDraft();
    expect(((await screen.findByLabelText('Vendor')) as HTMLInputElement).maxLength).toBe(200);
  });

  test('the vendor is trimmed before saving', async () => {
    const { sent } = reviewDraft();
    await saveVendor('  Sample Hardware  ');
    await waitFor(() => expect(sent()).toMatchObject({ vendor: 'Sample Hardware' }));
  });

  test.each(['', '   '])('a blank vendor (%j) is saved as null, never an empty string', async (value) => {
    const { sent } = reviewDraft();
    await saveVendor(value);
    await waitFor(() => expect(sent()).toMatchObject({ vendor: null }));
  });

  test('a draft loaded with an empty vendor is saved back as null', async () => {
    const { sent } = reviewDraft({ vendor: '' });
    fireEvent.click(await screen.findByRole('button', { name: 'Save for later' }));
    await waitFor(() => expect(sent()).toMatchObject({ vendor: null }));
  });

  // A draft review page whose update fails with the given error.
  function failingDraft(error: { message: string; code: string; details?: string }) {
    const r = draftReceipt();
    const fake = fakeSupabase({}, {
      receipts: (ops) => (isWrite(ops, 'update') ? { data: null, error } : { data: r, error: null }),
      clients: () => ({ data: { name: 'Sample Client' }, error: null }),
    });
    renderWith(fake, `/receipts/${r.id}`);
  }

  test('a check-constraint failure shows a plain message, without the vendor or the database error', async () => {
    const typed = 'Sample Typed Store';
    failingDraft({
      message: 'new row for relation "receipts" violates check constraint "receipts_vendor_length_check"',
      // PostgREST puts the failing row, with the typed value, in details.
      details: `Failing row contains (${typed}).`,
      code: '23514',
    });
    await saveVendor(typed);
    expect(await screen.findByText(CHECK_FAILED_MESSAGE)).toBeTruthy();
    expect(document.body.textContent).not.toContain(typed);
    expect(document.body.textContent).not.toContain('Failing row');
    expect(document.body.textContent).not.toContain('violates');
  });

  test('other save failures keep the database message', async () => {
    failingDraft({ message: 'permission denied', code: '42501' });
    await saveVendor('Sample Store');
    expect(await screen.findByText('Could not save: permission denied')).toBeTruthy();
  });

  test('Confirm is disabled until a payment method is chosen', async () => {
    reviewDraft();
    const confirm = await screen.findByRole('button', { name: 'Confirm' });
    expect(confirm).toHaveProperty('disabled', true);
    expect(screen.getByText('Choose a payment method to confirm.')).toBeTruthy();
    expect(screen.queryByLabelText('Card last 4')).toBeNull();
    fireEvent.change(screen.getByLabelText('Payment method'), { target: { value: 'cash' } });
    fireEvent.click(screen.getByLabelText(PHOTO_CHECK));
    expect(confirm).toHaveProperty('disabled', false);
  });

  test('Confirm is disabled until the photo check is ticked, which starts unticked', async () => {
    const { fake } = reviewDraft({ payment_method: 'cash' });
    const confirm = await screen.findByRole('button', { name: 'Confirm' });
    const check = screen.getByLabelText(PHOTO_CHECK) as HTMLInputElement;
    expect(check.checked).toBe(false);
    expect(confirm).toHaveProperty('disabled', true);
    expect(screen.getByText(/Check the photo to confirm/)).toBeTruthy();
    fireEvent.click(check);
    expect(confirm).toHaveProperty('disabled', false);
    expect(screen.queryByText(/Check the photo to confirm/)).toBeNull();
    fireEvent.click(check);
    expect(confirm).toHaveProperty('disabled', true);
    // Save for later doesn't need it.
    fireEvent.click(screen.getByRole('button', { name: 'Save for later' }));
    await screen.findByText('Saved. It still needs to be confirmed.');
    expect(fake.queries.filter((q) => isWrite(q.ops, 'update'))).toHaveLength(1);
  });

  test('the photo check is not saved with the receipt', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { sent } = reviewDraft({ payment_method: 'cash' });
    fireEvent.click(await screen.findByLabelText(PHOTO_CHECK));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await screen.findByText(/Confirmed\. It can't be changed/);
    expect(Object.keys(sent() as object).sort()).toEqual(
      ['card_brand', 'card_last4', 'payment_method', 'receipt_date', 'status', 'total_cents', 'vendor'].sort(),
    );
  });

  test('choosing cash hides and clears the card fields, and they are not saved', async () => {
    const { sent } = reviewDraft({ payment_method: 'debit_card', card_brand: 'visa', card_last4: '1234' });
    expect(((await screen.findByLabelText('Card last 4')) as HTMLInputElement).value).toBe('1234');
    fireEvent.change(screen.getByLabelText('Payment method'), { target: { value: 'cash' } });
    expect(screen.queryByLabelText('Card last 4')).toBeNull();
    expect(screen.queryByLabelText('Card brand')).toBeNull();
    // Back to a card method: the old values are gone.
    fireEvent.change(screen.getByLabelText('Payment method'), { target: { value: 'credit_card' } });
    expect((screen.getByLabelText('Card last 4') as HTMLInputElement).value).toBe('');
    fireEvent.change(screen.getByLabelText('Payment method'), { target: { value: 'cash' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save for later' }));
    await screen.findByText('Saved. It still needs to be confirmed.');
    expect(sent()).toMatchObject({ payment_method: 'cash', card_brand: null, card_last4: null });
  });

  test.each(['123', '12a4', '１２３４'])('a last 4 of %s blocks saving', async (bad) => {
    const { fake } = reviewDraft({ payment_method: 'credit_card' });
    fireEvent.change(await screen.findByLabelText('Card last 4'), { target: { value: bad } });
    fireEvent.click(screen.getByRole('button', { name: 'Save for later' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/last 4 digits/);
    expect(fake.queries.some((q) => isWrite(q.ops, 'update'))).toBe(false);
  });

  test('an OCR card hint shows with no method and is saved once staff choose credit or debit', async () => {
    const id = '00000000-0000-4000-8000-0000000000a2';
    rememberCardHint(id, { card_brand: 'discover', card_last4: '4321' });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { sent } = reviewDraft({ id });
    expect(await screen.findByText(/Card details were found/)).toBeTruthy();
    expect((screen.getByLabelText('Card last 4') as HTMLInputElement).value).toBe('4321');
    expect((screen.getByLabelText('Card brand') as HTMLSelectElement).value).toBe('discover');
    fireEvent.change(screen.getByLabelText('Payment method'), { target: { value: 'debit_card' } });
    fireEvent.click(screen.getByLabelText(PHOTO_CHECK));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await screen.findByText(/Confirmed\. It can't be changed/);
    expect(sent()).toMatchObject({ payment_method: 'debit_card', card_brand: 'discover', card_last4: '4321', status: 'confirmed' });
    expect(cardHint(id)).toBeNull();
  });

  test('a card hint is not saved without a card method', async () => {
    const id = '00000000-0000-4000-8000-0000000000a3';
    rememberCardHint(id, { card_brand: 'visa', card_last4: '1111' });
    const { sent } = reviewDraft({ id });
    fireEvent.click(await screen.findByRole('button', { name: 'Save for later' }));
    await screen.findByText('Saved. It still needs to be confirmed.');
    expect(sent()).toMatchObject({ payment_method: null, card_brand: null, card_last4: null });
    // Not saved yet, so the hint stays for the next visit.
    expect(cardHint(id)).toEqual({ card_brand: 'visa', card_last4: '1111' });
  });

  test('fields OCR was unsure of are marked "Check this" until edited or saved', async () => {
    const id = '00000000-0000-4000-8000-0000000000a4';
    rememberCheckMarks(id, ['vendor', 'total_cents']);
    reviewDraft({ id, vendor: 'Sample Cafe', total_cents: 1234 });
    const vendor = await screen.findByLabelText('Vendor');
    expect(screen.getAllByText('Check this')).toHaveLength(2);
    expect(document.getElementById(vendor.getAttribute('aria-describedby')!)?.textContent).toBe('Check this');
    expect(screen.getByLabelText('Date').getAttribute('aria-describedby')).toBeNull();
    fireEvent.change(vendor, { target: { value: 'Sample Cafe Two' } });
    expect(screen.getAllByText('Check this')).toHaveLength(1);
    expect(vendor.getAttribute('aria-describedby')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Save for later' }));
    await screen.findByText('Saved. It still needs to be confirmed.');
    expect(screen.queryByText('Check this')).toBeNull();
    expect(checkMarks(id)).toEqual([]);
  });

  test('choosing cash clears the card fields and their marks', async () => {
    const id = '00000000-0000-4000-8000-0000000000a5';
    rememberCheckMarks(id, ['card_brand', 'card_last4']);
    reviewDraft({ id, payment_method: 'credit_card', card_brand: 'visa', card_last4: '1234' });
    await screen.findByLabelText('Card last 4');
    expect(screen.getAllByText('Check this')).toHaveLength(2);
    fireEvent.change(screen.getByLabelText('Payment method'), { target: { value: 'cash' } });
    fireEvent.change(screen.getByLabelText('Payment method'), { target: { value: 'credit_card' } });
    expect(screen.queryByText('Check this')).toBeNull();
  });

  test('the confirmed view shows the payment fields', async () => {
    reviewDraft({ status: 'confirmed', payment_method: 'credit_card', card_brand: 'mastercard', card_last4: '5555' });
    expect(await screen.findByText('Credit card')).toBeTruthy();
    expect(screen.getByText('Mastercard')).toBeTruthy();
    expect(screen.getByText('5555')).toBeTruthy();
  });
});

describe('edit conflicts', () => {
  // A one-row receipts table: an update applies only if every eq filter matches
  // the row, then moves updated_at like the database trigger.
  function versionedDraft() {
    let row = draftReceipt({ updated_at: '2026-11-20T00:00:00.123456+00:00' }) as Receipt;
    let version = 0;
    const fake = fakeSupabase({}, {
      receipts: (ops) => {
        const update = ops.find((o) => o.op === 'update');
        if (!update) return { data: row, error: null };
        const eqs = ops.filter((o) => o.op === 'eq');
        if (!eqs.every((o) => row[o.args[0] as keyof Receipt] === o.args[1])) return { data: [], error: null };
        version += 1;
        row = { ...row, ...(update.args[0] as object), updated_at: `2026-11-20T00:00:00.${String(version).padStart(6, '0')}+00:00` };
        return { data: [row], error: null };
      },
      clients: () => ({ data: { name: 'Sample Client' }, error: null }),
    });
    // The eq filters of each update, in order.
    const sentFilters = () =>
      fake.queries.filter((q) => isWrite(q.ops, 'update')).map((q) => q.ops.filter((o) => o.op === 'eq').map((o) => o.args));
    return { fake, loaded: row, current: () => row, sentFilters };
  }

  test('two saves from the same loaded version: the first applies, the second fails', async () => {
    const { fake, loaded, current } = versionedDraft();
    const first = await saveDraft(fake.client, loaded, { ...fields, vendor: 'Sample First' }, false);
    expect(first.updated_at).not.toBe(loaded.updated_at);
    await expect(saveDraft(fake.client, loaded, { ...fields, vendor: 'Sample Second' }, true)).rejects.toThrow(
      CHANGED_ELSEWHERE_MESSAGE,
    );
    expect(current()).toMatchObject({ vendor: 'Sample First', status: 'draft' });
  });

  test('two review pages loaded from the same version: the second save shows the conflict', async () => {
    const { fake, current } = versionedDraft();
    const id = current().id;
    const pageA = within(renderWith(fake, `/receipts/${id}`).container);
    const pageB = within(renderWith(fake, `/receipts/${id}`).container);
    fireEvent.change(await pageA.findByLabelText('Vendor'), { target: { value: 'Sample First' } });
    fireEvent.change(await pageB.findByLabelText('Vendor'), { target: { value: 'Sample Second' } });
    fireEvent.click(pageA.getByRole('button', { name: 'Save for later' }));
    expect(await pageA.findByText('Saved. It still needs to be confirmed.')).toBeTruthy();
    fireEvent.click(pageB.getByRole('button', { name: 'Save for later' }));
    expect(await pageB.findByText(CHANGED_ELSEWHERE_MESSAGE)).toBeTruthy();
    expect(current().vendor).toBe('Sample First');
  });

  test.each(['Save for later', 'Confirm'])('a conflict on %s shows the message and keeps the typed values', async (button) => {
    const { fake, loaded, current } = versionedDraft();
    renderWith(fake, `/receipts/${loaded.id}`);
    const vendor = (await screen.findByLabelText('Vendor')) as HTMLInputElement;
    // Another staff member saves the same draft first.
    await saveDraft(fake.client, loaded, { ...fields, vendor: 'Sample Elsewhere' }, false);
    fireEvent.change(vendor, { target: { value: 'Sample Typed' } });
    fireEvent.change(screen.getByLabelText('Total ($)'), { target: { value: '45.67' } });
    fireEvent.change(screen.getByLabelText('Payment method'), { target: { value: 'cash' } });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    fireEvent.click(screen.getByLabelText(PHOTO_CHECK));
    fireEvent.click(screen.getByRole('button', { name: button }));
    expect(await screen.findByText(CHANGED_ELSEWHERE_MESSAGE)).toBeTruthy();
    expect(vendor.value).toBe('Sample Typed');
    expect((screen.getByLabelText('Total ($)') as HTMLInputElement).value).toBe('45.67');
    expect((screen.getByLabelText('Payment method') as HTMLSelectElement).value).toBe('cash');
    expect(current()).toMatchObject({ vendor: 'Sample Elsewhere', status: 'draft' });
  });

  test('Save for later, then Confirm in the same tab: each update filters on id, draft and the latest version', async () => {
    const { fake, loaded, sentFilters } = versionedDraft();
    renderWith(fake, `/receipts/${loaded.id}`);
    fireEvent.change(await screen.findByLabelText('Payment method'), { target: { value: 'cash' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save for later' }));
    expect(await screen.findByText('Saved. It still needs to be confirmed.')).toBeTruthy();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    fireEvent.click(screen.getByLabelText(PHOTO_CHECK));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByText(/Confirmed\. It can't be changed/)).toBeTruthy();
    const filters = (version: string) => [
      ['id', loaded.id],
      ['status', 'draft'],
      ['updated_at', version],
    ];
    expect(sentFilters()).toEqual([filters(loaded.updated_at), filters('2026-11-20T00:00:00.000001+00:00')]);
  });
});

describe('capture page', () => {
  // The paper detection finds (no margin), what is stored, and what OCR reads.
  const FOUND = { left: 0.2, top: 0.1, right: 0.8, bottom: 0.9 };
  const KEPT = addMargin(FOUND, STORED_MARGIN);
  const READ = addMargin(FOUND, OCR_MARGIN);
  const WHOLE = { left: 0, top: 0, right: 1, bottom: 1 };

  function renderCapture(services: Partial<CaptureServices> = {}) {
    const fake = fakeSupabase({}, {
      clients: () => ({ data: { id: CLIENT_ID, firm_id: FIRM_ID, name: 'Sample Client' }, error: null }),
    });
    const all = {
      process: vi.fn(async () => jpeg),
      ocr: vi.fn(read(fields)),
      detect: vi.fn(async () => null),
      decode: vi.fn(async (file: File) => file),
      ...services,
    };
    const { unmount } = renderWith(
      fake,
      `/clients/${CLIENT_ID}/capture`,
      <Routes>
        <Route path="/clients/:clientId/capture" element={<CapturePage services={all} />} />
      </Routes>,
    );
    return { fake, unmount, ...all };
  }

  async function addPhotos(files: File[]) {
    await screen.findByRole('heading', { name: 'Add receipts for Sample Client' });
    fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files } });
    await waitFor(() => expect(screen.queryByText('Finding the receipt…')).toBeNull());
  }

  const photo = (n = 1) => new File([new Uint8Array([n])], `photo-${n}.jpg`, { type: 'image/jpeg' });

  test('three photos with no crop upload without any crop screen', async () => {
    const { fake, process, ocr, detect } = renderCapture();
    await screen.findByRole('heading', { name: 'Add receipts for Sample Client' });
    expect(document.querySelector('input[type="file"]')!.hasAttribute('multiple')).toBe(true);
    await addPhotos([1, 2, 3].map(photo));
    fireEvent.click(screen.getByRole('button', { name: 'Upload 3 receipts' }));
    await waitFor(() => expect(screen.getAllByText('Uploaded')).toHaveLength(3));
    expect(screen.queryByRole('heading', { name: 'Crop photo' })).toBeNull();
    expect(detect).toHaveBeenCalledTimes(3);
    expect(process).toHaveBeenCalledTimes(3);
    // No region: the stored photo's size can't be judged on the receipt.
    for (const call of vi.mocked(process).mock.calls) expect(call.slice(1)).toEqual([WHOLE, null]);
    for (const call of vi.mocked(ocr).mock.calls) expect(call[1]).toEqual(WHOLE);
    expect(fake.storage.upload).toHaveBeenCalledTimes(3);
  });

  test('a found receipt is stored cropped with its margin and sized on the paper alone; OCR reads a tighter box', async () => {
    const { process, ocr } = renderCapture({ detect: vi.fn(async () => FOUND) });
    await addPhotos([photo()]);
    // The outline is what will be stored: the paper plus the stored margin.
    const outline = screen.getByRole('img', { name: 'Kept area' });
    expect(parseFloat(outline.style.left)).toBeCloseTo(16, 6);
    expect(parseFloat(outline.style.top)).toBeCloseTo(6, 6);
    expect(parseFloat(outline.style.width)).toBeCloseTo(68, 6);
    expect(parseFloat(outline.style.height)).toBeCloseTo(88, 6);
    expect(screen.getByText('Only the outlined part is kept.')).toBeTruthy();
    expect(screen.queryByText(/\(cropped\)/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Upload 1 receipt' }));
    await screen.findByText('Uploaded');
    expect(vi.mocked(process).mock.calls[0]!.slice(1)).toEqual([KEPT, FOUND]);
    expect(vi.mocked(ocr).mock.calls[0]![1]).toEqual(READ);
  });

  test('when no receipt is found, there is no outline, the card says so, and the whole photo is stored and read', async () => {
    const { process, ocr } = renderCapture();
    await addPhotos([photo()]);
    expect(screen.queryByRole('img', { name: 'Kept area' })).toBeNull();
    expect(screen.getByText('Receipt not found: the whole photo is kept.')).toBeTruthy();
    // With nothing found, the crop screen starts at the whole photo.
    fireEvent.click(screen.getByRole('button', { name: 'Crop' }));
    expect((await screen.findByRole('slider', { name: 'top left corner' })).getAttribute('aria-valuenow')).toBe('0');
    expect(screen.getByRole('slider', { name: 'bottom right corner' }).getAttribute('aria-valuenow')).toBe('100');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await screen.findByText('Ready to upload');
    fireEvent.click(screen.getByRole('button', { name: 'Upload 1 receipt' }));
    await screen.findByText('Uploaded');
    expect(vi.mocked(process).mock.calls[0]!.slice(1)).toEqual([WHOLE, null]);
    expect(vi.mocked(ocr).mock.calls[0]![1]).toEqual(WHOLE);
  });

  test('a failed check reads the whole photo', async () => {
    const { ocr } = renderCapture({ detect: vi.fn(async () => Promise.reject(new Error('decode failed'))) });
    await addPhotos([photo()]);
    expect(screen.getByText('Ready to upload')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Upload 1 receipt' }));
    await screen.findByText('Uploaded');
    expect(vi.mocked(ocr).mock.calls[0]![1]).toEqual(WHOLE);
  });

  test('the crop screen starts at the kept area; "Use whole photo" stores and reads the whole photo', async () => {
    const { process, ocr } = renderCapture({ detect: vi.fn(async () => FOUND) });
    await addPhotos([photo()]);
    fireEvent.click(screen.getByRole('button', { name: 'Crop' }));
    await screen.findByRole('heading', { name: 'Crop photo' });
    expect(screen.getByRole('slider', { name: 'top left corner' }).getAttribute('aria-valuenow')).toBe('16');
    expect(screen.getByRole('slider', { name: 'bottom right corner' }).getAttribute('aria-valuenow')).toBe('84');
    fireEvent.click(screen.getByRole('button', { name: 'Use whole photo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await screen.findByRole('heading', { name: 'Add receipts for Sample Client' });
    expect(screen.queryByRole('img', { name: 'Kept area' })).toBeNull();
    expect(screen.getByText('The whole photo is kept.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Upload 1 receipt' }));
    await screen.findByText('Uploaded');
    expect(vi.mocked(process).mock.calls[0]!.slice(1)).toEqual([WHOLE, WHOLE]);
    expect(vi.mocked(ocr).mock.calls[0]![1]).toEqual(WHOLE);
  });

  test('a dragged crop goes to both the stored photo and OCR, replacing the kept area', async () => {
    // jsdom has no pointer capture; CropView only needs the call to exist.
    Element.prototype.setPointerCapture = () => {};
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 100, 100));
    try {
      const { process, ocr } = renderCapture({ detect: vi.fn(async () => FOUND) });
      await addPhotos([photo()]);
      fireEvent.click(screen.getByRole('button', { name: 'Crop' }));
      const corner = await screen.findByRole('slider', { name: 'bottom right corner' });
      fireEvent.pointerDown(corner, { pointerId: 1 });
      fireEvent.pointerMove(corner, { pointerId: 1, clientX: 50, clientY: 60 });
      fireEvent.pointerUp(corner, { pointerId: 1 });
      fireEvent.click(screen.getByRole('button', { name: 'Done' }));
      await screen.findByText('Ready to upload (cropped)');
      expect(screen.queryByRole('img', { name: 'Kept area' })).toBeNull();
      expect(screen.queryByText(/is kept\./)).toBeNull();
      // Opening Crop again starts at the manual crop, not the detected area.
      fireEvent.click(screen.getByRole('button', { name: 'Crop' }));
      expect((await screen.findByRole('slider', { name: 'bottom right corner' })).getAttribute('aria-valuenow')).toBe('50');
      expect(screen.getByRole('slider', { name: 'top left corner' }).getAttribute('aria-valuenow')).toBe('16');
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      await screen.findByText('Ready to upload (cropped)');
      fireEvent.click(screen.getByRole('button', { name: 'Upload 1 receipt' }));
      await screen.findByText('Uploaded');
      // The crop screen starts at the kept area; only the bottom right corner moved.
      const dragged = { left: KEPT.left, top: KEPT.top, right: 0.5, bottom: 0.6 };
      expect(vi.mocked(process).mock.calls[0]!.slice(1)).toEqual([dragged, dragged]);
      expect(vi.mocked(ocr).mock.calls[0]![1]).toEqual(dragged);
    } finally {
      delete (Element.prototype as Partial<Element>).setPointerCapture;
      rect.mockRestore();
    }
  });

  test('a check that throws right away reads the whole photo and the queue goes on', async () => {
    const detect = vi.fn((): Promise<null> => {
      throw new Error('no canvas');
    });
    const { ocr } = renderCapture({ detect });
    await addPhotos([photo(1), photo(2)]);
    expect(detect).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole('button', { name: 'Upload 2 receipts' }));
    await waitFor(() => expect(screen.getAllByText('Uploaded')).toHaveLength(2));
    for (const call of vi.mocked(ocr).mock.calls) expect(call[1]).toEqual(WHOLE);
  });

  test('a check that never finishes gives up after the timeout and reads the whole photo', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const detect = vi
        .fn<CaptureServices['detect']>()
        .mockReturnValueOnce(new Promise(() => {}))
        .mockResolvedValueOnce(FOUND);
      const { ocr } = renderCapture({ detect });
      await screen.findByRole('heading', { name: 'Add receipts for Sample Client' });
      fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [photo(1), photo(2)] } });
      await waitFor(() => expect(detect).toHaveBeenCalledTimes(1));
      expect(screen.getAllByText('Finding the receipt…')).toHaveLength(2);
      vi.advanceTimersByTime(DETECT_TIMEOUT_MS);
      await waitFor(() => expect(screen.queryByText('Finding the receipt…')).toBeNull());
      expect(screen.getAllByRole('img', { name: 'Kept area' })).toHaveLength(1);
      fireEvent.click(screen.getByRole('button', { name: 'Upload 2 receipts' }));
      await waitFor(() => expect(screen.getAllByText('Uploaded')).toHaveLength(2));
      expect(vi.mocked(ocr).mock.calls.map((c) => c[1])).toEqual([WHOLE, READ]);
    } finally {
      vi.useRealTimers();
    }
  });

  test('upload, crop and remove wait while photos are checked', async () => {
    let finish: (box: typeof FOUND | null) => void = () => {};
    const detect = vi.fn(() => new Promise<typeof FOUND | null>((resolve) => (finish = resolve)));
    const { process } = renderCapture({ detect });
    await screen.findByRole('heading', { name: 'Add receipts for Sample Client' });
    fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [photo(1), photo(2)] } });
    expect(await screen.findAllByText('Finding the receipt…')).toHaveLength(2);
    const upload = screen.getByRole('button', { name: 'Upload 2 receipts' });
    expect(upload).toHaveProperty('disabled', true);
    expect(screen.queryByRole('button', { name: 'Crop' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
    // One at a time: the second photo is checked only after the first.
    await waitFor(() => expect(detect).toHaveBeenCalledTimes(1));
    finish(FOUND);
    await waitFor(() => expect(detect).toHaveBeenCalledTimes(2));
    expect(upload).toHaveProperty('disabled', true);
    finish(null);
    await waitFor(() => expect(upload).toHaveProperty('disabled', false));
    expect(process).not.toHaveBeenCalled();
  });

  test('a rejected photo shows the reason and is never uploaded', async () => {
    const { fake } = renderCapture({
      process: vi.fn(async () => {
        throw new PhotoRejected("This photo can't be read.");
      }),
    });
    await addPhotos([new File([new Uint8Array([1])], 'photo.heic', { type: 'image/heic' })]);
    fireEvent.click(screen.getByRole('button', { name: 'Upload 1 receipt' }));
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', "This photo can't be read.");
    expect(fake.storage.upload).not.toHaveBeenCalled();
    expect(fake.log).not.toContain('db:receipts:insert');
  });

  test('a HEIC the browser decodes only through the decoder is used decoded everywhere', async () => {
    const heic = new File([new Uint8Array([1])], 'IMG_0001.HEIC', { type: 'image/heic' });
    const png = new File([new Uint8Array([2])], 'IMG_0001.png', { type: 'image/png' });
    const { decode, detect, process, ocr } = renderCapture({ decode: vi.fn(async () => png) });
    await addPhotos([heic]);
    expect(decode).toHaveBeenCalledWith(heic);
    expect(detect).toHaveBeenCalledWith(png);
    fireEvent.click(screen.getByRole('button', { name: 'Upload 1 receipt' }));
    await screen.findByText('Uploaded');
    expect(process).toHaveBeenCalledWith(png, WHOLE, null);
    expect(ocr).toHaveBeenCalledWith(png, WHOLE);
  });

  test('Upload tries a failed HEIC conversion again, and uploads the converted photo', async () => {
    const png = new File([new Uint8Array([2])], 'IMG_0001.png', { type: 'image/png' });
    const decode = vi
      .fn<CaptureServices['decode']>()
      .mockRejectedValueOnce(new PhotoRejected(HEIC_UNAVAILABLE))
      .mockResolvedValueOnce(png);
    const { process } = renderCapture({ decode });
    await addPhotos([new File([new Uint8Array([1])], 'IMG_0001.HEIC', { type: 'image/heic' })]);
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', HEIC_UNAVAILABLE);
    fireEvent.click(screen.getByRole('button', { name: 'Upload 1 receipt' }));
    await screen.findByText('Uploaded');
    expect(decode).toHaveBeenCalledTimes(2);
    expect(process).toHaveBeenCalledWith(png, WHOLE, null);
  });

  test('leaving the page stops the HEIC decoder', async () => {
    const { unmount } = renderCapture();
    await screen.findByRole('heading', { name: 'Add receipts for Sample Client' });
    unmount();
    expect(stopHeic).toHaveBeenCalled();
  });

  test('a HEIC that cannot be decoded shows the reason and nothing is checked or written', async () => {
    const { fake, detect } = renderCapture({
      decode: vi.fn(async () => {
        throw new PhotoRejected(HEIC_UNAVAILABLE);
      }),
    });
    await addPhotos([new File([new Uint8Array([1])], 'IMG_0001.HEIC', { type: 'image/heic' })]);
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', HEIC_UNAVAILABLE);
    expect(screen.getByText('Not uploaded')).toBeTruthy();
    expect(detect).not.toHaveBeenCalled();
    expect(fake.storage.upload).not.toHaveBeenCalled();
    expect(fake.log).not.toContain('db:receipts:insert');
  });
});
