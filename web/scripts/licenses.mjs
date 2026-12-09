// Writes src/licenses/licenses.generated.json: every production package in
// package-lock.json, with its license text from node_modules, plus hand-written
// entries for the OCR models and the code compiled into the wasm files, with texts
// from src/licenses/vendor/. Run after any dependency change:
//   node scripts/licenses.mjs           write the file
//   node scripts/licenses.mjs --check   exit 1 if the committed file is out of date
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(WEB, 'src/licenses/licenses.generated.json');

const ISC = (holder) => `ISC License

Copyright (c) ${holder}

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
`;

// Texts that no installed package ships, committed in src/licenses/vendor/. Their
// sources and SHA-256 values are in docs/tasks/2026-12-03-web-licenses.md.
const VENDOR = 'src/licenses/vendor';
const ORT_NOTE = "no license file in the npm package; the text is onnxruntime 1.31.1's LICENSE from its PyPI wheel";

// Packages that ship no license file.
const NO_LICENSE_FILE = {
  'onnxruntime-common': { file: `${VENDOR}/onnxruntime-LICENSE`, note: ORT_NOTE },
  'onnxruntime-web': { file: `${VENDOR}/onnxruntime-LICENSE`, note: ORT_NOTE },
  // The holder is the author named in package.json.
  'guid-typescript': { text: ISC('nicolas'), note: 'no license file in the package; the standard ISC text is shown' },
};

// The entries below describe what is compiled into these exact versions' wasm files.
const PINNED = { 'libheif-js': '1.23.5', 'onnxruntime-web': '1.31.1' };

// The LGPL parts link the exact shipped version's source (LGPL-3.0 section 4). The
// onnxruntime GitHub repository returned 404 on 2026-12-03, so it links the npm page.
const EXACT_SOURCE = {
  'libheif-js': (v) => `https://github.com/catdad-experiments/libheif-js/tree/${v}`,
  'onnxruntime-common': (v) => `https://www.npmjs.com/package/onnxruntime-common/v/${v}`,
  'onnxruntime-web': (v) => `https://www.npmjs.com/package/onnxruntime-web/v/${v}`,
};

const LIBHEIF_LICENSE = 'node_modules/libheif-js/libheif-wasm/LICENSE';
const ORT_NOTICES = `${VENDOR}/onnxruntime-ThirdPartyNotices.txt`;
const IN_ORT = `as bundled in onnxruntime-web ${PINNED['onnxruntime-web']}`;
const TOOLCHAIN = `as linked into the onnxruntime-web ${PINNED['onnxruntime-web']} and libheif-js ${PINNED['libheif-js']} wasm files (exact version not confirmed)`;

// Compiled into onnxruntime-web's wasm: found as build paths or symbols in
// ort-wasm-simd-threaded.wasm. Their notices are in onnxruntime's ThirdPartyNotices.
const ORT_PARTS = [
  ['abseil-cpp', 'Apache-2.0', 'https://github.com/abseil/abseil-cpp'],
  ['Eigen', 'MPL-2.0', 'https://gitlab.com/libeigen/eigen'],
  ['FlatBuffers (C++)', 'Apache-2.0', 'https://github.com/google/flatbuffers'],
  ['Microsoft GSL', 'MIT', 'https://github.com/microsoft/GSL'],
  ['MurmurHash3', 'Public domain', 'https://github.com/aappleby/smhasher'],
  ['nlohmann/json', 'MIT', 'https://github.com/nlohmann/json'],
  ['ONNX', 'Apache-2.0', 'https://github.com/onnx/onnx'],
  ['Protocol Buffers (C++)', 'BSD-3-Clause', 'https://github.com/protocolbuffers/protobuf'],
  ['RE2', 'BSD-3-Clause', 'https://github.com/google/re2'],
  ['SafeInt', 'MIT', 'https://github.com/dcleblanc/SafeInt'],
].map(([name, license, source]) => ({
  name: `${name} (inside onnxruntime-web)`,
  version: IN_ORT,
  license,
  source,
  file: ORT_NOTICES,
}));

