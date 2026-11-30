import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useSupabase } from '../lib/supabase';
import type { Client, Receipt, ReceiptStatus } from '../lib/types';
import { signedUrls } from '../receipts/api';
import { formatCents } from '../receipts/money';
import { ErrorMessage, Page } from '../ui';

const PAGE_SIZE = 50;

// Escapes LIKE wildcards so a typed % or _ matches literally. PostgREST also
// reads * as a wildcard, so it is dropped.
export function likePattern(text: string): string {
  return `%${text.replace(/\*/g, '').replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

type Filters = { client: string; vendor: string; from: string; to: string; status: '' | ReceiptStatus };

function readFilters(params: URLSearchParams): Filters {
  const status = params.get('status');
  return {
    client: params.get('client') ?? '',
    vendor: params.get('vendor') ?? '',
    from: params.get('from') ?? '',
    to: params.get('to') ?? '',
    status: status === 'draft' || status === 'confirmed' ? status : '',
  };
}

export function ArchivePage() {
  const supabase = useSupabase();
  const [params, setParams] = useSearchParams();
  const [clients, setClients] = useState<Pick<Client, 'id' | 'name'>[]>([]);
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

  // Keyed by the filters, so a new search (or Back) starts from a fresh first page.
  return (
    <Page title="Receipts">
      <FilterForm key={key} initial={readFilters(params)} clients={clients} onApply={apply} />
      <ErrorMessage message={clientsError} />
      <ReceiptList key={key} query={key} clientName={new Map(clients.map((c) => [c.id, c.name]))} />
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
      let q = supabase.from('receipts').select('*');
      if (f.client) q = q.eq('client_id', f.client);
      if (f.vendor.trim()) q = q.ilike('vendor', likePattern(f.vendor.trim()));
      if (f.from) q = q.gte('receipt_date', f.from);
      if (f.to) q = q.lte('receipt_date', f.to);
      if (f.status) q = q.eq('status', f.status);
      const start = page * PAGE_SIZE;
      const { data, error } = await q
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
  function submit(e: FormEvent) {
    e.preventDefault();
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
      <button type="submit" className="primary">
        Search
      </button>
    </form>
  );
}
