import { formatMoney } from '../i18n/format';
import { useT } from '../i18n/I18nProvider';
import { Icon } from '../shell/icons';
import { ComingSoonPage } from './ComingSoonPage';

// Invented sample rows from the Statements mockup, for the decorative picture only.
const SAMPLE = [
  { vendor: 'Green Thumb Supply', cents: 21240, matched: true },
  { vendor: 'Valley Equipment Rental', cents: 54000, matched: true },
  { vendor: 'Lunch Spot', cents: 1850, matched: false },
];

function MatchPicture() {
  const { t, lang } = useT();
  return (
    <ul>
      {SAMPLE.map((row) => (
        <li key={row.vendor}>
          {row.matched ? (
            <span className="soon-dot">
              <Icon name="check" size={13} strokeWidth={3} />
            </span>
          ) : (
            <span className="soon-dot soon-dot-missing" />
          )}
          <span className="soon-art-vendor">{row.vendor}</span>
          {row.matched ? <b>{formatMoney(lang, row.cents)}</b> : <span className="soon-art-missing">{t('soon.noReceipt')}</span>}
        </li>
      ))}
    </ul>
  );
}

export function StatementsPage() {
  return <ComingSoonPage topic="statements" computer illustration={<MatchPicture />} />;
}

export function ReconcilePage() {
  return <ComingSoonPage topic="reconcile" computer />;
}

export function ReportsPage() {
  return <ComingSoonPage topic="reports" />;
}
