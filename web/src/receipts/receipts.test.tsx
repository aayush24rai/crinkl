import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { CapturePage } from '../capture/CapturePage';
import { SIGNED_URL_SECONDS } from '../lib/supabase';
import { PhotoRejected } from '../photo/process';
import { CLIENT_ID, draftReceipt, FIRM_ID, fakeSupabase, type Op } from '../test/fakeSupabase';
import { renderWith } from '../test/render';
import { captureReceipt, deleteDraft, signedUrl, signedUrls, storagePath } from './api';

afterEach(cleanup);
beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:http://localhost/preview');
  URL.revokeObjectURL = vi.fn();
});

const jpeg = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: 'image/jpeg' });
const fields = { vendor: 'Sample Hardware', receipt_date: '2026-11-20', total_cents: 1234 };
const isWrite = (ops: Op[], op: string) => ops.some((o) => o.op === op);

describe('captureReceipt (upload order)', () => {
  test('process → insert draft → upload without upsert → save OCR fields', async () => {
    const fake = fakeSupabase();
    const result = await captureReceipt(
      { supabase: fake.client, prepare: async () => jpeg, ocr: async () => fields },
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

  test('a photo that fails processing writes nothing', async () => {
    const fake = fakeSupabase();
    await expect(
      captureReceipt(
        {
          supabase: fake.client,
          prepare: async () => {
            throw new PhotoRejected('unreadable');
          },
          ocr: async () => fields,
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
    captureReceipt({ supabase: fake.client, prepare: async () => jpeg, ocr: async () => fields }, FIRM_ID, CLIENT_ID);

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
    const r = draftReceipt();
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
});

describe('capture page', () => {
  test('three photos with no crop upload without any crop screen', async () => {
    const fake = fakeSupabase({}, {
      clients: () => ({ data: { id: CLIENT_ID, firm_id: FIRM_ID, name: 'Sample Client' }, error: null }),
    });
    const process = vi.fn(async () => jpeg);
    const ocr = vi.fn(async () => fields);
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
        <Route path="/clients/:clientId/capture" element={<CapturePage services={{ process, ocr: async () => fields }} />} />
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
