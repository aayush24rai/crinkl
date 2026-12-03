import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useSupabase } from '../lib/supabase';
import type { Client } from '../lib/types';
import type { OcrResult } from '../ocr/parse';
import { readReceipt, stopOcr } from '../ocr/worker';
import { findReceipt } from '../photo/autoCrop';
import { stopHeic, toDecodable } from '../photo/heic';
import { FULL_CROP, isFullCrop, type CropBox } from '../photo/math';
import { processPhoto } from '../photo/process';
import { captureReceipt, type CaptureStep } from '../receipts/api';
import { ErrorMessage, Page } from '../ui';
import { cropBoxStyle, CropView } from './CropView';

type Status = 'finding' | 'waiting' | CaptureStep | 'done' | 'failed';

type Item = {
  key: string;
  file: File;
  previewUrl: string;
  // Set only when staff crop by hand; it applies to the stored photo and to OCR.
  crop: CropBox | null;
  // The receipt found in the photo, if any. OCR reads only this part, and the stored
  // photo's size is judged on it, but the stored photo stays whole. A manual crop
  // replaces it.
  readArea: CropBox | null;
  status: Status;
  message?: string;
  receiptId?: string;
  // The browser can't decode this photo yet (a HEIC whose conversion failed); upload
  // tries the conversion again first.
  undecoded?: boolean;
};

const STATUS_TEXT: Record<Status, string> = {
  finding: 'Finding the receipt…',
  waiting: 'Ready to upload',
  processing: 'Cleaning up photo…',
  uploading: 'Uploading…',
  reading: 'Reading the receipt…',
  done: 'Uploaded',
  failed: 'Not uploaded',
};

export type CaptureServices = {
  process: typeof processPhoto;
  ocr: (file: Blob, crop: CropBox) => Promise<OcrResult>;
  detect: (file: Blob) => Promise<CropBox | null>;
  decode: (file: File) => Promise<File>;
};

const defaultServices: CaptureServices = {
  process: processPhoto,
  ocr: readReceipt,
  detect: findReceipt,
  decode: toDecodable,
};

// A check that takes longer than this gives up and reads the whole photo, so one
// stuck photo can't hold up the batch.
export const DETECT_TIMEOUT_MS = 10_000;

