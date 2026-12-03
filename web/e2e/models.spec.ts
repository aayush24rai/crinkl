// The model files are exactly the official ones (ADR 0016): each file's SHA-256
// matches SHA256SUMS and the hash in its name, the models match the upstream hashes,
// the app loads exactly these files, and the built app serves the same bytes. This
// runs here, not in the unit tests, because it needs Node's crypto and fs, which the
// app's type check leaves out.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { MODEL_FILES } from '../src/ocr/ppocr/models';

const dir = join(import.meta.dirname, '..', 'public', 'models');
const sha256 = (buf: Uint8Array) => createHash('sha256').update(buf).digest('hex');
const UPSTREAM = {
  'ppocrv5-mobile-det.a431985659dc.onnx': 'a431985659dc921974177a95adcfbb90fd9e51989a5e04d70d0b75f597b6e61d',
  'en-ppocrv5-mobile-rec.b5f833dfc5d0.onnx': 'b5f833dfc5d0eb71da397b4efa06ebeee9b431b690a47d6af40d77d8eabc557f',
};
const sums = new Map(
  readFileSync(join(dir, 'SHA256SUMS'), 'utf8')
    .trim()
    .split('\n')
    .map((line): [string, string] => {
      const [hash, name] = line.split(/\s+/);
      return [name!, hash!];
    }),
);
const served = readdirSync(dir).filter((f) => /\.(onnx|json)$/.test(f)).sort();

// The checks for one file, given its bytes: [hash matches SHA256SUMS, name carries it].
function check(name: string, bytes: Uint8Array) {
  const hash = sha256(bytes);
  return [sums.get(name) === hash, name.includes(`.${hash.slice(0, 12)}.`)];
}

test.beforeEach(({ browserName }) => {
  test.skip(browserName !== 'chromium', 'file checks: once is enough');
});

test('every model file is listed in SHA256SUMS, and nothing else is', () => {
  expect(served).toEqual([...sums.keys()].sort());
});

test('each model file matches its SHA-256 and the hash in its name', () => {
  for (const name of served) expect(check(name, readFileSync(join(dir, name))), name).toEqual([true, true]);
});

test('the models are the upstream files', () => {
  for (const [name, hash] of Object.entries(UPSTREAM)) expect(sums.get(name)).toBe(hash);
});

test('a one-byte change fails the check', () => {
  const name = 'en-ppocrv5-mobile-dict.b84774f07e32.json';
  const bytes = Uint8Array.from(readFileSync(join(dir, name)));
  bytes[10] = bytes[10]! ^ 1;
  expect(check(name, bytes)).toEqual([false, false]);
});

test('the app loads exactly these files, and serves them unchanged', async ({ request }) => {
  expect(Object.values(MODEL_FILES).map((p) => p.replace('/models/', '')).sort()).toEqual(served);
  for (const path of Object.values(MODEL_FILES)) {
    const res = await request.get(path);
    expect(res.ok(), path).toBe(true);
    expect(sha256(await res.body()), path).toBe(sums.get(path.replace('/models/', '')));
  }
});

test("the dictionary is the recognizer's 436-entry character list", () => {
  const dict = JSON.parse(readFileSync(join(dir, MODEL_FILES.dict.replace('/models/', '')), 'utf8')) as string[];
  expect(dict).toHaveLength(436);
  expect(dict.slice(0, 10).join('')).toBe('0123456789');
  expect(dict).not.toContain(' '); // the space is added as the last class
});
