import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useSupabase } from '../lib/supabase';
import type { Client } from '../lib/types';
import type { OcrResult } from '../ocr/parse';
import { readReceipt, stopOcr } from '../ocr/worker';
import { FULL_CROP, isFullCrop, type CropBox } from '../photo/math';
import { processPhoto } from '../photo/process';
import { captureReceipt, type CaptureStep } from '../receipts/api';
import { ErrorMessage, Page } from '../ui';
import { CropView } from './CropView';

type Status = 'waiting' | CaptureStep | 'done' | 'failed';

type Item = {
  key: string;
  file: File;
  previewUrl: string;
  crop: CropBox;
  status: Status;
  message?: string;
  receiptId?: string;
};

const STATUS_TEXT: Record<Status, string> = {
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
};

const defaultServices: CaptureServices = { process: processPhoto, ocr: readReceipt };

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
    };
  }, []);

  function update(key: string, patch: Partial<Item>) {
    setItems((all) => all.map((it) => (it.key === key ? { ...it, ...patch } : it)));
  }

  function addFiles(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    const added = files.map((file) => {
      const previewUrl = URL.createObjectURL(file);
      urls.current.add(previewUrl);
      return { key: crypto.randomUUID(), file, previewUrl, crop: FULL_CROP, status: 'waiting' as const };
    });
    setItems((all) => [...all, ...added]);
  }

  function remove(item: Item) {
    URL.revokeObjectURL(item.previewUrl);
    urls.current.delete(item.previewUrl);
    setItems((all) => all.filter((it) => it.key !== item.key));
  }

  async function uploadOne(item: Item, firmId: string) {
    try {
      const result = await captureReceipt(
        {
          supabase,
          prepare: () => services.process(item.file, item.crop),
          ocr: () => services.ocr(item.file, item.crop),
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
          initial={croppingItem.crop}
          onCancel={() => setCropping(null)}
          onDone={(crop) => {
            update(croppingItem.key, { crop });
            setCropping(null);
          }}
        />
      </Page>
    );
  }

  const pending = items.filter((it) => it.status === 'waiting' || it.status === 'failed').length;
  const done = items.filter((it) => it.status === 'done');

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
              Photos are cleaned up on this phone before upload. Crop only the ones with a lot of background.
            </p>
          )}
          <ul className="cards">
            {items.map((item) => (
              <li key={item.key} className={`card photo-card ${item.status}`}>
                <img src={item.previewUrl} alt="Receipt photo" loading="lazy" decoding="async" />
                <div>
                  <p className="status">
                    {STATUS_TEXT[item.status]}
                    {!isFullCrop(item.crop) && item.status === 'waiting' ? ' (cropped)' : ''}
                  </p>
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
            <button type="button" className="primary" onClick={() => void uploadAll()} disabled={busy}>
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
