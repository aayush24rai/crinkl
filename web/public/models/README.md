# OCR models

The official PaddlePaddle PP-OCRv5 mobile models that the web app runs in the browser with onnxruntime-web (ADR 0016). They are served from the app's own origin, never from a CDN.

| File | Source (Hugging Face) | Revision | Upstream SHA-256 |
|---|---|---|---|
| `ppocrv5-mobile-det.a431985659dc.onnx` | [`PaddlePaddle/PP-OCRv5_mobile_det_onnx`](https://huggingface.co/PaddlePaddle/PP-OCRv5_mobile_det_onnx) `inference.onnx` | `e6f4fa85f00e168c862bc462aebca69eef9b3d3d` | `a431985659dc921974177a95adcfbb90fd9e51989a5e04d70d0b75f597b6e61d` |
| `en-ppocrv5-mobile-rec.b5f833dfc5d0.onnx` | [`PaddlePaddle/en_PP-OCRv5_mobile_rec_onnx`](https://huggingface.co/PaddlePaddle/en_PP-OCRv5_mobile_rec_onnx) `inference.onnx` | `3fafbc3b5dcf93dd72add9f48368be8a3a2cd33b` | `b5f833dfc5d0eb71da397b4efa06ebeee9b431b690a47d6af40d77d8eabc557f` |
| `en-ppocrv5-mobile-dict.b84774f07e32.json` | the `character_dict` list (436 entries) of the same repo's `inference.yml` | `3fafbc3b5dcf93dd72add9f48368be8a3a2cd33b` | `inference.yml`: `27e91d0582f40168aa218303c76e184bc78fa7a5d105aad0cfbad8458b441067` |

- **License:** Apache-2.0 (the Hugging Face model cards), copied in `LICENSE`. Copyright PaddlePaddle Authors. The files are unmodified; the dictionary is the model's own character list, saved as JSON.
- **Retrieved:** 2026-12-02 with `node scripts/fetch-models.mjs`.
- **Checked:** `SHA256SUMS` lists each file's SHA-256, and the first 12 hex digits are in each file's name. `e2e/models.spec.ts` checks all of it, and that the app loads exactly these files.
- **Cached:** `public/_headers` serves `/models/*` with a year-long immutable cache. That is safe only because a changed file gets a new name.

## Updating a model
1. In `scripts/fetch-models.mjs`, set the new revision and its upstream SHA-256 values.
2. Run `node scripts/fetch-models.mjs`, then delete the old files.
3. Update `MODEL_FILES` in `src/ocr/ppocr/models.ts`, this table, and the hashes in `e2e/models.spec.ts`.
4. Run the local benchmark (`scripts/ocr-bench.mjs`) and recalibrate the cut-offs if the scores moved.
