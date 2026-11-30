import { createWorker, type Worker } from 'tesseract.js';
import type { ReceiptFields } from '../lib/types';
import { parseReceipt } from './parse';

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

// The OCR text stays inside this function: it is parsed into fields and dropped.
export async function readReceipt(image: Blob): Promise<ReceiptFields> {
  const { data } = await (await getWorker()).recognize(image);
  return parseReceipt(data.text);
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
