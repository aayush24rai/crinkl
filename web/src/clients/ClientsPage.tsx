import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useSession } from '../auth/session';
import { saveErrorMessage } from '../lib/errors';
import { useSupabase } from '../lib/supabase';
import type { Client, Firm } from '../lib/types';
import { ErrorMessage, Page } from '../ui';

export function ClientsPage() {
  const supabase = useSupabase();
  const { state } = useSession();
  const firmIds = state.kind === 'ready' ? state.firmIds : [];
  const [clients, setClients] = useState<Client[] | null>(null);
  const [firms, setFirms] = useState<Pick<Firm, 'id' | 'name'>[]>([]);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);

  const [version, setVersion] = useState(0);

  useEffect(() => {
    void supabase
      .from('clients')
      .select('*')
      .order('name')
      .then(({ data, error }) => {
        if (error) return setError(`Could not load clients: ${error.message}`);
        setError(null);
        setClients(data);
      });
  }, [supabase, version]);

  useEffect(() => {
    if (firmIds.length < 2) return;
    void supabase
      .from('firms')
      .select('id, name')
      .order('name')
      .then(({ data, error }) => {
        if (error) setError(`Could not load firms: ${error.message}`);
        else setFirms(data);
      });
  }, [supabase, firmIds.length]);

  const needle = search.trim().toLowerCase();
  const shown = (clients ?? []).filter((c) => c.name.toLowerCase().includes(needle));

  return (
    <Page title="Clients">
      <p>Pick a client to add receipts or see their receipts.</p>
      <ErrorMessage message={error} />
      {clients !== null && clients.length > 5 && (
        <label>
          Find a client
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
      )}
      {clients === null && !error && <p>Loading…</p>}
      {clients !== null && clients.length === 0 && <p>No clients yet. Add the first one below.</p>}
      <ul className="cards">
        {shown.map((c) => (
          <li key={c.id} className="card">
            <strong>{c.name}</strong>
            <div className="actions">
              <Link className="button primary" to={`/clients/${c.id}/capture`}>
                Add receipts
              </Link>
              <Link className="button" to={`/archive?client=${c.id}`}>
                See receipts
              </Link>
            </div>
          </li>
        ))}
      </ul>
      <AddClient firmIds={firmIds} firms={firms} onAdded={() => setVersion((v) => v + 1)} />
    </Page>
  );
}

function AddClient({
  firmIds,
  firms,
  onAdded,
}: {
  firmIds: string[];
  firms: Pick<Firm, 'id' | 'name'>[];
  onAdded: () => void;
}) {
  const supabase = useSupabase();
  const [name, setName] = useState('');
  const [firmId, setFirmId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const chosenFirm = firmIds.length === 1 ? firmIds[0] : firmId;

  async function submit(e: FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return setError('Type the client name.');
    if (!chosenFirm) return setError('Pick the firm this client belongs to.');
    setBusy(true);
    setError(null);
    const { error } = await supabase
      .from('clients')
      .insert({ id: crypto.randomUUID(), firm_id: chosenFirm, name: trimmed });
    setBusy(false);
    if (error) return setError(saveErrorMessage('Could not add the client', error));
    setName('');
    onAdded();
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="stack panel">
      <h2>Add a client</h2>
      <label>
        Client name
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={200} />
      </label>
      {firmIds.length > 1 && (
        <label>
          Firm
          <select value={firmId} onChange={(e) => setFirmId(e.target.value)}>
            <option value="">Choose…</option>
            {firms.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <ErrorMessage message={error} />
      <button type="submit" disabled={busy}>
        {busy ? 'Adding…' : 'Add client'}
      </button>
    </form>
  );
}
