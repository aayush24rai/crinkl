import { createWorker, type Worker } from 'tesseract.js';
import type { CropBox } from '../photo/math';
import { prepareOcrImage } from '../photo/ocrImage';
import { linesFromBlocks, localToday, parseOcr, type OcrResult } from './parse';

// Self-hosted assets only (web/CLAUDE.md). OEM 1 = LSTM only: only the LSTM core
// builds are copied into public/tesseract/.
let worker: Promise<Worker> | null = null;

function getWorker(): Promise<Worker> {
  worker ??= createWorker('eng', 1, {
    workerPath: '/tesseract/worker.min.js',
    corePath: '/tesseract/',
    langPath: '/tesseract',
    gzip: false,
    workerBlobURL: false,
  }).catch((err: unknown) => {
    worker = null; // let the next receipt try again
    throw err;
  });
  return worker;
}

// Reads a separate full-resolution copy of the photo, not the stored JPEG. The copy
// and the OCR words stay inside this function: they are parsed into fields and dropped.
export async function readReceipt(file: Blob, crop: CropBox): Promise<OcrResult> {
  const image = await prepareOcrImage(file, crop);
  const { data } = await (await getWorker()).recognize(image, {}, { blocks: true });
  return parseOcr(linesFromBlocks(data.blocks ?? []), localToday());
}

export async function stopOcr(): Promise<void> {
  const current = worker;
  worker = null;
  if (!current) return;
  try {
    await (await current).terminate();
  } catch {
    // The worker never started; nothing to stop.
  }
}
