import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { CLIENT_ID, draftReceipt, fakeSupabase } from '../test/fakeSupabase';
import { checkSums, concat, readZip } from '../test/readZip';
import { renderWith } from '../test/render';
import { UNSUPPORTED_MESSAGE } from './YearlyArchive';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete window.showSaveFilePicker;
});

const lastYear = new Date().getFullYear() - 1;
const confirmed = draftReceipt({ status: 'confirmed', payment_method: 'cash', receipt_date: `${lastYear}-05-01` });
const second = draftReceipt({
  id: '00000000-0000-4000-8000-0000000000a2',
  storage_path: confirmed.storage_path.replace('0a1.jpg', '0a2.jpg'),
  status: 'confirmed',
  payment_method: 'cash',
  receipt_date: `${lastYear}-06-01`,
});

function setup({ fetchStatus = 200, rows = [confirmed] } = {}) {
  const fake = fakeSupabase({}, {
    clients: () => ({ data: [{ id: CLIENT_ID, name: 'Sample Client' }], error: null }),
    // The list, then the archive's dated page, then empty pages.
    receipts: (ops) => {
      const isArchive = ops.some((o) => o.op === 'limit');
      const dated = !ops.some((o) => o.op === 'is');
      const firstPage = !ops.some((o) => o.op === 'gt');
      return { data: !isArchive ? [confirmed] : dated && firstPage ? rows : [], error: null };
    },
  });
  const chunks: Uint8Array[] = [];
  const writable = {
    write: vi.fn(async (b: Uint8Array) => void chunks.push(b.slice())),
    close: vi.fn(async () => {}),
    abort: vi.fn(async () => {}),
  };
  const handle = { createWritable: vi.fn(async () => writable) };
  const picker = vi.fn(async () => handle as unknown as FileSystemFileHandle);
  window.showSaveFilePicker = picker;
  const fetch = vi.fn(async () => new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), { status: fetchStatus }));
  vi.stubGlobal('fetch', fetch);
  const bytes = () => concat(chunks);
  return { fake, writable, picker, fetch, bytes };
}

async function start(fake: ReturnType<typeof fakeSupabase>) {
  const view = renderWith(fake, '/archive');
  await screen.findAllByRole('option', { name: 'Sample Client' });
  const form = screen.getByRole('heading', { name: 'Yearly archive' }).closest('form')!;
  fireEvent.change(form.querySelector('select')!, { target: { value: CLIENT_ID } });
  return { view, form };
}

