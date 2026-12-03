import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useSupabase } from '../lib/supabase';
import type { CardBrand, PaymentMethod, Receipt } from '../lib/types';
import type { OcrField } from '../ocr/parse';
import { ErrorMessage, Page } from '../ui';
import { deleteDraft, saveDraft, signedUrl } from './api';
import { cardHint, forgetCardHint } from './cardHints';
import { checkMarks, forgetCheckMarks } from './checkMarks';
import { centsToInput, formatCents, parseDollars } from './money';
import { brandLabel, CARD_BRANDS, isCardMethod, isLast4, methodLabel, PAYMENT_METHODS } from './payment';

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
      <p className="success">Confirmed. It can't be changed. Ask the person who set up your Crinkl account if something is wrong.</p>
      <dl className="details">
        <dt>Vendor</dt>
        <dd>{receipt.vendor ?? '—'}</dd>
        <dt>Date</dt>
        <dd>{receipt.receipt_date ?? '—'}</dd>
        <dt>Total</dt>
        <dd>{formatCents(receipt.total_cents) || '—'}</dd>
        <dt>Payment method</dt>
        <dd>{methodLabel(receipt.payment_method) || '—'}</dd>
        {isCardMethod(receipt.payment_method) && (
          <>
            <dt>Card brand</dt>
            <dd>{brandLabel(receipt.card_brand) || '—'}</dd>
            <dt>Card last 4</dt>
            <dd>{receipt.card_last4 ?? '—'}</dd>
          </>
        )}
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
  // Card details OCR found without a card method (see cardHints.ts).
  const [hint] = useState(() => (isCardMethod(receipt.payment_method) ? null : cardHint(receipt.id)));
  const [method, setMethod] = useState<PaymentMethod | ''>(receipt.payment_method ?? '');
  const [brand, setBrand] = useState<CardBrand | ''>(receipt.card_brand ?? hint?.card_brand ?? '');
  const [last4, setLast4] = useState(receipt.card_last4 ?? hint?.card_last4 ?? '');
  const card = isCardMethod(method || null);
  // Prefilled fields OCR wasn't sure of (see checkMarks.ts). A mark goes when staff
  // edit the field or save.
  const [marks, setMarks] = useState(() => new Set(checkMarks(receipt.id)));
  const unmark = (field: OcrField) =>
    setMarks((all) => (all.has(field) ? new Set([...all].filter((f) => f !== field)) : all));
  const describedBy = (field: OcrField) => (marks.has(field) ? `check-${field}` : undefined);
  const mark = (field: OcrField) =>
    marks.has(field) && (
      <p className="check-mark" id={`check-${field}`}>
        Check this
      </p>
    );
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Staff check the stored photo itself before confirming (Rev. Proc. 97-22 asks that
  // every letter and digit be readable). Unticked on every visit; not stored.
  const [photoChecked, setPhotoChecked] = useState(false);

  async function save(confirm: boolean) {
    const totalCents = parseDollars(total);
    if (totalCents === undefined) return setError('Type the total as a number, like 12.34.');
    if (card && last4 && !isLast4(last4)) return setError('Type only the last 4 digits of the card, like 1234.');
    if (confirm) {
      if (!vendor.trim() || !date || totalCents === null || !method) {
        return setError('Fill in vendor, date, total and payment method before confirming.');
      }
      if (!window.confirm('Confirm this receipt? After this, it cannot be changed or deleted.')) return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await saveDraft(
        supabase,
        receipt,
        {
          vendor: vendor.trim() || null,
          receipt_date: date || null,
          total_cents: totalCents,
          payment_method: method || null,
          // The database takes these only with a card method.
          card_brand: card ? brand || null : null,
          card_last4: card ? last4 || null : null,
        },
        confirm,
      );
      // Until the card details are saved (or the receipt is locked), the hint stays.
      if (card || confirm) forgetCardHint(receipt.id);
      forgetCheckMarks(receipt.id);
      setMarks(new Set());
      onSaved(saved);
      if (!confirm) setNotice('Saved. It still needs to be confirmed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  }

  // Cash, check, other and unknown have no card: hide and clear the card fields.
  function chooseMethod(next: PaymentMethod | '') {
    setMethod(next);
    unmark('payment_method');
    if (next !== '' && !isCardMethod(next)) {
      setBrand('');
      setLast4('');
      unmark('card_brand');
      unmark('card_last4');
    }
  }

  async function remove() {
    if (!window.confirm('Delete this receipt and its photo?')) return;
    setBusy(true);
    setError(null);
    try {
      await deleteDraft(supabase, receipt);
      forgetCardHint(receipt.id);
      forgetCheckMarks(receipt.id);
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
            <input
              value={vendor}
              onChange={(e) => {
                setVendor(e.target.value);
                unmark('vendor');
              }}
              maxLength={200}
              aria-describedby={describedBy('vendor')}
            />
          </label>
          {mark('vendor')}
          <label>
            Date
            <input
              type="date"
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                unmark('receipt_date');
              }}
              aria-describedby={describedBy('receipt_date')}
            />
          </label>
          {mark('receipt_date')}
          <label>
            Total ($)
            <input
              inputMode="decimal"
              value={total}
              onChange={(e) => {
                setTotal(e.target.value);
                unmark('total_cents');
              }}
              placeholder="0.00"
              aria-describedby={describedBy('total_cents')}
            />
          </label>
          {mark('total_cents')}
          <label>
            Payment method
            <select
              value={method}
              onChange={(e) => chooseMethod(e.target.value as PaymentMethod | '')}
              aria-describedby={describedBy('payment_method')}
            >
              <option value="">Choose…</option>
              {PAYMENT_METHODS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
          {mark('payment_method')}
          {method === '' && hint && (
            <p className="hint">Card details were found. Choose Credit card or Debit card to keep them.</p>
          )}
          {(card || (method === '' && hint)) && (
            <>
              <label>
                Card brand
                <select
                  value={brand}
                  onChange={(e) => {
                    setBrand(e.target.value as CardBrand | '');
                    unmark('card_brand');
                  }}
                  aria-describedby={describedBy('card_brand')}
                >
                  <option value="">Not shown</option>
                  {CARD_BRANDS.map((b) => (
                    <option key={b.value} value={b.value}>
                      {b.label}
                    </option>
                  ))}
                </select>
              </label>
              {mark('card_brand')}
              <label>
                Card last 4
                <input
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={4}
                  value={last4}
                  onChange={(e) => {
                    setLast4(e.target.value);
                    unmark('card_last4');
                  }}
                  placeholder="1234"
                  aria-describedby={describedBy('card_last4')}
                />
              </label>
              {mark('card_last4')}
            </>
          )}
        </>
      )}
      {photoOk && (
        <label className="check">
          <input type="checkbox" checked={photoChecked} onChange={(e) => setPhotoChecked(e.target.checked)} />
          The photo shows the whole receipt and every number is readable.
        </label>
      )}
      {photoOk && !method && <p className="hint">Choose a payment method to confirm.</p>}
      {photoOk && !photoChecked && <p className="hint">Check the photo to confirm. If it is unreadable, delete this receipt and take the photo again.</p>}
      <ErrorMessage message={error} />
      {notice && (
        <p className="success" role="status">
          {notice}
        </p>
      )}
      <div className="actions">
        {photoOk && (
          <>
            <button type="button" className="primary" disabled={busy || !method || !photoChecked} onClick={() => void save(true)}>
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
