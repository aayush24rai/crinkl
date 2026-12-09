import { Link } from 'react-router-dom';
import { useT } from '../i18n/I18nProvider';
import { LanguageChoice } from '../shell/LanguageChoice';
import '../soon/soon.css';

// Language works; Account is what exists today (the password page; MFA has no
// settings screen yet); firm and staff management is Coming soon.
export function SettingsPage() {
  const { t } = useT();
  return (
    <main className="shell-page shell-page-narrow">
      <h1>{t('settings.title')}</h1>
      <section className="settings-card">
        <LanguageChoice hint={t('settings.languageHint')} />
      </section>
      <section className="settings-card">
        <h2>{t('settings.account')}</h2>
        <Link to="/account/password" className="settings-link">
          {t('settings.changePassword')}
        </Link>
      </section>
      <section className="settings-card soon-card">
        <span className="soon-badge soon-badge-on-tint">{t('soon.badge')}</span>
        <h2>{t('settings.firm')}</h2>
        <p>{t('settings.firmSoon')}</p>
      </section>
    </main>
  );
}
