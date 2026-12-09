import { useT } from '../i18n/I18nProvider';
import './soon.css';

// The "Soon" label beside a nav item, tab or More row for what isn't built yet. The
// leading space keeps the link's name "Statements Soon"; layout collapses it.
export function SoonPill() {
  const { t } = useT();
  return <span className="soon-pill">{` ${t('soon.pill')}`}</span>;
}
