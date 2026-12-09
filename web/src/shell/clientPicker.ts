import type { Client } from '../lib/types';

// The client switcher's filter and its recent list, kept on this device. The list
// holds client IDs only, never names: names come from the RLS-scoped clients query.
export const RECENT_KEY = 'crinkl.recentClients';
const RECENT_MAX = 5;

// Case- and accent-insensitive: "José" matches "jose".
export function normalize(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

export type Searchable = { client: Client; key: string };

// Once per loaded list, so a key press is one pass of `includes`.
export function toSearchable(clients: Client[]): Searchable[] {
  return clients.map((client) => ({ client, key: normalize(client.name) }));
}

export function matchClients(list: Searchable[], query: string): Client[] {
  const q = normalize(query.trim());
  return list.filter((s) => s.key.includes(q)).map((s) => s.client);
}

// localStorage can throw (private mode, blocked storage), and the stored value may be
// anything: then there's no recent list.
export function readRecent(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
    if (!Array.isArray(value)) return [];
    return value.filter((id): id is string => typeof id === 'string').slice(0, RECENT_MAX);
  } catch {
    return [];
  }
}

// Newest first, no duplicates, at most RECENT_MAX. Returns the new list even when it
// can't be saved.
export function recordRecent(id: string): string[] {
  const next = [id, ...readRecent().filter((r) => r !== id)].slice(0, RECENT_MAX);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // not saved; the list lasts until reload
  }
  return next;
}

// The recent IDs that are in the loaded list, in recent order. A stale ID, or one
// from another firm on a shared device, shows nothing.
export function recentClients(clients: Client[], ids: string[]): Client[] {
  const byId = new Map(clients.map((c) => [c.id, c]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}
