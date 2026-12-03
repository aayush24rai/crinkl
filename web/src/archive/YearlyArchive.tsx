import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useSupabase } from '../lib/supabase';
import type { Client } from '../lib/types';
import { ErrorMessage } from '../ui';
import { archiveFileName, ArchiveError, writeYearlyArchive } from './buildArchive';
import { ZipLimitError } from './zip';

export const UNSUPPORTED_MESSAGE =
  'Saving a yearly archive needs Chrome or Edge on a computer. It is saved straight to a file you choose.';

// One ZIP per client per year, streamed to a file the user picks (Chrome and
// Edge). Independent of the search filters above it.
export function YearlyArchive({ clients }: { clients: Pick<Client, 'id' | 'name'>[] | null }) {
  const supabase = useSupabase();
  const lastYear = new Date().getFullYear() - 1;
  const [clientId, setClientId] = useState('');
  const [year, setYear] = useState(String(lastYear));
  const [progress, setProgress] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  const supported = typeof window.showSaveFilePicker === 'function';

  // Leaving the page stops a download in progress; the file is then discarded.
  useEffect(() => () => controller.current?.abort(), []);

  async function download(e: FormEvent) {
    e.preventDefault();
    const client = clients?.find((c) => c.id === clientId);
    const y = Number(year);
    setDone(null);
    if (!client) return setError('Choose a client.');
    if (!Number.isInteger(y) || y < 1 || y > 9999) return setError('Type a year, like 2025.');
    setError(null);
    // Made before the picker opens, so leaving the page while it is open also stops the download.
    const abort = new AbortController();
    controller.current = abort;

    // The picker must open straight from the click, before any other await.
    let handle: FileSystemFileHandle;
    try {
      handle = await window.showSaveFilePicker!({
        suggestedName: archiveFileName(y, client.name),
        types: [{ description: 'ZIP archive', accept: { 'application/zip': ['.zip'] } }],
      });
    } catch (err) {
      if (abort.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) return;
      return setError('Could not open the save dialog. Try again.');
    }
    if (abort.signal.aborted) return;

    let writable: FileSystemWritableFileStream | null = null;
    setProgress('Preparing…');
    try {
      writable = await handle.createWritable();
      const out = writable;
      const { dated, undated } = await writeYearlyArchive({
        supabase,
        client,
        year: y,
        sink: { write: (bytes) => out.write(bytes) },
        signal: abort.signal,
        onProgress: (n, total) => {
          if (!abort.signal.aborted) setProgress(`Saving ${n} of ${total}…`);
        },
      });
      abort.signal.throwIfAborted();
      await out.close();
      const total = dated + undated;
      setDone(
        `Saved ${total} ${total === 1 ? 'receipt' : 'receipts'} for ${y}` +
          (undated ? `, including ${undated} with no date (uploaded in ${y}).` : '.'),
      );
    } catch (err) {
      // abort() discards the temporary file, so no partial archive is left.
      await writable?.abort().catch(() => {});
      if (abort.signal.aborted) return;
      if (err instanceof ArchiveError || err instanceof ZipLimitError) {
        setError(`${err.message} Nothing was saved.`);
      } else {
        setError('Could not save the archive. Nothing was saved. Try again.');
      }
    } finally {
      if (!abort.signal.aborted) setProgress(null);
      if (controller.current === abort) controller.current = null;
    }
  }

  const busy = progress !== null;
  return (
    <form className="filters" onSubmit={(e) => void download(e)}>
      <h2>Yearly archive</h2>
      <p className="hint">
        One ZIP file for one client and year: the receipt photos as stored, an index, a description of the system,
        and checksums. Confirmed receipts only. A receipt with no date goes in the archive for the year it was uploaded
        (UTC). The file is made in your browser and is not encrypted: keep it somewhere safe.
      </p>
      <label>
        Client
        <select value={clientId} disabled={busy} onChange={(e) => setClientId(e.target.value)}>
          <option value="">Choose a client</option>
          {(clients ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Year
        <input
          type="number"
          inputMode="numeric"
          min={1}
          max={9999}
          value={year}
          disabled={busy}
          onChange={(e) => setYear(e.target.value)}
        />
      </label>
      <button type="submit" disabled={!supported || busy || !clients}>
        {busy ? progress : 'Download yearly archive'}
      </button>
      {!supported && <p className="hint">{UNSUPPORTED_MESSAGE}</p>}
      {done && <p role="status">{done}</p>}
      <ErrorMessage message={error} />
    </form>
  );
}
