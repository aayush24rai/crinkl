// A mocked Supabase project for the Playwright specs. Synthetic data only; no
// real project is contacted. The build must use the same fake origin:
//   VITE_SUPABASE_URL=https://pilot-e2e.supabase.co VITE_SUPABASE_ANON_KEY=e2e-anon npm run test:e2e
import { expect, type BrowserContext, type Page, type Request, type Route } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? '';
export const APP_ORIGIN = 'http://localhost:4173';
// The built OCR worker script. Specs that don't test OCR abort it, so no model or
// runtime file is fetched. Aborting /models/ alone isn't enough: in WebKit a worker's
// requests skip page.route.
export const OCR_WORKER = '**/assets/ppocr.worker-*.js';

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
  uploads: { path: string; body: Buffer; file: Buffer }[]; // body: the request as the browser exposes it; file: the uploaded image
  files: Map<string, Buffer>; // uploaded files by request URL, recorded in the page
  signedExpiries: number[];
  writes: string[]; // "insert receipts", "upload", ...
  cspViolations: string[];
};

function eqFilter(url: URL, column: string): string | null {
  const v = url.searchParams.get(column);
  return v?.startsWith('eq.') ? v.slice(3) : null;
}

// The comparison filters the app sends (eq, gt, gte, lt, lte, is.null) on any
// column. Other operators (ilike) are not applied. Numbers compare as text.
function matchesFilters(row: Row, url: URL): boolean {
  for (const [column, filter] of url.searchParams) {
    if (['select', 'order', 'limit', 'offset'].includes(column)) continue;
    const dot = filter.indexOf('.');
    const op = filter.slice(0, dot);
    const value = filter.slice(dot + 1);
    const cell = row[column] as string | number | null | undefined;
    if (op === 'is') {
      if (value === 'null' && cell !== null && cell !== undefined) return false;
      continue;
    }
    if (!['eq', 'gt', 'gte', 'lt', 'lte'].includes(op)) continue;
    if (cell === null || cell === undefined) return false;
    const a = String(cell);
    if (op === 'eq' && a !== value) return false;
    // Timestamps compare as instants ('…00.000Z' equals '…00Z'), the rest as text.
    const order = a.includes('T') && value.includes('T') ? Date.parse(a) - Date.parse(value) : a < value ? -1 : a > value ? 1 : 0;
    if (op === 'gt' && !(order > 0)) return false;
    if (op === 'gte' && !(order >= 0)) return false;
    if (op === 'lt' && !(order < 0)) return false;
    if (op === 'lte' && !(order <= 0)) return false;
  }
  return true;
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
    if (method === 'GET') {
      const offset = Number(url.searchParams.get('offset') ?? 0);
      const limit = Number(url.searchParams.get('limit') ?? Infinity);
      const rows = matching().filter((r) => matchesFilters(r, url));
      if (url.searchParams.get('order')?.startsWith('id.')) rows.sort((a, b) => (String(a.id) < String(b.id) ? -1 : 1));
      return reply(rows.slice(offset, offset + limit));
    }
    if (method === 'POST') {
      const body = req.postDataJSON() as Row | Row[];
      for (const row of Array.isArray(body) ? body : [body]) {
        state.receipts.push({
          vendor: null,
          receipt_date: null,
          total_cents: null,
          payment_method: null,
          card_last4: null,
          card_brand: null,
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
      const rows = matching().filter((r) => ['status', 'updated_at'].every((c) => (eqFilter(url, c) ?? r[c]) === r[c]));
      // The contract's payment-field checks, as the database enforces them.
      const violates = (r: Row) => {
        const next = { ...r, ...patch };
        const card = next.payment_method === 'credit_card' || next.payment_method === 'debit_card';
        return (
          (next.status === 'confirmed' && next.payment_method === null) ||
          (!card && (next.card_last4 !== null || next.card_brand !== null)) ||
          (next.card_last4 !== null && !/^[0-9]{4}$/.test(String(next.card_last4)))
        );
      };
      if (rows.some(violates)) {
        return reply({ code: '23514', message: 'check constraint violated' }, 400);
      }
      for (const r of rows) Object.assign(r, patch, { updated_at: new Date().toISOString() });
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
    const file = state.files.get(req.url());
    if (!file) return reply({ message: 'e2e mock: upload with no recorded file' }, 500);
    // Where the browser does expose the file part (Chromium), it must be the recorded file.
    const inBody = jpegFromMultipart(body);
    if (inBody.length > 0 && !inBody.equals(file)) return reply({ message: 'e2e mock: recorded file differs' }, 500);
    state.uploads.push({ path: objectPath, body, file });
    state.objects.set(objectPath, file);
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

// When a test ends (or skips) while one of the app's files is mid-fetch, the context
// closes: route.fetch() fails with the close reason ("Test ended."), or route.fulfill()
// finds the fetched body disposed. Nothing waits for that request any more, so it is
// dropped. Every other error still fails the test.
const CONTEXT_CLOSED = /Fetch response has been disposed|Target page, context or browser has been closed|Test ended\./;

export async function mockSupabase(context: BrowserContext): Promise<MockState> {
  expect(SUPABASE_URL, 'set VITE_SUPABASE_URL to the fake origin, see e2e/support.ts').toMatch(/^https:\/\/[a-z0-9-]+\.supabase\.co$/);
  const state: MockState = {
    requests: [],
    blocked: [],
    receipts: [],
    objects: new Map(),
    uploads: [],
    files: new Map(),
    signedExpiries: [],
    writes: [],
    cspViolations: [],
  };
  const csp = productionCsp();
  // WebKit leaves file parts out of a request's post data, so the page hands each
  // FormData file to the test just before fetch sends it. Test-only; the app is unchanged.
  await context.exposeBinding('__e2eRecordFile', (_source, url: string, base64: string) => {
    state.files.set(url, Buffer.from(base64, 'base64'));
  });
  await context.addInitScript(() => {
    const record = (window as unknown as { __e2eRecordFile: (url: string, base64: string) => Promise<void> }).__e2eRecordFile;
    const toBase64 = (blob: Blob) =>
      new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve((reader.result as string).split(',')[1] ?? '');
        reader.readAsDataURL(blob);
      });
    const send = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      if (init?.body instanceof FormData) {
        const url = input instanceof Request ? input.url : String(input);
        for (const value of init.body.values()) if (value instanceof Blob) await record(url, await toBase64(value));
      }
      return send(input, init);
    };
  });
  context.on('request', (req) => state.requests.push(req.url()));
  context.on('console', (msg) => {
    if (msg.text().includes('Content Security Policy')) state.cspViolations.push(msg.text());
  });
  await context.route('**/*', async (route, req) => {
    // WebKit also routes the page's own blob: and data: URLs; they never leave the browser.
    if (!/^https?:/.test(req.url())) return route.continue();
    const origin = new URL(req.url()).origin;
    if (origin === APP_ORIGIN) {
      try {
        const response = await route.fetch();
        return await route.fulfill({ response, headers: { ...response.headers(), 'content-security-policy': csp } });
      } catch (error) {
        if (CONTEXT_CLOSED.test(String(error))) return;
        throw error;
      }
    }
    if (origin === SUPABASE_URL) return handleSupabase(route, req, state);
    state.blocked.push(req.url());
    return route.abort('blockedbyclient');
  });
  return state;
}

// Signs in through the real UI and passes the MFA step, ending on the clients page.
export async function signIn(page: Page) {
  await page.goto('/sign-in');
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
// The default is 900 x 1200; the drawing scales with the size.
export async function syntheticReceiptJpeg(page: Page, width = 900, height = 1200): Promise<Buffer> {
  const dataUrl = await page.evaluate(
    async ([w, h]) => {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#d8d4c8'; // grayish paper, so the contrast stretch has work to do
      ctx.fillRect(0, 0, w, h);
      ctx.scale(w / 900, h / 1200);
      ctx.fillStyle = '#333';
      ctx.font = 'bold 64px sans-serif';
      ctx.fillText('SAMPLE STORE', 120, 160);
      ctx.font = '52px monospace';
      ctx.fillText('11/20/2026', 120, 300);
      ctx.fillText('ITEM        12.00', 120, 440);
      ctx.fillText('TAX          1.00', 120, 540);
      ctx.fillText('TOTAL       13.00', 120, 640);
      const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), 'image/jpeg', 0.92));
      return new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.readAsDataURL(blob);
      });
    },
    [width, height] as const,
  );
  return Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
}

