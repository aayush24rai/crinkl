// Local OCR benchmark: runs the app's own receipt finder, OCR and parser in a real
// browser against `npm run dev`, then prints aggregate counts only. It is for the
// developer's machine: private receipts never leave it, and nothing is written to disk.
//
//   npm run dev &
//   node scripts/ocr-bench.mjs --private ~/dev/crinkl-private --synthetic 40 --browser chromium
//
// --private DIR   a folder with truth.json: [{ "file", "vendor", "receipt_date",
//                 "total_cents", "payment_method", "card_brand", "card_last4" }, ...]
// --synthetic N   N receipts drawn in the page from a seeded generator (default 40)
// --browser B     chromium, webkit or both (default both)
// --cutoffs D,C   the drop and check cut-offs to report at (default: the parser's)
// --base URL      the dev server (default http://localhost:5173)
// --vendor-reasons counts what happened to the line holding each private receipt's
//                 true vendor (picked, skipped by which rule, beaten by which rule)
// --leak-test     prints one private truth value on purpose, to prove the leak check
//
// Private results are compared in memory. Before anything is printed, the output is
// searched for every private truth value; if one is found, nothing is printed and
// the run fails.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium, webkit } from '@playwright/test';

const FIELDS = ['vendor', 'receipt_date', 'total_cents', 'payment_method', 'card_brand', 'card_last4'];

function args(argv) {
  const out = { synthetic: 40, browser: 'both', base: 'http://localhost:5173', seed: 1 };
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i].replace(/^--/, '');
    if (key === 'leak-test') out.leakTest = true;
    else if (key === 'vendor-reasons') out.vendorReasons = true;
    else out[key] = argv[++i];
  }
  out.synthetic = Number(out.synthetic);
  out.seed = Number(out.seed);
  return out;
}

// Errors never print their message: a JSON error quotes the truth file, and a
// missing-file error names a private photo.
function quit(message) {
  console.error(message);
  process.exit(1);
}
process.on('uncaughtException', () => quit('Benchmark failed. Nothing printed.'));
process.on('unhandledRejection', () => quit('Benchmark failed. Nothing printed.'));

const opts = args(process.argv.slice(2));
// The page holds the private photos, so its code must come from the local dev server.
if (!['localhost', '127.0.0.1'].includes(new URL(opts.base).hostname)) quit('--base must be a localhost dev server.');
function loadPrivate(dir) {
  let truths;
  try {
    truths = JSON.parse(readFileSync(join(dir, 'truth.json'), 'utf8'));
  } catch {
    quit('Could not read truth.json in the private folder.');
  }
  return truths.map((t, i) => {
    try {
      return { ...t, bytes: readFileSync(join(dir, t.file)) };
    } catch {
      return quit(`Could not read the photo for private entry ${i}.`);
    }
  });
}
const privateSet = opts.private ? loadPrivate(resolve(opts.private)) : [];

