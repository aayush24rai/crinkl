// PP-OCR text recognition helpers: the official batching and input size
// (tools/infer/predict_rec.py) and CTC greedy decoding (CTCLabelDecode in
// ppocr/postprocess/rec_postprocess.py). Pure.

export const REC_HEIGHT = 48;
const REC_MIN_WIDTH = 320; // rec_image_shape 3 × 48 × 320
const REC_BATCH = 6;

// The model's classes: blank, the dictionary, then a space (use_space_char).
export function recClasses(dict: string[]): string[] {
  return ['', ...dict, ' '];
}

type RecBatch = { indices: number[]; width: number };

// Crops sorted by width/height ratio, in batches of 6. Each batch is as wide as its
// widest crop needs at height 48, and never narrower than 320.
export function recBatches(sizes: { width: number; height: number }[]): RecBatch[] {
  const ratio = sizes.map((s) => s.width / s.height);
  const order = ratio.map((_, i) => i).sort((a, b) => ratio[a]! - ratio[b]! || a - b);
  const batches: RecBatch[] = [];
  for (let k = 0; k < order.length; k += REC_BATCH) {
    const indices = order.slice(k, k + REC_BATCH);
    const maxRatio = Math.max(REC_MIN_WIDTH / REC_HEIGHT, ...indices.map((i) => ratio[i]!));
    batches.push({ indices, width: Math.trunc(REC_HEIGHT * maxRatio) });
  }
  return batches;
}

// The width a crop is resized to at height 48, within the batch width.
export function recResizedWidth(size: { width: number; height: number }, batchWidth: number): number {
  return Math.min(batchWidth, Math.ceil((REC_HEIGHT * size.width) / size.height));
}

// Greedy CTC: the best class per step; repeats collapse and blanks drop. The score is
// the mean probability of the characters kept (0 when there are none).
export function ctcDecode(
  probs: Float32Array,
  offset: number,
  steps: number,
  classes: string[],
): { text: string; score: number } {
  const n = classes.length;
  let text = '';
  let sum = 0;
  let kept = 0;
  let prev = -1;
  for (let t = 0; t < steps; t++) {
    let best = 0;
    let bestP = -Infinity;
    const base = offset + t * n;
    for (let c = 0; c < n; c++) {
      const p = probs[base + c]!;
      if (p > bestP) {
        bestP = p;
        best = c;
      }
    }
    if (best !== 0 && best !== prev) {
      text += classes[best];
      sum += bestP;
      kept++;
    }
    prev = best;
  }
  return { text, score: kept ? sum / kept : 0 };
}
