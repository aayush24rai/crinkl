import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useSupabase, type Supabase } from '../lib/supabase';
import type { CardBrand, Client, PaymentMethod, Receipt, ReceiptStatus } from '../lib/types';
import { signedUrls } from '../receipts/api';
import { formatCents } from '../receipts/money';
import {
  CARD_BRANDS,
  isCardBrand,
  isLast4,
  isPaymentMethod,
  PAYMENT_METHODS,
  paymentSummary,
} from '../receipts/payment';
import { ErrorMessage, Page } from '../ui';
import { receiptsCsv } from './csv';
import { YearlyArchive } from './YearlyArchive';

const PAGE_SIZE = 50;
// PostgREST caps every response at max_rows (1000 in supabase/config.toml). The
// export pages at that size and stops only at an empty page, so a lower hosted
// cap can't silently cut the file short.
export const EXPORT_PAGE_SIZE = 1000;

// Escapes LIKE wildcards so a typed % or _ matches literally. PostgREST also
// reads * as a wildcard, so it is dropped.
export function likePattern(text: string): string {
  return `%${text.replace(/\*/g, '').replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

type Filters = {
  client: string;
  vendor: string;
  from: string;
  to: string;
  status: '' | ReceiptStatus;
  method: '' | PaymentMethod;
  brand: '' | CardBrand;
  last4: string;
};

// Values that aren't allowed (a hand-edited URL) are dropped, not searched.
function readFilters(params: URLSearchParams): Filters {
  const status = params.get('status');
  const method = params.get('method');
  const brand = params.get('brand');
  const last4 = params.get('last4') ?? '';
  return {
    client: params.get('client') ?? '',
    vendor: params.get('vendor') ?? '',
    from: params.get('from') ?? '',
    to: params.get('to') ?? '',
    status: status === 'draft' || status === 'confirmed' ? status : '',
    method: isPaymentMethod(method) ? method : '',
    brand: isCardBrand(brand) ? brand : '',
    last4: isLast4(last4) ? last4 : '',
  };
}

// One place turns filters into a query, so the list and the export match.
function filteredReceipts(supabase: Supabase, f: Filters) {
  let q = supabase.from('receipts').select('*');
  if (f.client) q = q.eq('client_id', f.client);
  if (f.vendor.trim()) q = q.ilike('vendor', likePattern(f.vendor.trim()));
  if (f.from) q = q.gte('receipt_date', f.from);
  if (f.to) q = q.lte('receipt_date', f.to);
  if (f.status) q = q.eq('status', f.status);
  if (f.method) q = q.eq('payment_method', f.method);
  if (f.brand) q = q.eq('card_brand', f.brand);
  if (f.last4) q = q.eq('card_last4', f.last4);
  return q;
}

export function ArchivePage() {
  const supabase = useSupabase();
  const [params, setParams] = useSearchParams();
  const [clients, setClients] = useState<Pick<Client, 'id' | 'name'>[] | null>(null);
  const [clientsError, setClientsError] = useState<string | null>(null);
  const key = params.toString();

  useEffect(() => {
    void supabase
      .from('clients')
      .select('id, name')
      .order('name')
      .then(({ data, error }) => {
        if (error) setClientsError(`Could not load clients: ${error.message}`);
        else setClients(data);
      });
  }, [supabase]);

  function apply(next: Filters) {
    const query = new URLSearchParams();
    for (const [k, v] of Object.entries(next)) if (v.trim()) query.set(k, v.trim());
    setParams(query);
  }

  const filters = readFilters(params);
  const clientName = new Map((clients ?? []).map((c) => [c.id, c.name]));
  // Keyed by the filters, so a new search (or Back) starts from a fresh first page.
  return (
    <Page title="Receipts">
      <FilterForm key={`filters?${key}`} initial={filters} clients={clients ?? []} onApply={apply} />
      <ErrorMessage message={clientsError} />
      <ExportButton key={`export?${key}`} filters={filters} clientName={clients && clientName} />
      <ReceiptList key={`list?${key}`} query={key} clientName={clientName} />
      <YearlyArchive clients={clients} />
    </Page>
  );
}

function ReceiptList({ query, clientName }: { query: string; clientName: Map<string, string> }) {
  const supabase = useSupabase();
  const [rows, setRows] = useState<Receipt[] | null>(null);
  const [thumbs, setThumbs] = useState<Map<string, string>>(new Map());
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const f = readFilters(new URLSearchParams(query));
    void (async () => {
      const start = page * PAGE_SIZE;
      const { data, error } = await filteredReceipts(supabase, f)
        .order('receipt_date', { ascending: false, nullsFirst: true })
        .order('created_at', { ascending: false })
        .order('id')
        .range(start, start + PAGE_SIZE); // one extra row tells us if there is more
      if (cancelled) return;
      if (error) {
        setError(`Could not load receipts: ${error.message}`);
        return;
      }
      setError(null);
      const pageRows = data.slice(0, PAGE_SIZE);
      setHasMore(data.length > PAGE_SIZE);
      setRows((prev) => (prev ? [...prev, ...pageRows.filter((r) => !prev.some((p) => p.id === r.id))] : pageRows));
      const urls = await signedUrls(
        supabase,
        pageRows.map((r) => r.storage_path),
      );
      if (cancelled) return;
      setThumbs((prev) => new Map([...prev, ...urls]));
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase, query, page]);

  return (
    <>
      <ErrorMessage message={error} />
      {rows === null && !error && <p>Loading…</p>}
      {rows !== null && rows.length === 0 && <p>No receipts match.</p>}
      <ul className="cards">
        {(rows ?? []).map((r) => (
          <li key={r.id} className="card receipt-row">
            <Link to={`/receipts/${r.id}`} className="row-link">
              <Thumb url={thumbs.get(r.storage_path)} />
              <span className="row-text">
                <strong>{r.vendor ?? 'Vendor not set'}</strong>
                <span>
                  {r.receipt_date ?? 'No date'} · {formatCents(r.total_cents) || 'No total'}
                </span>
                {paymentSummary(r) && <span>{paymentSummary(r)}</span>}
                <span className="hint">{clientName.get(r.client_id) ?? ''}</span>
              </span>
              <span className={`badge ${r.status}`}>{r.status === 'draft' ? 'To check' : 'Confirmed'}</span>
            </Link>
          </li>
        ))}
      </ul>
      {hasMore && (
        <button type="button" onClick={() => setPage((p) => p + 1)}>
          Show more
        </button>
      )}
    </>
  );
}

// Today's local date as YYYY-MM-DD, for the file name.
function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// The file is built and saved in the browser; nothing is uploaded.
function saveFile(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  // Some browsers cancel a download whose URL is revoked too soon.
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

// Exports the confirmed receipts matching the applied filters. Disabled until
// client names have loaded, so the client column is never silently empty.
function ExportButton({ filters, clientName }: { filters: Filters; clientName: Map<string, string> | null }) {
  const supabase = useSupabase();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const draftsOnly = filters.status === 'draft';
  // New filters or leaving the page unmounts this; a download in progress then saves nothing.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function download() {
    if (!clientName) return;
    setBusy(true);
    setError(null);
    try {
      const rows: Receipt[] = [];
      for (let start = 0; ; start += EXPORT_PAGE_SIZE) {
        const { data, error } = await filteredReceipts(supabase, { ...filters, status: 'confirmed' })
          .order('receipt_date', { ascending: true, nullsFirst: false })
          .order('created_at', { ascending: true })
          .order('id')
          .range(start, start + EXPORT_PAGE_SIZE - 1);
        if (!mounted.current) return;
        if (error) return setError(`Could not download receipts: ${error.message}`);
        if (data.length === 0) break;
        rows.push(...data);
      }
      saveFile(`receipts-${today()}.csv`, receiptsCsv(rows, clientName));
    } catch {
      setError('Could not download receipts. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <button type="button" disabled={busy || draftsOnly || !clientName} onClick={() => void download()}>
        {busy ? 'Preparing…' : 'Download CSV'}
      </button>
      <p className="hint">
        {draftsOnly
          ? 'Only confirmed receipts are downloaded. Set Status to All or Confirmed.'
          : 'Downloads the confirmed receipts that match this search.'}
      </p>
      <ErrorMessage message={error} />
    </div>
  );
}

// Signed URLs expire after 300 s, so a lazily loaded thumbnail can fail; say so.
function Thumb({ url }: { url: string | undefined }) {
  const [failed, setFailed] = useState(false);
  if (!url || failed) return <span className="no-photo">Photo unavailable</span>;
  return <img src={url} alt="" loading="lazy" onError={() => setFailed(true)} />;
}

function FilterForm({
  initial,
  clients,
  onApply,
}: {
  initial: Filters;
  clients: Pick<Client, 'id' | 'name'>[];
  onApply: (f: Filters) => void;
}) {
  const [form, setForm] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  function submit(e: FormEvent) {
    e.preventDefault();
    const last4 = form.last4.trim();
    if (last4 && !isLast4(last4)) return setError('Type the last 4 digits of the card, like 1234.');
    setError(null);
    onApply(form);
  }
  return (
    <form className="filters" onSubmit={submit}>
      <label>
        Client
        <select value={form.client} onChange={(e) => setForm({ ...form, client: e.target.value })}>
          <option value="">All clients</option>
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Vendor
        <input type="search" value={form.vendor} onChange={(e) => setForm({ ...form, vendor: e.target.value })} />
      </label>
      <label>
        From
        <input type="date" value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} />
      </label>
      <label>
        To
        <input type="date" value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} />
      </label>
      <label>
        Status
        <select
          value={form.status}
          onChange={(e) => setForm({ ...form, status: e.target.value as Filters['status'] })}
        >
          <option value="">All</option>
          <option value="draft">To check</option>
          <option value="confirmed">Confirmed</option>
        </select>
      </label>
      <label>
        Payment method
        <select
          value={form.method}
          onChange={(e) => setForm({ ...form, method: e.target.value as Filters['method'] })}
        >
          <option value="">All</option>
          {PAYMENT_METHODS.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Card brand
        <select value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value as Filters['brand'] })}>
          <option value="">All</option>
          {CARD_BRANDS.map((b) => (
            <option key={b.value} value={b.value}>
              {b.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Card last 4
        <input
          inputMode="numeric"
          autoComplete="off"
          maxLength={4}
          value={form.last4}
          onChange={(e) => setForm({ ...form, last4: e.target.value })}
        />
      </label>
      <ErrorMessage message={error} />
      <button type="submit" className="primary">
        Search
      </button>
    </form>
  );
}
