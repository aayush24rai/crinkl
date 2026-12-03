import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { centsToInput, formatCents, parseDollars } from '../receipts/money';
import { CLIENT_ID, draftReceipt, fakeSupabase, type Result } from '../test/fakeSupabase';
import { renderWith } from '../test/render';
import { EXPORT_PAGE_SIZE, likePattern } from './ArchivePage';

afterEach(cleanup);

describe('archive', () => {
  test('lists receipts with thumbnails from signed URLs of 300 s or less', async () => {
    const r = draftReceipt();
    const fake = fakeSupabase({}, {
      receipts: () => ({ data: [r], error: null }),
      clients: () => ({ data: [{ id: CLIENT_ID, name: 'Sample Client' }], error: null }),
    });
    renderWith(fake, '/archive');
    expect(await screen.findByText('Sample Hardware')).toBeTruthy();
    await waitFor(() => expect(fake.storage.createSignedUrls).toHaveBeenCalled());
    expect(fake.storage.createSignedUrls.mock.calls[0]).toEqual([[r.storage_path], 300]);
    expect(fake.storage.getPublicUrl).not.toHaveBeenCalled();
  });

  test('filters go into the query and the URL', async () => {
    const fake = fakeSupabase({}, {
      clients: () => ({ data: [{ id: CLIENT_ID, name: 'Sample Client' }], error: null }),
    });
    renderWith(fake, `/archive?client=${CLIENT_ID}&status=draft`);
    await screen.findByText('No receipts match.');
    fireEvent.change(screen.getByLabelText('Vendor'), { target: { value: '50%_off' } });
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-11-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => {
      const last = fake.queries.filter((q) => q.table === 'receipts').at(-1)!;
      expect(last.ops).toContainEqual({ op: 'eq', args: ['client_id', CLIENT_ID] });
      expect(last.ops).toContainEqual({ op: 'eq', args: ['status', 'draft'] });
      expect(last.ops).toContainEqual({ op: 'ilike', args: ['vendor', '%50\\%\\_off%'] });
      expect(last.ops).toContainEqual({ op: 'gte', args: ['receipt_date', '2026-11-01'] });
    });
  });

  test('payment filters go into the query and the URL', async () => {
    const fake = fakeSupabase();
    const view = renderWith(fake, '/archive');
    await screen.findByText('No receipts match.');
    fireEvent.change(screen.getByLabelText('Payment method'), { target: { value: 'debit_card' } });
    fireEvent.change(screen.getByLabelText('Card brand'), { target: { value: 'visa' } });
    fireEvent.change(screen.getByLabelText('Card last 4'), { target: { value: '1234' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => {
      const last = fake.queries.filter((q) => q.table === 'receipts').at(-1)!;
      expect(last.ops).toContainEqual({ op: 'eq', args: ['payment_method', 'debit_card'] });
      expect(last.ops).toContainEqual({ op: 'eq', args: ['card_brand', 'visa'] });
      expect(last.ops).toContainEqual({ op: 'eq', args: ['card_last4', '1234'] });
    });
    // The form is rebuilt from the URL after a search.
    expect((screen.getByLabelText('Card last 4') as HTMLInputElement).value).toBe('1234');
    view.unmount();
  });

  test('payment filters in the URL that are not allowed are ignored', async () => {
    const fake = fakeSupabase();
    renderWith(fake, '/archive?method=bitcoin&brand=diners&last4=12345');
    await screen.findByText('No receipts match.');
    const ops = fake.queries.filter((q) => q.table === 'receipts').at(-1)!.ops;
    for (const column of ['payment_method', 'card_brand', 'card_last4']) {
      expect(ops.some((o) => o.op === 'eq' && o.args[0] === column)).toBe(false);
    }
  });

  test('a card last 4 that is not 4 digits shows an error and does not search', async () => {
    const fake = fakeSupabase();
    renderWith(fake, '/archive');
    await screen.findByText('No receipts match.');
    const before = fake.queries.length;
    fireEvent.change(screen.getByLabelText('Card last 4'), { target: { value: '12a' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/last 4 digits/);
    expect(fake.queries.length).toBe(before);
    // A valid value clears the error, even when the search itself doesn't change.
    fireEvent.change(screen.getByLabelText('Card last 4'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  test('a row shows the card brand and last 4', async () => {
    const r = draftReceipt({ payment_method: 'credit_card', card_brand: 'amex', card_last4: '0005' });
    const fake = fakeSupabase({}, { receipts: () => ({ data: [r], error: null }) });
    renderWith(fake, '/archive');
    expect(await screen.findByText('American Express ··0005')).toBeTruthy();
  });

  test('"Show more" adds the next page; a new search starts over', async () => {
    const make = (n: number, prefix: string) =>
      Array.from({ length: n }, (_, i) =>
        draftReceipt({ id: `${prefix}-${i}`, vendor: `${prefix} ${i}`, storage_path: `p/${prefix}-${i}.jpg` }),
      );
    const fake = fakeSupabase({}, {
      receipts: (ops) => {
        const [from] = ops.find((o) => o.op === 'range')!.args as [number];
        const vendor = ops.some((o) => o.op === 'ilike');
        if (vendor) return { data: make(1, 'Other'), error: null };
        return { data: from === 0 ? make(51, 'First') : make(1, 'Second'), error: null };
      },
    });
    renderWith(fake, '/archive');
    expect(await screen.findAllByText(/^First \d+$/)).toHaveLength(50);
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(await screen.findByText('Second 0')).toBeTruthy();
    expect(screen.getAllByText(/^First \d+$/)).toHaveLength(50);
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();

    fireEvent.change(screen.getByLabelText('Vendor'), { target: { value: 'Other' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect(await screen.findByText('Other 0')).toBeTruthy();
    expect(screen.queryByText('Second 0')).toBeNull();
    expect(screen.queryByText('First 0')).toBeNull();
  });

  test('a thumbnail that fails to load says "Photo unavailable"', async () => {
    const fake = fakeSupabase({}, { receipts: () => ({ data: [draftReceipt()], error: null }) });
    renderWith(fake, '/archive');
    await screen.findByText('Sample Hardware');
    const img = await waitFor(() => {
      const el = document.querySelector('.row-link img');
      expect(el).not.toBeNull();
      return el!;
    });
    fireEvent.error(img);
    expect(await screen.findByText('Photo unavailable')).toBeTruthy();
  });

  test('a query error is shown', async () => {
    const fake = fakeSupabase({}, { receipts: () => ({ data: null, error: { message: 'permission denied' } }) });
    renderWith(fake, '/archive');
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', expect.stringContaining('permission denied'));
  });

  test('likePattern escapes wildcards', () => {
    expect(likePattern('a%b_c\\d')).toBe('%a\\%b\\_c\\\\d%');
    expect(likePattern('a*b')).toBe('%ab%');
  });
});

const { createObjectURL, revokeObjectURL } = URL;

// Catches the file the page saves, instead of letting jsdom navigate to a blob URL.
function captureDownloads() {
  const blobs = new Map<string, Blob>();
  const files: { name: string; blob: Blob }[] = [];
  URL.createObjectURL = vi.fn((blob: Blob) => {
    const url = `blob:test/${blobs.size}`;
    blobs.set(url, blob);
    return url;
  });
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    files.push({ name: this.download, blob: blobs.get(this.href)! });
  });
  return files;
}

const isExport = (ops: { op: string; args: unknown[] }[]) =>
  ops.some((o) => o.op === 'order' && o.args[0] === 'receipt_date' && (o.args[1] as { ascending: boolean }).ascending);

const exportQueries = (fake: ReturnType<typeof fakeSupabase>) =>
  fake.queries.filter((q) => q.table === 'receipts' && isExport(q.ops));

// Waits for client names to load, which enables the button.
async function downloadButton(): Promise<HTMLButtonElement> {
  const button = (await screen.findByRole('button', { name: 'Download CSV' })) as HTMLButtonElement;
  await waitFor(() => expect(button.disabled).toBe(false));
  return button;
}

describe('CSV export', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = revokeObjectURL;
  });

  test('exports confirmed receipts matching every applied filter', async () => {
    const files = captureDownloads();
    const r = draftReceipt({
      status: 'confirmed',
      vendor: '=HYPERLINK("http://example.test")',
      payment_method: 'debit_card',
      card_brand: 'visa',
      card_last4: '1234',
    });
    const fake = fakeSupabase({}, {
      receipts: (ops) => ({ data: isExport(ops) && ops.find((o) => o.op === 'range')!.args[0] === 0 ? [r] : [], error: null }),
      clients: () => ({ data: [{ id: CLIENT_ID, name: 'Sample Client' }], error: null }),
    });
    renderWith(
      fake,
      `/archive?client=${CLIENT_ID}&vendor=link&from=2026-11-01&to=2026-11-30&status=confirmed&method=debit_card&brand=visa&last4=1234`,
    );
    await screen.findByText('No receipts match.');
    fireEvent.click(await downloadButton());
    await waitFor(() => expect(files).toHaveLength(1));

    const ops = exportQueries(fake)[0]!.ops;
    expect(ops.filter((o) => o.op === 'eq' && o.args[0] === 'status')).toEqual([
      { op: 'eq', args: ['status', 'confirmed'] },
    ]);
    for (const op of [
      { op: 'eq', args: ['client_id', CLIENT_ID] },
      { op: 'ilike', args: ['vendor', '%link%'] },
      { op: 'gte', args: ['receipt_date', '2026-11-01'] },
      { op: 'lte', args: ['receipt_date', '2026-11-30'] },
      { op: 'eq', args: ['payment_method', 'debit_card'] },
      { op: 'eq', args: ['card_brand', 'visa'] },
      { op: 'eq', args: ['card_last4', '1234'] },
      { op: 'range', args: [0, EXPORT_PAGE_SIZE - 1] },
    ]) {
      expect(ops).toContainEqual(op);
    }
    // Oldest first, no date last; the tie-breakers keep offset paging stable.
    expect(ops.filter((o) => o.op === 'order')).toEqual([
      { op: 'order', args: ['receipt_date', { ascending: true, nullsFirst: false }] },
      { op: 'order', args: ['created_at', { ascending: true }] },
      { op: 'order', args: ['id'] },
    ]);

    expect(files[0]!.name).toMatch(/^receipts-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(files[0]!.blob.type).toBe('text/csv;charset=utf-8');
    const text = await files[0]!.blob.text();
    expect(text.split('\r\n')[1]).toBe(
      `"Sample Client","2026-11-20","'=HYPERLINK(""http://example.test"")","12.34","Debit card","Visa","1234"`,
    );
  });

  test('with no status filter the export still asks for confirmed receipts only', async () => {
    const files = captureDownloads();
    const fake = fakeSupabase();
    renderWith(fake, '/archive');
    await screen.findByText('No receipts match.');
    fireEvent.click(await downloadButton());
    await waitFor(() => expect(files).toHaveLength(1));
    expect(exportQueries(fake)[0]!.ops).toContainEqual({ op: 'eq', args: ['status', 'confirmed'] });
  });

  test('the export keeps fetching until a page is empty, even after a short one', async () => {
    const files = captureDownloads();
    const page = (from: number, n: number) =>
      Array.from({ length: n }, (_, i) => draftReceipt({ id: `r-${from + i}`, status: 'confirmed', vendor: `V ${from + i}` }));
    const fake = fakeSupabase({}, {
      receipts: (ops) => {
        if (!isExport(ops)) return { data: [], error: null };
        const [from] = ops.find((o) => o.op === 'range')!.args as [number];
        // A short page is not the end: a hosted row cap below the page size returns one too.
        const sizes = [EXPORT_PAGE_SIZE, 3, 0];
        return { data: page(from, sizes[from / EXPORT_PAGE_SIZE] ?? 0), error: null };
      },
    });
    renderWith(fake, '/archive');
    await screen.findByText('No receipts match.');
    fireEvent.click(await downloadButton());
    await waitFor(() => expect(files).toHaveLength(1));
    const ranges = exportQueries(fake).map((q) => q.ops.find((o) => o.op === 'range')!.args);
    expect(ranges).toEqual([
      [0, EXPORT_PAGE_SIZE - 1],
      [EXPORT_PAGE_SIZE, 2 * EXPORT_PAGE_SIZE - 1],
      [2 * EXPORT_PAGE_SIZE, 3 * EXPORT_PAGE_SIZE - 1],
    ]);
    const lines = (await files[0]!.blob.text()).split('\r\n');
    expect(lines).toHaveLength(EXPORT_PAGE_SIZE + 3 + 2); // header, rows, and the empty string after the last CRLF
    expect(lines.at(-2)).toContain(`"V ${EXPORT_PAGE_SIZE + 2}"`);
  });

  test('with the status filter "To check" the button is disabled and says why', async () => {
    captureDownloads();
    const fake = fakeSupabase();
    renderWith(fake, '/archive?status=draft');
    await screen.findByText('No receipts match.');
    expect((screen.getByRole('button', { name: 'Download CSV' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/Only confirmed receipts are downloaded/)).toBeTruthy();
  });

  test('the button stays disabled when client names could not load', async () => {
    captureDownloads();
    const fake = fakeSupabase({}, { clients: () => ({ data: null, error: { message: 'timeout' } }) });
    renderWith(fake, '/archive');
    await screen.findByText(/Could not load clients/);
    expect((screen.getByRole('button', { name: 'Download CSV' }) as HTMLButtonElement).disabled).toBe(true);
  });

  test('a query error is shown and no file is made', async () => {
    const files = captureDownloads();
    const fake = fakeSupabase({}, {
      receipts: (ops) =>
        isExport(ops) ? { data: null, error: { message: 'permission denied' } } : { data: [], error: null },
    });
    renderWith(fake, '/archive');
    await screen.findByText('No receipts match.');
    fireEvent.click(await downloadButton());
    expect((await screen.findByRole('alert')).textContent).toBe('Could not download receipts: permission denied');
    expect(files).toHaveLength(0);
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect((screen.getByRole('button', { name: 'Download CSV' }) as HTMLButtonElement).disabled).toBe(false);
  });

  test('a thrown error is shown and the button works again', async () => {
    const files = captureDownloads();
    const fake = fakeSupabase({}, {
      receipts: (ops) => {
        if (isExport(ops)) throw new Error('network down');
        return { data: [], error: null };
      },
    });
    renderWith(fake, '/archive');
    await screen.findByText('No receipts match.');
    fireEvent.click(await downloadButton());
    expect((await screen.findByRole('alert')).textContent).toBe('Could not download receipts. Try again.');
    expect(files).toHaveLength(0);
    expect((screen.getByRole('button', { name: 'Download CSV' }) as HTMLButtonElement).disabled).toBe(false);
  });

  test('leaving the page during an export saves no file', async () => {
    const files = captureDownloads();
    let finish: (r: Result) => void = () => {};
    const fake = fakeSupabase({}, {
      receipts: (ops) =>
        isExport(ops)
          ? (new Promise<Result>((resolve) => (finish = resolve)) as unknown as Result)
          : { data: [], error: null },
    });
    const view = renderWith(fake, '/archive');
    await screen.findByText('No receipts match.');
    fireEvent.click(await downloadButton());
    expect(await screen.findByRole('button', { name: 'Preparing…' })).toBeTruthy();
    view.unmount();
    finish({ data: [draftReceipt({ status: 'confirmed' })], error: null });
    await new Promise((r) => setTimeout(r, 20));
    expect(files).toHaveLength(0);
    expect(exportQueries(fake)).toHaveLength(1);
  });
});

describe('money', () => {
  test('parseDollars', () => {
    expect(parseDollars('12')).toBe(1200);
    expect(parseDollars('12.5')).toBe(1250);
    expect(parseDollars('$1,234.56')).toBe(123456);
    expect(parseDollars('')).toBeNull();
    expect(parseDollars('12.345')).toBeUndefined();
    expect(parseDollars('-3')).toBeUndefined();
    expect(parseDollars('abc')).toBeUndefined();
  });
  test('formatting round trip', () => {
    expect(formatCents(123456)).toBe('$1,234.56');
    expect(formatCents(null)).toBe('');
    expect(centsToInput(1205)).toBe('12.05');
  });
});