const normVendor = (v) => (v ?? '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
const same = (field, a, b) => (field === 'vendor' ? normVendor(a) === normVendor(b) : a === b);

// One page run: every receipt read by the app's own code. Returns per receipt the
// found fields (value, confidence, check) and the time OCR took.
async function runBrowser(type) {
  const browser = await type.launch();
  const page = await browser.newPage();
  await page.route(`${opts.base}/__bench`, (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>bench</title>' }),
  );
  await page.route(`${opts.base}/__bench/private/*`, (route) => {
    const i = Number(route.request().url().split('/').pop());
    return route.fulfill({ contentType: 'image/jpeg', body: privateSet[i].bytes });
  });
  await page.goto(`${opts.base}/__bench`);
  const result = await page.evaluate(
    async ({ privateCount, synthetic, seed }) => {
      /* global document */
      const { readLines, stopOcr } = await import('/src/ocr/worker.ts');
      const { CHECK_BELOW, DROP_BELOW, findFields, localToday, vendorReasons } = await import('/src/ocr/parse.ts');
      const { findReceipt } = await import('/src/photo/autoCrop.ts');
      const { FULL_CROP } = await import('/src/photo/math.ts');

      let s = seed >>> 0;
      const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
      const pick = (a) => a[Math.floor(rand() * a.length)];
      const STORES = ['NORTHWIND MARKET', 'BLUE HERON CAFE', 'MAPLE HARDWARE', 'SAMPLE STORE', 'CEDAR PHARMACY', 'RIVERSIDE DELI', 'OAK STREET BOOKS', 'SUMMIT GROCERY'];
      const pad = (n) => String(n).padStart(2, '0');

      // A synthetic receipt photo and its truth. Fictional stores, random amounts.
      function synth() {
        const W = 1200, H = 1600;
        const canvas = document.createElement('canvas');
        canvas.width = W;
        canvas.height = H;
        const ctx = canvas.getContext('2d');
        const busy = rand() < 0.5;
        ctx.fillStyle = '#3a3a3a';
        ctx.fillRect(0, 0, W, H);
        if (busy) for (let x = 0; x < W; x += 14) { ctx.fillStyle = '#9a9a9a'; ctx.fillRect(x, 0, 6, H); }
        const store = pick(STORES);
        const y = 2026, m = 1 + Math.floor(rand() * 11), d = 1 + Math.floor(rand() * 28);
        const iso = `${y}-${pad(m)}-${pad(d)}`;
        const dateText = pick([`${pad(m)}/${pad(d)}/${String(y).slice(2)}`, `${pad(m)}/${pad(d)}/${y}`, iso]);
        const items = Array.from({ length: 2 + Math.floor(rand() * 5) }, () => 100 + Math.floor(rand() * 3000));
        const sub = items.reduce((a, b) => a + b, 0);
        const tax = Math.round(sub * 0.0625);
        const total = sub + tax;
        const money = (c) => (c / 100).toFixed(2);
        const last4 = String(Math.floor(rand() * 10000)).padStart(4, '0');
        const pay = pick([
          { line: `VISA CREDIT ************${last4}`, method: 'credit_card', brand: 'visa', last4 },
          { line: `MASTERCARD DEBIT XXXX${last4}`, method: 'debit_card', brand: 'mastercard', last4 },
          { line: `AMEX ***********${last4}`, method: 'credit_card', brand: 'amex', last4 },
          { line: 'CASH', method: 'cash', brand: null, last4: null },
        ]);
        const font = pick(['monospace', 'sans-serif']);
        // Every other receipt is hard: faded ink, smaller and softer, more tilt.
        const hard = rand() < 0.5;
        const ink = hard ? 110 + Math.floor(rand() * 60) : 40 + Math.floor(rand() * 70);
        const scale = hard ? 0.55 + rand() * 0.3 : 1;
        ctx.save();
        ctx.translate(W / 2, H / 2);
        ctx.rotate(((rand() - 0.5) * (hard ? 12 : 6) * Math.PI) / 180);
        ctx.scale(scale, scale);
        ctx.translate(-300, -650);
        ctx.fillStyle = '#f3f1ea';
        ctx.fillRect(0, 0, 600, 1300);
        ctx.fillStyle = `rgb(${ink},${ink},${ink})`;
        let row = 90;
        const text = (t, size = 26, bold = false, x = 40) => {
          ctx.font = `${bold ? 'bold ' : ''}${size}px ${font}`;
          ctx.fillText(t, x, row);
          row += size * 1.6;
        };
        text(store, 40, true);
        text('123 MAIN ST  SPRINGFIELD');
        text(`${dateText}  ${pad(Math.floor(rand() * 12) + 8)}:${pad(Math.floor(rand() * 60))}`);
        row += 20;
        items.forEach((c, i) => text(`ITEM ${i + 1}`.padEnd(18) + money(c).padStart(8)));
        row += 10;
        text('SUBTOTAL'.padEnd(18) + money(sub).padStart(8));
        text('TAX'.padEnd(18) + money(tax).padStart(8));
        text('TOTAL'.padEnd(18) + money(total).padStart(8), 30, true);
        text(pay.line);
        text('THANK YOU');
        ctx.restore();
        if (hard) {
          // A soft, low-resolution photo: drawn down to a third, then back up.
          const small = document.createElement('canvas');
          small.width = W / 3;
          small.height = H / 3;
          small.getContext('2d').drawImage(canvas, 0, 0, W / 3, H / 3);
          ctx.drawImage(small, 0, 0, W, H);
        }
        // Sensor noise.
        const img = ctx.getImageData(0, 0, W, H);
        for (let i = 0; i < img.data.length; i += 4) {
          const n = (rand() - 0.5) * 30;
          img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
        }
        ctx.putImageData(img, 0, 0);
        const truth = { hard, vendor: store, receipt_date: iso, total_cents: total, payment_method: pay.method, card_brand: pay.brand, card_last4: pay.last4 };
        return new Promise((ok) => canvas.toBlob((b) => ok({ blob: b, truth }), 'image/jpeg', 0.9));
      }

      const today = localToday();
      async function read(blob) {
        const crop = (await findReceipt(blob)) ?? FULL_CROP;
        const t0 = performance.now();
        const lines = await readLines(blob, crop);
        const ms = performance.now() - t0;
        // The lines' text stays in memory for the reason count; it is never printed.
        return { ms, found: findFields(lines, today), vendorLines: vendorReasons(lines) };
      }

      const warm = await synth();
      const cold = await read(warm.blob);
      const out = { coldMs: cold.ms, cutoffs: [DROP_BELOW, CHECK_BELOW], private: [], synthetic: [] };
      for (let i = 0; i < privateCount; i++) {
        const blob = await (await fetch(`/__bench/private/${i}`)).blob();
        out.private.push(await read(blob));
      }
      for (let i = 0; i < synthetic; i++) {
        const { blob, truth } = await synth();
        out.synthetic.push({ ...(await read(blob)), truth });
      }
      await stopOcr();
      return out;
    },
    { privateCount: privateSet.length, synthetic: opts.synthetic, seed: opts.seed },
  );
  await browser.close();
  return result;
}

// correct / wrong / empty for one field, with the confidence it was found at.
function outcome(field, found, truth) {
  const f = found[field];
  if (!f) return { kind: truth == null ? 'none' : 'empty' };
  return { kind: same(field, f.value, truth) ? 'correct' : 'wrong', confidence: f.confidence, check: !!f.check };
}

function score(results, truths, drop, check) {
  const rows = {};
  for (const field of FIELDS) {
    const r = { correct: 0, correctMarked: 0, wrong: 0, wrongMarked: 0, empty: 0, none: 0, dropped: 0 };
    results.forEach((res, i) => {
      const o = outcome(field, res.found, truths[i][field]);
      if (o.kind === 'empty' || o.kind === 'none') return void r[o.kind]++;
      if (o.confidence < drop) {
        if (o.kind === 'correct') r.dropped++;
        r[truths[i][field] == null ? 'none' : 'empty']++;
        return;
      }
      r[o.kind]++;
      if (o.check || o.confidence < check) r[`${o.kind}Marked`]++;
    });
    rows[field] = r;
  }
  return rows;
}

function confidences(results, truths) {
  const correct = [], wrong = [];
  results.forEach((res, i) =>
    FIELDS.forEach((field) => {
      const o = outcome(field, res.found, truths[i][field]);
      if (o.kind === 'correct') correct.push(o.confidence);
      if (o.kind === 'wrong') wrong.push(o.confidence);
    }),
  );
  return { correct, wrong };
}

// The spec's rule: DROP_BELOW is the highest value that drops no correct field;
// CHECK_BELOW is the lowest value that marks every wrong prefill.
function recommend({ correct, wrong }) {
  const drop = correct.length ? Math.floor(Math.min(...correct)) : 50;
  const check = wrong.length ? Math.floor(Math.max(...wrong)) + 1 : drop;
  const marked = correct.filter((c) => c < check).length;
  return { drop, check, correctMarkedShare: correct.length ? marked / correct.length : 0 };
}

function histogram(values) {
  const buckets = [0, 50, 60, 70, 80, 90, 95];
  return buckets
    .map((lo, i) => {
      const hi = buckets[i + 1] ?? 101;
      return `${lo}-${hi - 1}:${values.filter((v) => v >= lo && v < hi).length}`;
    })
    .join(' ');
}

function table(title, rows) {
  const lines = [`  ${title}`, '    field           correct(marked)  wrong(marked)  empty  dropped-correct  n/a'];
  for (const field of FIELDS) {
    const r = rows[field];
    lines.push(
      `    ${field.padEnd(15)} ${`${r.correct}(${r.correctMarked})`.padEnd(16)} ${`${r.wrong}(${r.wrongMarked})`.padEnd(14)} ${String(r.empty).padEnd(6)} ${String(r.dropped).padEnd(16)} ${r.none}`,
    );
  }
  return lines;
}

// What happened to the first line that holds the true vendor, counted over receipts.
function vendorReasonCounts(results, truths) {
  const counts = {};
  results.forEach((res, i) => {
    const want = normVendor(truths[i].vendor);
    // Whole words only: a vendor "ACE" is not in a "PLACE" line.
    const line = want ? res.vendorLines.find((l) => ` ${normVendor(l.text)} `.includes(` ${want} `)) : null;
    const reason = !want ? 'no-truth' : line ? line.reason : 'not-read-as-one-line';
    counts[reason] = (counts[reason] ?? 0) + 1;
  });
  return Object.entries(counts).map(([k, n]) => `${k} ${n}`).join(', ');
}

const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? Math.round(s[(s.length - 1) >> 1]) : 0;
};

const browsers = opts.browser === 'both' ? ['chromium', 'webkit'] : [opts.browser];
const out = [`OCR benchmark: ${privateSet.length} private, ${opts.synthetic} synthetic`];
for (const name of browsers) {
  const res = await runBrowser(name === 'webkit' ? webkit : chromium);
  const [drop, check] = opts.cutoffs ? opts.cutoffs.split(',').map(Number) : res.cutoffs;
  out.push(`${name}: cut-offs drop<${drop} check<${check}`);
  const synthTruths = res.synthetic.map((r) => r.truth);
  out.push(`  cold ${Math.round(res.coldMs)} ms; median per receipt: private ${median(res.private.map((r) => r.ms))} ms, synthetic ${median(res.synthetic.map((r) => r.ms))} ms`);
  if (privateSet.length) out.push(...table('private', score(res.private, privateSet, drop, check)));
  if (opts.vendorReasons && privateSet.length) out.push(`  vendor reasons (private): ${vendorReasonCounts(res.private, privateSet)}`);
  const easy = res.synthetic.filter((r) => !r.truth.hard), hard = res.synthetic.filter((r) => r.truth.hard);
  out.push(...table(`synthetic, plain (${easy.length})`, score(easy, easy.map((r) => r.truth), drop, check)));
  out.push(...table(`synthetic, hard (${hard.length})`, score(hard, hard.map((r) => r.truth), drop, check)));
  const all = confidences([...res.private, ...res.synthetic], [...privateSet, ...synthTruths]);
  out.push(`  confidence of correct prefills: ${histogram(all.correct)}`);
  out.push(`  confidence of wrong prefills:   ${histogram(all.wrong)}`);
  // The trade-off at other cut-offs, over every receipt in this run.
  const allRes = [...res.private, ...res.synthetic], allTruth = [...privateSet, ...synthTruths];
  out.push('  sweep: drop<D check<C -> correct dropped, correct marked, wrong unmarked (of correct, wrong prefills)');
  // findFields already skips vendor and payment words below the built-in DROP_BELOW, so
  // only drop values at or above it can be judged here.
  for (const d of [50, 60, 70].filter((v) => v >= res.cutoffs[0])) {
    for (const c of [80, 85, 90, 93, 95, 97]) {
      const rows = Object.values(score(allRes, allTruth, d, c));
      const sum = (k) => rows.reduce((t, r) => t + r[k], 0);
      out.push(`    D=${d} C=${c}: ${sum('dropped')}, ${sum('correctMarked')}/${sum('correct')}, ${sum('wrong') - sum('wrongMarked')}/${sum('wrong')}`);
    }
  }
  const rec = recommend(all);
  out.push(`  rule gives DROP_BELOW=${rec.drop} CHECK_BELOW=${rec.check} (marks ${Math.round(rec.correctMarkedShare * 100)}% of correct prefills; drop can't be judged below the built-in ${res.cutoffs[0]})`);
}
if (opts.leakTest && privateSet.length) out.push(`leak test: ${privateSet[0].vendor}`);

// Never print a private truth value.
const report = out.join('\n');
const secrets = privateSet.flatMap((t) => {
  const v = [t.vendor, t.receipt_date, t.card_last4];
  if (t.total_cents != null) v.push((t.total_cents / 100).toFixed(2), String(t.total_cents));
  if (t.receipt_date) {
    const [y, m, d] = t.receipt_date.split('-');
    v.push(`${m}/${d}/${y.slice(2)}`, `${m}/${d}/${y}`);
  }
  return v.filter((x) => x && String(x).length >= 3).map(String);
});
const leaked = secrets.filter((v) => report.toUpperCase().includes(v.toUpperCase()));
if (leaked.length) {
  console.error(`Leak check failed: ${leaked.length} private value(s) in the report. Nothing printed.`);
  process.exit(2);
}
console.log(report);
