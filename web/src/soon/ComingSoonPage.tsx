import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useT } from '../i18n/I18nProvider';
import './soon.css';

export type SoonTopic = 'statements' | 'reconcile' | 'reports';
const STEPS = [1, 2, 3] as const;

// A section that isn't built yet (docs/design/2026-12-08-app-layout/Statements.html).
// Static, translated content only: no Supabase call and no other request.
export function ComingSoonPage({
  topic,
  computer = false,
  illustration,
}: {
  topic: SoonTopic;
  computer?: boolean;
  illustration?: ReactNode;
}) {
  const { t } = useT();
  return (
    <main className="shell-page">
      <h1>{t(`soon.${topic}.title`)}</h1>
      <section className="soon-hero">
        <div className="soon-hero-text">
          <span className="soon-badge">{t('soon.badge')}</span>
          <h2>{t(`soon.${topic}.headline`)}</h2>
          <p>{t(`soon.${topic}.promise`)}</p>
          {computer && <p className="soon-computer">{t('soon.computer')}</p>}
        </div>
        {illustration && (
          <div className="soon-art" aria-hidden="true">
            {illustration}
          </div>
        )}
      </section>
      <ol className="soon-steps" aria-label={t('soon.steps')}>
        {STEPS.map((n) => (
          <li key={n}>
            <span className="soon-step-n" aria-hidden="true">
              {n}
            </span>
            <h3>{t(`soon.${topic}.step${n}.title`)}</h3>
            <p>{t(`soon.${topic}.step${n}.body`)}</p>
          </li>
        ))}
      </ol>
      <div className="soon-meantime">
        <p>{t(`soon.${topic}.meantime`)}</p>
        <Link to="/archive">{t('soon.goToExports')}</Link>
      </div>
    </main>
  );
}
