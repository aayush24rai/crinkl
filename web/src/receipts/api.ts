import { saveErrorMessage } from '../lib/errors';
import { BUCKET, SIGNED_URL_SECONDS, type Supabase } from '../lib/supabase';
import type { Receipt, ReceiptFields } from '../lib/types';
import type { OcrResult } from '../ocr/parse';
import { rememberCardHint } from './cardHints';
import { rememberCheckMarks } from './checkMarks';
import { isCardMethod } from './payment';

export function storagePath(firmId: string, clientId: string, receiptId: string): string {
  return `${firmId}/${clientId}/${receiptId}.jpg`;
}

export type CaptureStep = 'processing' | 'uploading' | 'reading';

export type CaptureDeps = {
  supabase: Supabase;
  // Returns the processed JPEG; throws PhotoRejected if the photo can't be processed.
  prepare: () => Promise<Blob>;
  // Reads the receipt from its own full-resolution copy of the photo, never the upload.
  ocr: () => Promise<OcrResult>;
  onStep?: (step: CaptureStep) => void;
};

export type CaptureResult = { receiptId: string; prefilled: boolean };

// The upload order from the pilot contract: process → draft row → upload (no
// upsert) → OCR prefill. If the upload fails, remove the photo (it may have
// landed before the error), then the row.
export async function captureReceipt(
  { supabase, prepare, ocr, onStep }: CaptureDeps,
  firmId: string,
  clientId: string,
): Promise<CaptureResult> {
  onStep?.('processing');
  const jpeg = await prepare();

  const receiptId = crypto.randomUUID();
  const path = storagePath(firmId, clientId, receiptId);
  const { error: insertError } = await supabase.from('receipts').insert({
    id: receiptId,
    firm_id: firmId,
    client_id: clientId,
    status: 'draft',
    storage_path: path,
  });
  if (insertError) throw new Error(`Could not save the receipt: ${insertError.message}`);

  onStep?.('uploading');
  const { error: uploadError } = await supabase.storage
    .from(BUCKET)
    .upload(path, jpeg, { upsert: false, contentType: 'image/jpeg' });
  if (uploadError) {
    let cleanedUp = false;
    const { error: removeError } = await supabase.storage.from(BUCKET).remove([path]);
    if (!removeError) {
      // RLS hides a blocked delete as zero rows, so ask for the deleted id back.
      const { data, error } = await supabase.from('receipts').delete().eq('id', receiptId).select('id');
      cleanedUp = !error && data.length > 0;
    }
    throw new Error(
      cleanedUp
        ? `The photo did not upload: ${uploadError.message}`
        : 'The photo did not upload, and an unfinished draft was left behind. Delete it from Receipts.',
    );
  }

  onStep?.('reading');
  let fields: ReceiptFields;
  let check: OcrResult['check'];
  try {
    ({ fields, check } = await ocr());
  } catch {
    return { receiptId, prefilled: false };
  }
  if (Object.values(fields).every((v) => v === null)) return { receiptId, prefilled: false };
  const { card_brand, card_last4, ...rest } = fields;
  // The database takes a brand or last 4 only with a card method. With no method
  // found, the review screen shows them and staff choose credit or debit.
  if (fields.payment_method === null && (card_brand !== null || card_last4 !== null)) {
    rememberCardHint(receiptId, { card_brand, card_last4 });
  }
  const { error: updateError } = await supabase
    .from('receipts')
    .update(isCardMethod(fields.payment_method) ? fields : rest)
    .eq('id', receiptId);
  if (updateError) return { receiptId, prefilled: false };
  // Card details are kept (saved or as a hint) only with a card method or no method.
  const cardKept = fields.payment_method === null || isCardMethod(fields.payment_method);
  const isCardField = (key: string) => key === 'card_brand' || key === 'card_last4';
  rememberCheckMarks(receiptId, check.filter((key) => fields[key] !== null && (cardKept || !isCardField(key))));
  return { receiptId, prefilled: true };
}

export const CHANGED_ELSEWHERE_MESSAGE = 'This was changed somewhere else. Reload to see the latest.';

// Applies only if the receipt is still the draft version the screen loaded (its
// `updated_at`). Edited, confirmed or deleted elsewhere all update no rows.
export async function saveDraft(
  supabase: Supabase,
  receipt: Pick<Receipt, 'id' | 'updated_at'>,
  fields: ReceiptFields,
  confirm: boolean,
): Promise<Receipt> {
  const { data, error } = await supabase
    .from('receipts')
    .update(confirm ? { ...fields, status: 'confirmed' } : fields)
    .eq('id', receipt.id)
    .eq('status', 'draft')
    .eq('updated_at', receipt.updated_at)
    .select('*');
  if (error) throw new Error(saveErrorMessage('Could not save', error));
  const row = data[0];
  if (!row) throw new Error(CHANGED_ELSEWHERE_MESSAGE);
  return row;
}

// Photo first, then the row: the storage delete policy needs the draft row, and
// the row delete policy needs the photo gone.
export async function deleteDraft(supabase: Supabase, receipt: Pick<Receipt, 'id' | 'storage_path'>) {
  const { error: removeError } = await supabase.storage.from(BUCKET).remove([receipt.storage_path]);
  if (removeError) throw new Error(`Could not delete the photo: ${removeError.message}`);
  const { data, error } = await supabase
    .from('receipts')
    .delete()
    .eq('id', receipt.id)
    .eq('status', 'draft')
    .select('id');
  if (error) throw new Error(`Could not delete the receipt: ${error.message}`);
  if (data.length === 0) throw new Error('Could not delete the receipt. It may already be confirmed.');
}

export async function signedUrl(supabase: Supabase, path: string): Promise<string | null> {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, SIGNED_URL_SECONDS);
  return error ? null : data.signedUrl;
}

export async function signedUrls(supabase: Supabase, paths: string[]): Promise<Map<string, string>> {
  const urls = new Map<string, string>();
  if (paths.length === 0) return urls;
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(paths, SIGNED_URL_SECONDS);
  if (error) return urls;
  for (const item of data) {
    if (item.path && item.signedUrl && !item.error) urls.set(item.path, item.signedUrl);
  }
  return urls;
}
