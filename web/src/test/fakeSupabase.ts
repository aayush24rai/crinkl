// A fake Supabase client for tests: records every call in order and answers
// queries from per-table handlers. Synthetic data only.
import { vi } from 'vitest';
import type { Supabase } from '../lib/supabase';

export type Op = { op: string; args: unknown[] };
export type Result = { data: unknown; error: { message: string; code?: string; details?: string } | null };
export type TableHandler = (ops: Op[]) => Result;

export type AuthSetup = {
  signedIn?: boolean;
  verifiedFactor?: boolean;
  unverifiedFactor?: boolean;
  aal?: 'aal1' | 'aal2';
  passwordChanged?: boolean;
};

export const USER_ID = '00000000-0000-4000-8000-000000000001';
export const FIRM_ID = '00000000-0000-4000-8000-0000000000f1';
export const CLIENT_ID = '00000000-0000-4000-8000-0000000000c1';

const ok = (data: unknown): Result => ({ data, error: null });

export function fakeSupabase(auth: AuthSetup = {}, tables: Record<string, TableHandler> = {}) {
  const log: string[] = [];
  const queries: { table: string; ops: Op[] }[] = [];
  const {
    signedIn = true,
    verifiedFactor = true,
    unverifiedFactor = false,
    aal = 'aal2',
    passwordChanged = true,
  } = auth;

  const user = {
    id: USER_ID,
    user_metadata: passwordChanged ? { password_changed_at: '2026-11-29T00:00:00Z' } : {},
  };
  const factors = [
    ...(verifiedFactor ? [{ id: 'factor-verified', factor_type: 'totp', status: 'verified' }] : []),
    ...(unverifiedFactor ? [{ id: 'factor-unverified', factor_type: 'totp', status: 'unverified' }] : []),
  ];

  const handlers: Record<string, TableHandler> = {
    firm_members: () => ok([{ firm_id: FIRM_ID }]),
    clients: () => ok([]),
    receipts: () => ok([]),
    ...tables,
  };

  function builder(table: string) {
    const ops: Op[] = [];
    const proxy: object = new Proxy(
      {},
      {
        get(_, prop) {
          if (prop === 'then') {
            return (resolve: (r: Result) => unknown, reject: (e: unknown) => unknown) => {
              const write = ops.find((o) => ['insert', 'update', 'delete'].includes(o.op));
              log.push(`db:${table}:${write?.op ?? 'select'}`);
              queries.push({ table, ops });
              const handler = handlers[table] ?? (() => ok([]));
              return Promise.resolve(handler(ops)).then(resolve, reject);
            };
          }
          return (...args: unknown[]) => {
            ops.push({ op: String(prop), args });
            return proxy;
          };
        },
      },
    );
    return proxy;
  }

  const storageFns = {
    upload: vi.fn<(path: string, body: Blob, opts?: unknown) => Promise<Result>>(async (path) => {
      log.push('storage:upload');
      return ok({ path });
    }),
    remove: vi.fn<(paths: string[]) => Promise<Result>>(async () => {
      log.push('storage:remove');
      return ok([]);
    }),
    createSignedUrl: vi.fn<(path: string, expiresIn: number) => Promise<Result>>(async (path) => {
      log.push('storage:createSignedUrl');
      return ok({ signedUrl: `https://fake.supabase.test/signed/${path}` });
    }),
    createSignedUrls: vi.fn<(paths: string[], expiresIn: number) => Promise<Result>>(async (paths) => {
      log.push('storage:createSignedUrls');
      return ok(paths.map((p) => ({ path: p, signedUrl: `https://fake.supabase.test/signed/${p}`, error: null })));
    }),
    getPublicUrl: vi.fn(() => {
      throw new Error('getPublicUrl must never be called');
    }),
  };

  const authListeners: (() => void)[] = [];
  const authApi = {
    getSession: vi.fn(async () => ok({ session: signedIn ? { user } : null })),
    onAuthStateChange: vi.fn((listener: () => void) => {
      authListeners.push(listener);
      return { data: { subscription: { unsubscribe: () => {} } } };
    }),
    signInWithPassword: vi.fn(async () => ok({})),
    signOut: vi.fn(async (_opts?: { scope?: string }) => {
      log.push(`auth:signOut:${_opts?.scope ?? 'local'}`);
      return { error: null };
    }),
    updateUser: vi.fn<(attrs: unknown) => Promise<Result>>(async () => {
      log.push('auth:updateUser');
      return ok({ user });
    }),
    mfa: {
      listFactors: vi.fn(async () => ok({ all: factors, totp: factors.filter((f) => f.status === 'verified') })),
      getAuthenticatorAssuranceLevel: vi.fn(async () =>
        ok({ currentLevel: aal, nextLevel: verifiedFactor ? 'aal2' : 'aal1' }),
      ),
      unenroll: vi.fn(async (_p: { factorId: string }) => {
        log.push(`mfa:unenroll:${_p.factorId}`);
        return ok({});
      }),
      enroll: vi.fn(async () => {
        log.push('mfa:enroll');
        return ok({
          id: 'factor-new',
          type: 'totp',
          totp: { qr_code: 'data:image/svg+xml;utf-8,<svg xmlns="http://www.w3.org/2000/svg"></svg>', secret: 'FAKESECRET', uri: 'otpauth://fake' },
        });
      }),
      challengeAndVerify: vi.fn(async () => ok({})),
    },
  };

  const client = {
    auth: authApi,
    from: vi.fn((table: string) => builder(table)),
    storage: { from: vi.fn(() => storageFns) },
  };

  // Fires an auth event (token refresh, tab shown again) as Supabase would.
  const emitAuthEvent = () => authListeners.forEach((l) => l());

  return {
    client: client as unknown as Supabase,
    auth: authApi,
    storage: storageFns,
    from: client.from,
    log,
    queries,
    emitAuthEvent,
  };
}

export type FakeSupabase = ReturnType<typeof fakeSupabase>;

export function draftReceipt(overrides: Record<string, unknown> = {}) {
  const id = '00000000-0000-4000-8000-0000000000a1';
  return {
    id,
    firm_id: FIRM_ID,
    client_id: CLIENT_ID,
    vendor: 'Sample Hardware',
    receipt_date: '2026-11-20',
    total_cents: 1234,
    payment_method: null,
    card_last4: null,
    card_brand: null,
    status: 'draft',
    storage_path: `${FIRM_ID}/${CLIENT_ID}/${id}.jpg`,
    created_by: USER_ID,
    created_at: '2026-11-20T00:00:00Z',
    updated_at: '2026-11-20T00:00:00Z',
    ...overrides,
  };
}
