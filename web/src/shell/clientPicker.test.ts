import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Client } from '../lib/types';
import { matchClients, normalize, readRecent, RECENT_KEY, recentClients, recordRecent, toSearchable } from './clientPicker';

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

const client = (n: number, name: string): Client => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  firm_id: '00000000-0000-4000-8000-0000000000f1',
  name,
  created_by: 'u',
  created_at: '2026-12-08T00:00:00Z',
});
const ids = (n: number) => Array.from({ length: n }, (_, i) => client(i, '').id);

describe('filter', () => {
  test('normalize drops case and accents', () => {
    expect(normalize('José ÑÚÑEZ Café')).toBe('jose nunez cafe');
  });

  test('matches a substring of the name, in list order', () => {
    const list = toSearchable([client(1, 'Northside Bakery'), client(2, 'Café Sur'), client(3, 'South Café')]);
    expect(matchClients(list, 'cafe').map((c) => c.name)).toEqual(['Café Sur', 'South Café']);
    expect(matchClients(list, '  SIDE ').map((c) => c.name)).toEqual(['Northside Bakery']);
    expect(matchClients(list, 'zz')).toEqual([]);
  });
});

describe('recent clients', () => {
  test('newest first, no duplicates, at most 5', () => {
    const [a, b, c, d, e, f] = ids(6) as [string, string, string, string, string, string];
    for (const id of [a, b, c, d, e]) recordRecent(id);
    expect(readRecent()).toEqual([e, d, c, b, a]);
    expect(recordRecent(c)).toEqual([c, e, d, b, a]);
    expect(recordRecent(f)).toEqual([f, c, e, d, b]);
    expect(JSON.parse(localStorage.getItem(RECENT_KEY)!)).toEqual([f, c, e, d, b]);
  });

  test.each([['not json'], ['{"a":1}'], ['"one"'], ['null']])('an invalid stored value %s is ignored', (stored) => {
    localStorage.setItem(RECENT_KEY, stored);
    expect(readRecent()).toEqual([]);
  });

  test('non-string entries are dropped and a long list is cut to 5', () => {
    localStorage.setItem(RECENT_KEY, JSON.stringify([1, 'a', null, 'b', 'c', 'd', 'e', 'f']));
    expect(readRecent()).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  test('a throwing localStorage gives no list and recording still returns one', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(readRecent()).toEqual([]);
    expect(recordRecent('a')).toEqual(['a']);
  });

  test('only IDs in the loaded list show, in recent order', () => {
    const clients = [client(1, 'One'), client(2, 'Two'), client(3, 'Three')];
    expect(recentClients(clients, [clients[2]!.id, 'unknown', clients[0]!.id]).map((c) => c.name)).toEqual(['Three', 'One']);
  });
});
