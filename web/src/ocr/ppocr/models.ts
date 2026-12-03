// The model files the app loads, served from its own origin (public/models/, ADR 0016).
// Their SHA-256 is in public/models/SHA256SUMS, and its first 12 hex digits are in the
// name, so a changed file gets a new URL. e2e/models.spec.ts checks both.
export const MODEL_FILES = {
  det: '/models/ppocrv5-mobile-det.a431985659dc.onnx',
  rec: '/models/en-ppocrv5-mobile-rec.b5f833dfc5d0.onnx',
  dict: '/models/en-ppocrv5-mobile-dict.b84774f07e32.json',
} as const;
