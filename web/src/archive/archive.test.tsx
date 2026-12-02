import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { centsToInput, formatCents, parseDollars } from '../receipts/money';
import { CLIENT_ID, draftReceipt, fakeSupabase } from '../test/fakeSupabase';
import { renderWith } from '../test/render';
import { likePattern } from './ArchivePage';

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
