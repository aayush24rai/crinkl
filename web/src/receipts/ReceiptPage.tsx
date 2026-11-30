import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useSupabase } from '../lib/supabase';
import type { Receipt } from '../lib/types';
import { ErrorMessage, Page } from '../ui';
import { deleteDraft, saveDraft, signedUrl } from './api';
import { centsToInput, formatCents, parseDollars } from './money';

type Photo = { state: 'loading' } | { state: 'ok'; url: string } | { state: 'missing' };

// Keyed by the id, so moving to another receipt starts from a clean page.
export function ReceiptPage() {
  const { receiptId = '' } = useParams();
  return <ReceiptView key={receiptId} receiptId={receiptId} />;
}

function ReceiptView({ receiptId }: { receiptId: string }) {
  const supabase = useSupabase();
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [clientName, setClientName] = useState('');
  const [photo, setPhoto] = useState<Photo>({ state: 'loading' });
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const { data, error } = await supabase.from('receipts').select('*').eq('id', receiptId).maybeSingle();
      if (cancelled) return;
      if (error) return setLoadError(`Could not load the receipt: ${error.message}`);
      if (!data) return setLoadError('This receipt was not found.');
      setReceipt(data);
      const [{ data: client }, url] = await Promise.all([
        supabase.from('clients').select('name').eq('id', data.client_id).maybeSingle(),
        signedUrl(supabase, data.storage_path),
      ]);
      if (cancelled) return;
      setClientName(client?.name ?? '');
      setPhoto(url ? { state: 'ok', url } : { state: 'missing' });
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase, receiptId]);

  return (
    <Page title={receipt?.status === 'confirmed' ? 'Receipt' : 'Check receipt'}>
      <ErrorMessage message={loadError} />
      {receipt && (
        <>
          {clientName && <p className="hint">Client: {clientName}</p>}
          <div className="receipt-layout">
            <div className="receipt-photo">
              {photo.state === 'loading' && <p>Loading photo…</p>}
              {photo.state === 'ok' && (
                <a href={photo.url} target="_blank" rel="noreferrer">
                  <img src={photo.url} alt="Receipt" />
                </a>
              )}
              {photo.state === 'missing' && <p className="error">The photo for this receipt is missing.</p>}
            </div>
            {receipt.status === 'confirmed' ? (
              <ConfirmedDetails receipt={receipt} />
            ) : (
              photo.state !== 'loading' && <DraftForm receipt={receipt} photoOk={photo.state === 'ok'} onSaved={setReceipt} />
            )}
          </div>
        </>
      )}
    </Page>
  );
}

function ConfirmedDetails({ receipt }: { receipt: Receipt }) {
  return (
    <div className="stack">
      <p className="success">Confirmed. It can't be changed. Ask the owner if something is wrong.</p>
      <dl className="details">
        <dt>Vendor</dt>
        <dd>{receipt.vendor ?? '—'}</dd>
        <dt>Date</dt>
        <dd>{receipt.receipt_date ?? '—'}</dd>
        <dt>Total</dt>
        <dd>{formatCents(receipt.total_cents) || '—'}</dd>
      </dl>
    </div>
  );
}

function DraftForm({
  receipt,
  photoOk,
  onSaved,
}: {
  receipt: Receipt;
  photoOk: boolean;
  onSaved: (r: Receipt) => void;
}) {
  const supabase = useSupabase();
  const navigate = useNavigate();
  const [vendor, setVendor] = useState(receipt.vendor ?? '');
  const [date, setDate] = useState(receipt.receipt_date ?? '');
  const [total, setTotal] = useState(centsToInput(receipt.total_cents));
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(confirm: boolean) {
    const totalCents = parseDollars(total);
    if (totalCents === undefined) return setError('Type the total as a number, like 12.34.');
    if (confirm) {
      if (!vendor.trim() || !date || totalCents === null) {
        return setError('Fill in vendor, date and total before confirming.');
      }
      if (!window.confirm('Confirm this receipt? After this, it cannot be changed or deleted.')) return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await saveDraft(
        supabase,
        receipt.id,
        { vendor: vendor.trim() || null, receipt_date: date || null, total_cents: totalCents },
        confirm,
      );
      onSaved(saved);
      if (!confirm) setNotice('Saved. It still needs to be confirmed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm('Delete this receipt and its photo?')) return;
    setBusy(true);
    setError(null);
    try {
      await deleteDraft(supabase, receipt);
      navigate(`/archive?client=${receipt.client_id}`, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete.');
      setBusy(false);
    }
  }

  return (
    <form className="stack" onSubmit={(e) => e.preventDefault()}>
      {photoOk ? (
        <p>Check the details against the photo and fix anything wrong.</p>
      ) : (
        <p>Without a photo this receipt can't be confirmed. Delete it and upload the photo again.</p>
      )}
      {photoOk && (
        <>
          <label>
            Vendor
            <input value={vendor} onChange={(e) => setVendor(e.target.value)} maxLength={200} />
          </label>
          <label>
            Date
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label>
            Total ($)
            <input inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value)} placeholder="0.00" />
          </label>
        </>
      )}
      <ErrorMessage message={error} />
      {notice && (
        <p className="success" role="status">
          {notice}
        </p>
      )}
      <div className="actions">
        {photoOk && (
          <>
            <button type="button" className="primary" disabled={busy} onClick={() => void save(true)}>
              Confirm
            </button>
            <button type="button" disabled={busy} onClick={() => void save(false)}>
              Save for later
            </button>
          </>
        )}
        <button type="button" className="danger" disabled={busy} onClick={() => void remove()}>
          Delete
        </button>
      </div>
      <p>
        <Link to={`/archive?client=${receipt.client_id}&status=draft`}>Back to receipts to check</Link>
      </p>
    </form>
  );
}