// A 1200 x 1600 synthetic photo: a light receipt at RECEIPT_ON_STRIPES on a busy
// striped surface, the kind of background that turns OCR into noise.
export const RECEIPT_ON_STRIPES = { x: 300, y: 200, width: 600, height: 1200 };

export async function receiptOnStripesJpeg(page: Page): Promise<Buffer> {
  const dataUrl = await page.evaluate(async (r) => {
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 1600;
    const ctx = canvas.getContext('2d')!;
    for (let x = 0; x < 1200; x += 12) {
      ctx.fillStyle = '#2a2a2a';
      ctx.fillRect(x, 0, 6, 1600);
      ctx.fillStyle = '#a8a8a8';
      ctx.fillRect(x + 6, 0, 6, 1600);
    }
    ctx.fillStyle = '#f2f0ea';
    ctx.fillRect(r.x, r.y, r.width, r.height);
    ctx.fillStyle = '#333';
    ctx.font = 'bold 48px sans-serif';
    ctx.fillText('SAMPLE STORE', r.x + 60, r.y + 120);
    ctx.font = '40px monospace';
    ['11/20/2026', 'ITEM      12.00', 'TAX        1.00', 'TOTAL     13.00'].forEach((line, i) =>
      ctx.fillText(line, r.x + 60, r.y + 260 + i * 110),
    );
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), 'image/jpeg', 0.92));
    return new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.readAsDataURL(blob);
    });
  }, RECEIPT_ON_STRIPES);
  return Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
}

