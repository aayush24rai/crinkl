// A mocked Supabase project for the Playwright specs. Synthetic data only; no
// real project is contacted. The build must use the same fake origin:
//   VITE_SUPABASE_URL=https://pilot-e2e.supabase.co VITE_SUPABASE_ANON_KEY=e2e-anon npm run test:e2e
import { expect, type BrowserContext, type Page, type Request, type Route } from '@playwright/test';
import { readFileSync } from 'node:fs';

export const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? '';
export const APP_ORIGIN = 'http://localhost:4173';

const USER_ID = '00000000-0000-4000-8000-000000000001';
const FIRM_ID = '00000000-0000-4000-8000-0000000000f1';
export const CLIENT = { id: '00000000-0000-4000-8000-0000000000c1', firm_id: FIRM_ID, name: 'Sample Client' };

type Row = Record<string, unknown>;

const b64url = (s: string) => Buffer.from(s).toString('base64url');

function jwt(aal: 'aal1' | 'aal2') {
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    sub: USER_ID,
    role: 'authenticated',
    aud: 'authenticated',
    aal,
    amr: aal === 'aal2' ? [{ method: 'totp', timestamp: now }, { method: 'password', timestamp: now }] : [{ method: 'password', timestamp: now }],
    session_id: 'session-e2e',
    iat: now,
    exp: now + 3600,
  };
  return `${b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))}.${b64url(JSON.stringify(payload))}.sig`;
}

const user = {
  id: USER_ID,
  aud: 'authenticated',
  role: 'authenticated',
  email: 'staff@example.test',
  app_metadata: { provider: 'email' },
  user_metadata: { password_changed_at: '2026-11-29T00:00:00Z' },
  created_at: '2026-11-29T00:00:00Z',
  factors: [
    {
      id: 'factor-e2e',
      factor_type: 'totp',
      status: 'verified',
      friendly_name: 'Authenticator app',
      created_at: '2026-11-29T00:00:00Z',
      updated_at: '2026-11-29T00:00:00Z',
    },
  ],
};

function session(aal: 'aal1' | 'aal2') {
  return {
    access_token: jwt(aal),
    refresh_token: `refresh-${aal}`,
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user,
  };
}

// Everything the specs need to inspect after a run.
export type MockState = {
  requests: string[]; // every URL the page or its workers requested
  blocked: string[]; // requests to any origin other than the app and Supabase
  receipts: Row[];
  objects: Map<string, Buffer>;
  uploads: { path: string; body: Buffer }[];
  signedExpiries: number[];
  writes: string[]; // "insert receipts", "upload", ...
  cspViolations: string[];
};

function eqFilter(url: URL, column: string): string | null {
  const v = url.searchParams.get(column);
  return v?.startsWith('eq.') ? v.slice(3) : null;
}

