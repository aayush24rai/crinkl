// Copies the Tesseract.js worker, core (wasm) and English data from node_modules
// into public/tesseract/ so the app serves them itself (ADR 0015: no CDN).
// public/tesseract/ is gitignored. The English data ships gzipped; it is unzipped
// here so no compressed archive is ever written into the app.
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

const require = createRequire(import.meta.url);
const pkgDir = (name) => dirname(require.resolve(`${name}/package.json`));
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'tesseract');

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

copyFileSync(join(pkgDir('tesseract.js'), 'dist', 'worker.min.js'), join(out, 'worker.min.js'));

// The worker picks one of these by CPU features. Only the LSTM builds are copied,
// so createWorker must use OEM 1 (LSTM only), the default.
for (const core of ['lstm', 'simd-lstm', 'relaxedsimd-lstm']) {
  const file = `tesseract-core-${core}.wasm.js`;
  copyFileSync(join(pkgDir('tesseract.js-core'), file), join(out, file));
}

const gz = readFileSync(join(pkgDir('@tesseract.js-data/eng'), '4.0.0_best_int', 'eng.traineddata.gz'));
writeFileSync(join(out, 'eng.traineddata'), gunzipSync(gz));
