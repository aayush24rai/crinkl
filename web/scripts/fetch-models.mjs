// Fetches the official PP-OCRv5 mobile models into public/models/ (ADR 0016). Run by
// hand only to add or update a model; the build never fetches anything. Each file is
// pinned to a Hugging Face commit and checked against its SHA-256 before it is
// written. Output names carry the first 12 hex digits of the file's own SHA-256, so
// the year-long cache header in public/_headers is safe.
//
//   node scripts/fetch-models.mjs
//
// To update: change a revision and its hashes below, run this, delete the old files,
// and update MODEL_FILES in src/ocr/ppocr/models.ts and public/models/README.md.
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'models');

const SOURCES = [
  {
    name: 'ppocrv5-mobile-det',
    repo: 'PaddlePaddle/PP-OCRv5_mobile_det_onnx',
    revision: 'e6f4fa85f00e168c862bc462aebca69eef9b3d3d',
    sha256: 'a431985659dc921974177a95adcfbb90fd9e51989a5e04d70d0b75f597b6e61d',
  },
  {
    name: 'en-ppocrv5-mobile-rec',
    repo: 'PaddlePaddle/en_PP-OCRv5_mobile_rec_onnx',
    revision: '3fafbc3b5dcf93dd72add9f48368be8a3a2cd33b',
    sha256: 'b5f833dfc5d0eb71da397b4efa06ebeee9b431b690a47d6af40d77d8eabc557f',
    // The recognizer's character list lives in its inference.yml.
    dictYmlSha256: '27e91d0582f40168aa218303c76e184bc78fa7a5d105aad0cfbad8458b441067',
  },
];

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

async function get(repo, revision, file) {
  const res = await fetch(`https://huggingface.co/${repo}/resolve/${revision}/${file}`);
  if (!res.ok) throw new Error(`${repo}/${file}: HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

// The `character_dict:` list of an inference.yml: one entry per `  - x` line, plain
// or quoted YAML scalars.
function dictFromYml(yml) {
  const lines = yml.split('\n');
  const start = lines.indexOf('  character_dict:');
  if (start < 0) throw new Error('no character_dict in inference.yml');
  const chars = [];
  for (const line of lines.slice(start + 1)) {
    if (!line.startsWith('  - ')) break;
    const v = line.slice(4);
    if (v.length >= 2 && v[0] === "'" && v.at(-1) === "'") chars.push(v.slice(1, -1).replaceAll("''", "'"));
    else if (v.length >= 2 && v[0] === '"' && v.at(-1) === '"') chars.push(JSON.parse(v));
    else chars.push(v);
  }
  return chars;
}

mkdirSync(out, { recursive: true });
const sums = [];
const write = (base, ext, buf) => {
  const hash = sha256(buf);
  const file = `${base}.${hash.slice(0, 12)}.${ext}`;
  writeFileSync(join(out, file), buf);
  sums.push(`${hash}  ${file}`);
  console.log(`${file}  ${buf.length} bytes`);
};

for (const src of SOURCES) {
  const model = await get(src.repo, src.revision, 'inference.onnx');
  if (sha256(model) !== src.sha256) throw new Error(`${src.repo}: inference.onnx SHA-256 mismatch`);
  write(src.name, 'onnx', model);
  if ('dictYmlSha256' in src) {
    const yml = await get(src.repo, src.revision, 'inference.yml');
    const got = sha256(yml);
    if (got !== src.dictYmlSha256) throw new Error(`${src.repo}: inference.yml SHA-256 mismatch`);
    write(src.name.replace('-rec', '-dict'), 'json', Buffer.from(`${JSON.stringify(dictFromYml(yml.toString('utf8')))}\n`));
  }
}
writeFileSync(join(out, 'SHA256SUMS'), `${sums.join('\n')}\n`);