// The reading area for one photo, or null (whole photo) if the check fails, throws
// or takes too long.
async function readAreaOf(detect: CaptureServices['detect'], file: Blob): Promise<CropBox | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), DETECT_TIMEOUT_MS)));
  try {
    return await Promise.race([Promise.resolve().then(() => detect(file)), timeout]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function CapturePage({ services = defaultServices }: { services?: CaptureServices }) {
  const supabase = useSupabase();
  const { clientId = '' } = useParams();
  const [client, setClient] = useState<Client | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [cropping, setCropping] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const urls = useRef(new Set<string>());
  const mounted = useRef(true);
  const running = useRef(false);
  // Photos are checked one at a time, to keep a phone's memory use low.
  const finding = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    void supabase
      .from('clients')
      .select('*')
      .eq('id', clientId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) setLoadError(`Could not load the client: ${error.message}`);
        else if (!data) setLoadError('This client was not found.');
        else setClient(data);
      });
  }, [supabase, clientId]);

  useEffect(() => {
    const live = urls.current;
    mounted.current = true;
    return () => {
      mounted.current = false;
      live.forEach((u) => URL.revokeObjectURL(u));
      void stopOcr();
      stopHeic();
    };
  }, []);

  function update(key: string, patch: Partial<Item>) {
    setItems((all) => all.map((it) => (it.key === key ? { ...it, ...patch } : it)));
  }

  function addFiles(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    const added = files.map((file): Item => {
      const previewUrl = URL.createObjectURL(file);
      urls.current.add(previewUrl);
      return { key: crypto.randomUUID(), file, previewUrl, crop: null, readArea: null, status: 'finding' };
    });
    setItems((all) => [...all, ...added]);
    for (const item of added) {
      finding.current = finding.current.then(async () => {
        if (!mounted.current) return;
        const file = await decodable(item);
        if (!file || !mounted.current) return;
        const readArea = await readAreaOf(services.detect, file);
        if (mounted.current) update(item.key, { readArea, status: 'waiting' });
      });
    }
  }

  // The photo in a form this browser can decode: a HEIC that Chrome or Edge can't read
  // is converted, and its preview replaced. Null, with the item failed, if that fails.
  async function decodable(item: Item): Promise<File | null> {
    let file: File;
    try {
      file = await services.decode(item.file);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Something went wrong.';
      if (mounted.current) update(item.key, { status: 'failed', message, undecoded: true });
      return null;
    }
    if (!mounted.current || file === item.file) return file;
    const previewUrl = URL.createObjectURL(file);
    urls.current.add(previewUrl);
    URL.revokeObjectURL(item.previewUrl);
    urls.current.delete(item.previewUrl);
    update(item.key, { file, previewUrl, undecoded: false });
    return file;
  }

  function remove(item: Item) {
    URL.revokeObjectURL(item.previewUrl);
    urls.current.delete(item.previewUrl);
    setItems((all) => all.filter((it) => it.key !== item.key));
  }

  async function uploadOne(item: Item, firmId: string) {
    if (item.undecoded) update(item.key, { status: 'processing', message: undefined });
    const file = item.undecoded ? await decodable(item) : item.file;
    if (!file) return;
    try {
      const result = await captureReceipt(
        {
          supabase,
          prepare: () => services.process(file, item.crop ?? FULL_CROP, item.crop ?? item.readArea),
          ocr: () => services.ocr(file, item.crop ?? item.readArea ?? FULL_CROP),
          onStep: (step) => update(item.key, { status: step, message: undefined }),
        },
        firmId,
        clientId,
      );
      update(item.key, {
        status: 'done',
        receiptId: result.receiptId,
        message: result.prefilled ? undefined : 'Could not read the details. Type them in when you check it.',
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Something went wrong.';
      update(item.key, { status: 'failed', message });
    }
  }

  async function uploadAll() {
    if (!client || running.current) return; // a double tap starts one batch
    running.current = true;
    setBusy(true);
    for (const item of items) {
      if (!mounted.current) break; // the user left the page: stop the batch
      if (item.status === 'waiting' || item.status === 'failed') await uploadOne(item, client.firm_id);
    }
    running.current = false;
    if (mounted.current) setBusy(false);
  }

  const croppingItem = items.find((it) => it.key === cropping);
  if (croppingItem) {
    return (
      <Page title="Crop photo">
        <CropView
          src={croppingItem.previewUrl}
          initial={croppingItem.crop ?? FULL_CROP}
          onCancel={() => setCropping(null)}
          onDone={(crop) => {
            update(croppingItem.key, { crop });
            setCropping(null);
          }}
        />
      </Page>
    );
  }

  const pending = items.filter((it) => it.status === 'finding' || it.status === 'waiting' || it.status === 'failed').length;
  const done = items.filter((it) => it.status === 'done');
  const stillFinding = items.some((it) => it.status === 'finding');

  return (
    <Page title={client ? `Add receipts for ${client.name}` : 'Add receipts'}>
      <ErrorMessage message={loadError} />
      {client && (
        <>
          <p>Take photos or pick them from your phone. You can choose many at once.</p>
          <label className={`button primary file-button${busy ? ' disabled' : ''}`}>
            Take or choose photos
            <input type="file" accept="image/*" multiple onChange={addFiles} disabled={busy} />
          </label>
          {items.length > 0 && (
            <p className="hint">
              Photos are cleaned up on this phone before upload. Where the app finds the receipt, it reads only the
              outlined part. If the outline misses part of the receipt, crop the photo.
            </p>
          )}
          <ul className="cards">
            {items.map((item) => (
              <li key={item.key} className={`card photo-card ${item.status}`}>
                <div className="thumb">
                  <img src={item.previewUrl} alt="Receipt photo" loading="lazy" decoding="async" />
                  {!item.crop && item.readArea && (
                    <div className="read-area" style={cropBoxStyle(item.readArea)} aria-label="Reading area" role="img" />
                  )}
                </div>
                <div>
                  <p className="status">
                    {STATUS_TEXT[item.status]}
                    {item.crop && !isFullCrop(item.crop) && item.status === 'waiting' ? ' (cropped)' : ''}
                  </p>
                  {!item.crop && item.readArea && item.status === 'waiting' && (
                    <p className="hint">Reading only the outlined area.</p>
                  )}
                  {item.message && (
                    <p className={item.status === 'failed' ? 'error' : 'hint'} role={item.status === 'failed' ? 'alert' : undefined}>
                      {item.message}
                    </p>
                  )}
                  <div className="actions">
                    {(item.status === 'waiting' || item.status === 'failed') && !busy && (
                      <>
                        <button type="button" onClick={() => setCropping(item.key)}>
                          Crop
                        </button>
                        <button type="button" onClick={() => remove(item)}>
                          Remove
                        </button>
                      </>
                    )}
                    {item.status === 'done' && item.receiptId && (
                      <Link className="button" to={`/receipts/${item.receiptId}`}>
                        Check details
                      </Link>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
          {pending > 0 && (
            <button type="button" className="primary" onClick={() => void uploadAll()} disabled={busy || stillFinding}>
              {busy ? 'Uploading…' : `Upload ${pending} ${pending === 1 ? 'receipt' : 'receipts'}`}
            </button>
          )}
          {done.length > 0 && !busy && (
            <p>
              <Link to={`/archive?client=${clientId}&status=draft`}>
                Check the uploaded receipts ({done.length}) →
              </Link>
            </p>
          )}
        </>
      )}
    </Page>
  );
}