// Reads width and height from the JPEG's start-of-frame segment.
export function jpegSize(jpeg: Buffer) {
  let i = 2;
  while (i < jpeg.length) {
    const marker = jpeg[i + 1]!;
    const length = jpeg.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xc3) return { height: jpeg.readUInt16BE(i + 5), width: jpeg.readUInt16BE(i + 7) };
    i += 2 + length;
  }
  throw new Error('no SOF segment');
}

// Inserts an APP1 Exif segment with only an Orientation tag (6: rotate 90 degrees
// clockwise to display), as phone cameras write for a portrait photo.
export function withOrientation(jpeg: Buffer, orientation: number): Buffer {
  const tiff = Buffer.alloc(8 + 2 + 12 + 4);
  tiff.write('MM', 0, 'ascii');
  tiff.writeUInt16BE(42, 2);
  tiff.writeUInt32BE(8, 4);
  tiff.writeUInt16BE(1, 8);
  tiff.writeUInt16BE(0x0112, 10); // Orientation
  tiff.writeUInt16BE(3, 12); // SHORT
  tiff.writeUInt32BE(1, 14);
  tiff.writeUInt16BE(orientation, 18);
  return insertExif(jpeg, tiff);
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

  return insertExif(jpeg, tiff);
}

// Converts a JPEG to HEIC with macOS `sips`, writing into `dir` (the test's output
// folder, which is not committed). Null where sips isn't available (Linux CI).
export function heicWithSips(jpeg: Buffer, dir: string): Buffer | null {
  if (!existsSync('/usr/bin/sips')) return null;
  const input = join(dir, 'source.jpg');
  const output = join(dir, 'photo.heic');
  writeFileSync(input, jpeg);
  execFileSync('/usr/bin/sips', ['-s', 'format', 'heic', input, '--out', output], { stdio: 'ignore' });
  return readFileSync(output);
}

export const EXIF_HEADER = Buffer.from('Exif\0\0', 'binary');

// Inserts `tiff` as an APP1 Exif segment right after SOI.
function insertExif(jpeg: Buffer, tiff: Buffer): Buffer {
  const payload = Buffer.concat([EXIF_HEADER, tiff]);
  const segment = Buffer.alloc(4);
  segment.writeUInt16BE(0xffe1, 0);
  segment.writeUInt16BE(payload.length + 2, 2);
  return Buffer.concat([jpeg.subarray(0, 2), segment, payload, jpeg.subarray(2)]);
}
