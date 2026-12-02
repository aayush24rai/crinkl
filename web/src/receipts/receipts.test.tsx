import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { CapturePage } from '../capture/CapturePage';
import { SIGNED_URL_SECONDS } from '../lib/supabase';
import type { Receipt, ReceiptFields } from '../lib/types';
import type { OcrResult } from '../ocr/parse';
import { PhotoRejected } from '../photo/process';
import { CLIENT_ID, draftReceipt, FIRM_ID, fakeSupabase, type Op } from '../test/fakeSupabase';
import { renderWith } from '../test/render';
import { captureReceipt, deleteDraft, signedUrl, signedUrls, storagePath } from './api';
import { cardHint, rememberCardHint } from './cardHints';
import { checkMarks, rememberCheckMarks } from './checkMarks';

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
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm' }));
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

  test('Confirm is disabled until a payment method is chosen', async () => {
    reviewDraft();
    const confirm = await screen.findByRole('button', { name: 'Confirm' });
    expect(confirm).toHaveProperty('disabled', true);
    expect(screen.getByText('Choose a payment method to confirm.')).toBeTruthy();
    expect(screen.queryByLabelText('Card last 4')).toBeNull();
    fireEvent.change(screen.getByLabelText('Payment method'), { target: { value: 'cash' } });
    expect(confirm).toHaveProperty('disabled', false);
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

describe('capture page', () => {
  test('three photos with no crop upload without any crop screen', async () => {
    const fake = fakeSupabase({}, {
      clients: () => ({ data: { id: CLIENT_ID, firm_id: FIRM_ID, name: 'Sample Client' }, error: null }),
    });
    const process = vi.fn(async () => jpeg);
    const ocr = vi.fn(read(fields));
    renderWith(
      fake,
      `/clients/${CLIENT_ID}/capture`,
      <Routes>
        <Route path="/clients/:clientId/capture" element={<CapturePage services={{ process, ocr }} />} />
      </Routes>,
    );
    await screen.findByRole('heading', { name: 'Add receipts for Sample Client' });
    const files = [1, 2, 3].map((n) => new File([new Uint8Array([n])], `photo-${n}.jpg`, { type: 'image/jpeg' }));
    const input = document.querySelector('input[type="file"]')!;
    expect(input.hasAttribute('multiple')).toBe(true);
    fireEvent.change(input, { target: { files } });
    fireEvent.click(await screen.findByRole('button', { name: 'Upload 3 receipts' }));
    await waitFor(() => expect(screen.getAllByText('Uploaded')).toHaveLength(3));
    expect(screen.queryByRole('heading', { name: 'Crop photo' })).toBeNull();
    expect(process).toHaveBeenCalledTimes(3);
    for (const call of process.mock.calls as unknown as [File, unknown][]) {
      expect(call[1]).toEqual({ left: 0, top: 0, right: 1, bottom: 1 });
    }
    expect(fake.storage.upload).toHaveBeenCalledTimes(3);
  });

  test('a rejected photo shows the reason and is never uploaded', async () => {
    const fake = fakeSupabase({}, {
      clients: () => ({ data: { id: CLIENT_ID, firm_id: FIRM_ID, name: 'Sample Client' }, error: null }),
    });
    const process = vi.fn(async () => {
      throw new PhotoRejected("This photo can't be read.");
    });
    renderWith(
      fake,
      `/clients/${CLIENT_ID}/capture`,
      <Routes>
        <Route path="/clients/:clientId/capture" element={<CapturePage services={{ process, ocr: read(fields) }} />} />
      </Routes>,
    );
    await screen.findByRole('heading', { name: 'Add receipts for Sample Client' });
    fireEvent.change(document.querySelector('input[type="file"]')!, {
      target: { files: [new File([new Uint8Array([1])], 'photo.heic', { type: 'image/heic' })] },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Upload 1 receipt' }));
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', "This photo can't be read.");
    expect(fake.storage.upload).not.toHaveBeenCalled();
    expect(fake.log).not.toContain('db:receipts:insert');
  });
});