// Shipped to the browser but not npm packages of their own (ADR 0016, ADR 0017).
const EXTRAS = [
  {
    name: 'PP-OCRv5 mobile text detection model (PaddleOCR)',
    version: 'revision e6f4fa85f00e',
    license: 'Apache-2.0',
    source: 'https://huggingface.co/PaddlePaddle/PP-OCRv5_mobile_det_onnx',
    file: 'public/models/LICENSE',
  },
  {
    name: 'English PP-OCRv5 mobile text recognition model and dictionary (PaddleOCR)',
    version: 'revision 3fafbc3b5dcf',
    license: 'Apache-2.0',
    source: 'https://huggingface.co/PaddlePaddle/en_PP-OCRv5_mobile_rec_onnx',
    file: 'public/models/LICENSE',
  },
  {
    name: 'libheif (inside libheif-js)',
    version: '1.23.5',
    license: 'LGPL-3.0',
    source: 'https://github.com/strukturag/libheif/tree/v1.23.5',
    file: LIBHEIF_LICENSE,
  },
  {
    name: 'libde265 (inside libheif-js)',
    version: '1.0.15, as bundled in libheif-js 1.23.5',
    license: 'LGPL-3.0',
    source: 'https://github.com/strukturag/libde265/tree/v1.0.15',
    file: LIBHEIF_LICENSE,
  },
  ...ORT_PARTS,
  {
    name: 'Emscripten runtime (inside onnxruntime-web and libheif-js)',
    version: TOOLCHAIN,
    license: 'MIT OR NCSA',
    source: 'https://github.com/emscripten-core/emscripten',
    file: `${VENDOR}/emscripten-LICENSE`,
  },
  {
    name: 'LLVM libc++ and libc++abi (inside onnxruntime-web and libheif-js)',
    version: TOOLCHAIN,
    license: 'Apache-2.0 WITH LLVM-exception',
    source: 'https://github.com/llvm/llvm-project',
    file: `${VENDOR}/llvm-libcxx-LICENSE.TXT`,
  },
  {
    name: 'musl libc (inside onnxruntime-web and libheif-js)',
    version: TOOLCHAIN,
    license: 'MIT',
    source: 'https://musl.libc.org',
    file: `${VENDOR}/musl-COPYRIGHT`,
  },
  // The self-hosted font. OFL.txt from the release zip; SHA-256 values in
  // docs/tasks/2026-12-08-web-app-shell.md.
  {
    name: 'Plus Jakarta Sans',
    version: '2.7.1',
    license: 'OFL-1.1',
    source: 'https://github.com/tokotype/PlusJakartaSans/releases/tag/2.7.1',
    file: `${VENDOR}/PlusJakartaSans-OFL.txt`,
  },
];

function sourceUrl(pkg) {
  const repo = typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url;
  if (!repo) throw new Error(`${pkg.name}: no repository in package.json`);
  const url = /^[\w.-]+\/[\w.-]+$/.test(repo) ? `https://github.com/${repo}` : repo;
  const https = url.replace(/^git\+/, '').replace(/^git:\/\//, 'https://').replace(/\.git$/, '');
  if (!https.startsWith('https://')) throw new Error(`${pkg.name}: repository is not an https URL: ${repo}`);
  return https;
}

function read(path) {
  return readFileSync(join(WEB, path), 'utf8').replace(/\r\n/g, '\n');
}

function generate() {
  const lock = JSON.parse(read('package-lock.json'));
  const texts = {};
  const addText = (text) => {
    const id = createHash('sha256').update(text).digest('hex').slice(0, 12);
    texts[id] = text;
    return id;
  };
  const components = [];
  for (const [path, entry] of Object.entries(lock.packages)) {
    if (!path || entry.dev || entry.devOptional) continue;
    // An optional platform-specific package that this machine didn't install.
    if (entry.optional && !existsSync(join(WEB, path))) continue;
    const pkg = JSON.parse(read(`${path}/package.json`));
    if (PINNED[pkg.name] && entry.version !== PINNED[pkg.name]) {
      throw new Error(`${pkg.name} changed: update the entries for what its wasm contains, and PINNED`);
    }
    const files = readdirSync(join(WEB, path)).filter((f) => /^licen[cs]e/i.test(f));
    if (files.length > 1) throw new Error(`${pkg.name}: more than one license file`);
    const fallback = NO_LICENSE_FILE[pkg.name];
    if (!files.length && !fallback) throw new Error(`${pkg.name}: no license file and no fallback`);
    components.push({
      name: pkg.name,
      version: entry.version,
      license: entry.license,
      source: EXACT_SOURCE[pkg.name]?.(entry.version) ?? sourceUrl(pkg),
      text: addText(files.length ? read(`${path}/${files[0]}`) : (fallback.text ?? read(fallback.file))),
      ...(files.length ? {} : { note: fallback.note }),
    });
  }
  components.sort((a, b) => a.name.localeCompare(b.name));
  for (const { file, ...extra } of EXTRAS) components.push({ ...extra, extra: true, text: addText(read(file)) });
  return `${JSON.stringify({ components, texts }, null, 2)}\n`;
}

const json = generate();
if (process.argv.includes('--check')) {
  const current = existsSync(OUT) ? readFileSync(OUT, 'utf8') : '';
  if (current !== json) {
    console.error('src/licenses/licenses.generated.json is out of date: run node scripts/licenses.mjs');
    process.exit(1);
  }
} else {
  writeFileSync(OUT, json);
}