describe('yearly archive', () => {
  test('saves a checked ZIP of the client year to the chosen file', async () => {
    const t = setup();
    const { form } = await start(t.fake);
    fireEvent.click(screen.getByRole('button', { name: 'Download yearly archive' }));
    expect(await screen.findByText(`Saved 1 receipt for ${lastYear}.`)).toBeTruthy();
    expect(t.picker).toHaveBeenCalledWith(expect.objectContaining({ suggestedName: `receipts-${lastYear}-Sample-Client.zip` }));
    expect(t.fetch).toHaveBeenCalledWith(expect.stringContaining('https://fake.supabase.test/signed/'), {
      credentials: 'omit',
      cache: 'no-store',
      signal: expect.any(AbortSignal),
    });
    expect(t.writable.close).toHaveBeenCalledOnce();
    expect(t.writable.abort).not.toHaveBeenCalled();
    const entries = readZip(t.bytes());
    expect(entries.map((e) => e.name)).toEqual([
      `receipts/${lastYear}-05/${lastYear}-05-01_Sample-Hardware_12.34_${confirmed.id}.jpg`,
      'index.csv',
      'README.txt',
      'SHA256SUMS',
    ]);
    expect(Array.from(entries[0]!.data)).toEqual([0xff, 0xd8, 0xff, 0xd9]);
    checkSums(entries);
    expect(form.textContent).toMatch(/no date goes in the archive for the year it was uploaded/);
  });

  test('a photo that fails to download discards the file and says nothing was saved', async () => {
    const t = setup({ fetchStatus: 404 });
    await start(t.fake);
    fireEvent.click(screen.getByRole('button', { name: 'Download yearly archive' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Could not get photo 1 of 1. Nothing was saved.');
    expect(t.writable.abort).toHaveBeenCalledOnce();
    expect(t.writable.close).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Download yearly archive' })).toHaveProperty('disabled', false);
  });

  test('a cancelled save dialog shows nothing and loads nothing', async () => {
    const t = setup();
    t.picker.mockRejectedValueOnce(new DOMException('cancelled', 'AbortError'));
    await start(t.fake);
    const before = t.fake.queries.length;
    fireEvent.click(screen.getByRole('button', { name: 'Download yearly archive' }));
    await waitFor(() => expect(t.picker).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(t.fake.queries.length).toBe(before);
    expect(t.fetch).not.toHaveBeenCalled();
  });

  test('a client must be chosen first', async () => {
    const t = setup();
    renderWith(t.fake, '/archive');
    await screen.findAllByRole('option', { name: 'Sample Client' });
    fireEvent.click(screen.getByRole('button', { name: 'Download yearly archive' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Choose a client.');
    expect(t.picker).not.toHaveBeenCalled();
  });

  test('leaving the page during a download discards the file and fetches nothing more', async () => {
    const t = setup({ rows: [confirmed, second] });
    let release!: () => void;
    t.fetch.mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          release = () => resolve(new Response(new Uint8Array([1])));
        }),
    );
    const { view } = await start(t.fake);
    fireEvent.click(screen.getByRole('button', { name: 'Download yearly archive' }));
    await waitFor(() => expect(t.fetch).toHaveBeenCalledOnce());
    view.unmount();
    release();
    await waitFor(() => expect(t.writable.abort).toHaveBeenCalledOnce());
    expect(t.writable.close).not.toHaveBeenCalled();
    expect(t.fetch).toHaveBeenCalledOnce();
  });

  test('leaving the page while the save dialog is open starts nothing', async () => {
    const t = setup();
    let choose!: () => void;
    t.picker.mockImplementationOnce(
      () =>
        new Promise<FileSystemFileHandle>((resolve) => {
          choose = () => resolve({ createWritable: t.writable.close } as unknown as FileSystemFileHandle);
        }),
    );
    const { view } = await start(t.fake);
    const before = t.fake.queries.length;
    fireEvent.click(screen.getByRole('button', { name: 'Download yearly archive' }));
    await waitFor(() => expect(t.picker).toHaveBeenCalled());
    view.unmount();
    choose();
    await new Promise((r) => setTimeout(r, 0));
    expect(t.writable.close).not.toHaveBeenCalled(); // stands in for createWritable here
    expect(t.fake.queries.length).toBe(before);
    expect(t.fetch).not.toHaveBeenCalled();
  });

  test('a year outside 1 to 9999 is refused before the save dialog', async () => {
    const t = setup();
    const { form } = await start(t.fake);
    fireEvent.change(form.querySelector('input')!, { target: { value: '10000' } });
    expect(form.checkValidity()).toBe(false); // the browser refuses to submit
    fireEvent.submit(form); // and the code refuses too
    expect((await screen.findByRole('alert')).textContent).toBe('Type a year, like 2025.');
    expect(t.picker).not.toHaveBeenCalled();
  });

  test('without the save-file API the button is disabled with a message', async () => {
    const fake = fakeSupabase({}, { clients: () => ({ data: [{ id: CLIENT_ID, name: 'Sample Client' }], error: null }) });
    renderWith(fake, '/archive');
    await screen.findAllByRole('option', { name: 'Sample Client' });
    expect(screen.getByRole('button', { name: 'Download yearly archive' })).toHaveProperty('disabled', true);
    expect(screen.getByText(UNSUPPORTED_MESSAGE)).toBeTruthy();
  });
});