async function handleSupabase(route: Route, req: Request, state: MockState) {
  const url = new URL(req.url());
  const path = url.pathname;
  const method = req.method();

  if (method === 'OPTIONS') {
    return route.fulfill({
      status: 204,
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': '*',
        'access-control-allow-methods': '*',
      },
    });
  }
  const cors = { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*' };
  const reply = (body: unknown, status = 200) =>
    route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });

  // Auth
  if (path === '/auth/v1/token' && url.searchParams.get('grant_type') === 'password') return reply(session('aal1'));
  if (path === '/auth/v1/user') return reply(user);
  if (/^\/auth\/v1\/factors\/[^/]+\/challenge$/.test(path)) {
    return reply({ id: 'challenge-e2e', type: 'totp', expires_at: Math.floor(Date.now() / 1000) + 300 });
  }
  if (/^\/auth\/v1\/factors\/[^/]+\/verify$/.test(path)) return reply(session('aal2'));
  if (path === '/auth/v1/logout') return route.fulfill({ status: 204, headers: cors });

  // Data API
  if (path === '/rest/v1/firm_members') return reply([{ firm_id: FIRM_ID }]);
  if (path === '/rest/v1/firms') return reply([{ id: FIRM_ID, name: 'Sample Firm' }]);
  if (path === '/rest/v1/clients') {
    const id = eqFilter(url, 'id');
    return reply(id ? [CLIENT].filter((c) => c.id === id) : [CLIENT]);
  }
  if (path === '/rest/v1/receipts') {
    const id = eqFilter(url, 'id');
    const matching = () => state.receipts.filter((r) => !id || r.id === id);
    if (method === 'GET') return reply(matching());
    if (method === 'POST') {
      const body = req.postDataJSON() as Row | Row[];
      for (const row of Array.isArray(body) ? body : [body]) {
        state.receipts.push({
          vendor: null,
          receipt_date: null,
          total_cents: null,
          status: 'draft',
          created_by: USER_ID,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          ...row,
        });
      }
      state.writes.push('insert receipts');
      return route.fulfill({ status: 201, headers: cors });
    }
    if (method === 'PATCH') {
      const patch = req.postDataJSON() as Row;
      const rows = matching().filter((r) => eqFilter(url, 'status') === null || r.status === eqFilter(url, 'status'));
      for (const r of rows) Object.assign(r, patch);
      state.writes.push('update receipts');
      return reply(rows);
    }
    if (method === 'DELETE') {
      const gone = matching();
      state.receipts = state.receipts.filter((r) => !gone.includes(r));
      state.writes.push('delete receipts');
      return reply(gone);
    }
  }

  // Storage
  const signMany = path === '/storage/v1/object/sign/receipts';
  if (signMany && method === 'POST') {
    const { expiresIn, paths } = req.postDataJSON() as { expiresIn: number; paths: string[] };
    state.signedExpiries.push(expiresIn);
    return reply(paths.map((p) => ({ path: p, signedURL: `/object/sign/receipts/${p}?token=e2e`, error: null })));
  }
  if (path.startsWith('/storage/v1/object/sign/receipts/')) {
    const objectPath = decodeURIComponent(path.slice('/storage/v1/object/sign/receipts/'.length));
    if (method === 'POST') {
      const { expiresIn } = req.postDataJSON() as { expiresIn: number };
      state.signedExpiries.push(expiresIn);
      if (!state.objects.has(objectPath)) return reply({ statusCode: '404', error: 'not_found', message: 'Object not found' }, 400);
      return reply({ signedURL: `/object/sign/receipts/${objectPath}?token=e2e` });
    }
    const object = state.objects.get(objectPath);
    if (!object) return route.fulfill({ status: 404, headers: cors });
    return route.fulfill({ status: 200, headers: cors, contentType: 'image/jpeg', body: object });
  }
  if (path.startsWith('/storage/v1/object/receipts/') && method === 'POST') {
    const objectPath = decodeURIComponent(path.slice('/storage/v1/object/receipts/'.length));
    const body = req.postDataBuffer() ?? Buffer.alloc(0);
    state.uploads.push({ path: objectPath, body });
    state.objects.set(objectPath, jpegFromMultipart(body));
    state.writes.push('upload');
    return reply({ Key: `receipts/${objectPath}`, Id: 'object-e2e' });
  }
  if (path === '/storage/v1/object/receipts' && method === 'DELETE') {
    const { prefixes } = req.postDataJSON() as { prefixes: string[] };
    for (const p of prefixes) state.objects.delete(p);
    state.writes.push('remove');
    return reply(prefixes.map((name) => ({ name })));
  }

  return reply({ message: `e2e mock: unhandled ${method} ${path}` }, 501);
}

// The upload is multipart form data; the image is the bytes from the JPEG SOI
// marker to the last EOI marker.
export function jpegFromMultipart(body: Buffer): Buffer {
  const start = body.indexOf(Buffer.from([0xff, 0xd8, 0xff]));
  const end = body.lastIndexOf(Buffer.from([0xff, 0xd9]));
  return start >= 0 && end > start ? body.subarray(start, end + 2) : Buffer.alloc(0);
}

// The CSP from public/_headers (what Cloudflare Pages serves), pointed at the fake
// Supabase origin. `vite preview` doesn't serve _headers, so the specs add it.
function productionCsp(): string {
  const headers = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8');
  const line = headers.split('\n').find((l) => l.trim().startsWith('Content-Security-Policy:'));
  if (!line) throw new Error('no CSP in public/_headers');
  return line
    .trim()
    .slice('Content-Security-Policy:'.length)
    .trim()
    .replace(/https:\/\/[a-z0-9]+\.supabase\.co/g, SUPABASE_URL);
}

