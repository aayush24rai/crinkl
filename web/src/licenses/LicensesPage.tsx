import { OpenPage } from '../help/OpenPage';
import { Page } from '../ui';
import data from './licenses.generated.json';
import './licenses.css';

type Component = {
  name: string;
  version: string;
  license: string;
  source: string;
  text: string;
  note?: string;
};

const components: Component[] = data.components;
const texts: Record<string, string> = data.texts;

// Each license text once, with every component it covers, in list order.
const groups = [...new Set(components.map((c) => c.text))].map((id) => ({
  id,
  text: texts[id] ?? '',
  covers: components.filter((c) => c.text === id),
}));

export function LicensesPage() {
  return (
    <OpenPage>
      <Page title="Open-source licenses">
        <p>
          Crinkl includes these open-source components. Each is listed with its version, license and source code,
          followed by the full license texts.
        </p>
        <ul className="licenses-list">
          {components.map((c) => (
            <li key={`${c.name}@${c.version}`}>
              <a href={c.source} rel="noreferrer">
                {c.name}
              </a>{' '}
              {c.version}: <a href={`#license-${c.text}`}>{c.license}</a>
              {c.note && <> ({c.note})</>}
            </li>
          ))}
        </ul>
        <h2>License texts</h2>
        {groups.map((g) => (
          <section key={g.id} id={`license-${g.id}`} className="licenses-text">
            <h3>{[...new Set(g.covers.map((c) => c.license))].join(', ')}</h3>
            <p>For: {g.covers.map((c) => c.name).join(', ')}</p>
            <pre>{g.text}</pre>
          </section>
        ))}
      </Page>
    </OpenPage>
  );
}
