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