export async function mockSupabase(context: BrowserContext): Promise<MockState> {
  expect(SUPABASE_URL, 'set VITE_SUPABASE_URL to the fake origin, see e2e/support.ts').toMatch(/^https:\/\/[a-z0-9-]+\.supabase\.co$/);
  const state: MockState = {
    requests: [],
    blocked: [],
    receipts: [],
    objects: new Map(),
    uploads: [],
    signedExpiries: [],
    writes: [],
    cspViolations: [],
  };
  const csp = productionCsp();
  context.on('request', (req) => state.requests.push(req.url()));
  context.on('console', (msg) => {
    if (msg.text().includes('Content Security Policy')) state.cspViolations.push(msg.text());
  });
  await context.route('**/*', async (route, req) => {
    const origin = new URL(req.url()).origin;
    if (origin === APP_ORIGIN) {
      const response = await route.fetch();
      return route.fulfill({ response, headers: { ...response.headers(), 'content-security-policy': csp } });
    }
    if (origin === SUPABASE_URL) return handleSupabase(route, req, state);
    state.blocked.push(req.url());
    return route.abort('blockedbyclient');
  });
  return state;
}

// Signs in through the real UI and passes the MFA step, ending on the clients page.
export async function signIn(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Sign in to Crinkl' })).toBeVisible();
  await page.getByLabel('Email').fill('staff@example.test');
  await page.getByLabel('Password').fill('synthetic-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Enter your code' })).toBeVisible();
  await page.getByLabel('6-digit code from the app').fill('123456');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'Clients' })).toBeVisible();
}

// Draws a synthetic receipt on a canvas in the page and returns it as JPEG bytes.
export async function syntheticReceiptJpeg(page: Page): Promise<Buffer> {
  const bytes = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 900;
    canvas.height = 1200;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#d8d4c8'; // grayish paper, so the contrast stretch has work to do
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#333';
    ctx.font = 'bold 64px sans-serif';
    ctx.fillText('SAMPLE STORE', 120, 160);
    ctx.font = '52px monospace';
    ctx.fillText('11/20/2026', 120, 300);
    ctx.fillText('ITEM        12.00', 120, 440);
    ctx.fillText('TAX          1.00', 120, 540);
    ctx.fillText('TOTAL       13.00', 120, 640);
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), 'image/jpeg', 0.92));
    return Array.from(new Uint8Array(await blob.arrayBuffer()));
  });
  return Buffer.from(bytes);
}

// Inserts an APP1 Exif segment right after SOI: IFD0 with an ImageDescription
// holding `canary` and a GPS IFD with a latitude. Synthetic values only.
export function withExif(jpeg: Buffer, canary: string): Buffer {
  const desc = Buffer.from(`${canary}\0`, 'ascii');
  // TIFF big-endian. Layout: header(8) | IFD0 (2 entries) | GPS IFD (2 entries) | data
  const ifd0At = 8;
  const ifd0Size = 2 + 2 * 12 + 4;
  const gpsAt = ifd0At + ifd0Size;
  const gpsSize = 2 + 2 * 12 + 4;
  const descAt = gpsAt + gpsSize;
  const latAt = descAt + desc.length;
  const tiff = Buffer.alloc(latAt + 24);
  tiff.write('MM', 0, 'ascii');
  tiff.writeUInt16BE(42, 2);
  tiff.writeUInt32BE(ifd0At, 4);
  let p = ifd0At;
  const entry = (tag: number, type: number, count: number, value: number) => {
    tiff.writeUInt16BE(tag, p);
    tiff.writeUInt16BE(type, p + 2);
    tiff.writeUInt32BE(count, p + 4);
    tiff.writeUInt32BE(value, p + 8);
    p += 12;
  };
  tiff.writeUInt16BE(2, p);
  p += 2;
  entry(0x010e, 2, desc.length, descAt); // ImageDescription
  entry(0x8825, 4, 1, gpsAt); // GPSInfo IFD pointer
  tiff.writeUInt32BE(0, p);
  p = gpsAt;
  tiff.writeUInt16BE(2, p);
  p += 2;
  tiff.writeUInt16BE(0x0001, p); // GPSLatitudeRef 'N'
  tiff.writeUInt16BE(2, p + 2);
  tiff.writeUInt32BE(2, p + 4);
  tiff.write('N\0', p + 8, 'ascii');
  p += 12;
  entry(0x0002, 5, 3, latAt); // GPSLatitude, 3 rationals
  tiff.writeUInt32BE(0, p);
  desc.copy(tiff, descAt);
  [12, 1, 34, 1, 56, 1].forEach((v, i) => tiff.writeUInt32BE(v, latAt + i * 4));

  const payload = Buffer.concat([Buffer.from('Exif\0\0', 'binary'), tiff]);
  const segment = Buffer.alloc(4);
  segment.writeUInt16BE(0xffe1, 0);
  segment.writeUInt16BE(payload.length + 2, 2);
  return Buffer.concat([jpeg.subarray(0, 2), segment, payload, jpeg.subarray(2)]);
}
