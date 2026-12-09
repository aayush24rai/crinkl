import { useEffect, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useSetLang, useT, type Lang } from '../i18n/I18nProvider';
import './landing.css';

// The public face of the app at `/`, for visitors who aren't signed in
// (docs/design/2026-12-08-app-layout/Landing.html). It makes no requests of its own.

const CONTACT_URL = 'https://github.com/aayush24rai/crinkl';
const LANGS: Lang[] = ['en', 'es'];

// Synthetic values in the illustration; they stay the same in every language.
const ART = { vendor: 'Corner Hardware', date: 'Dec 5, 2026', total: '$48.20', client: 'Rivera Landscaping' };

function Svg({ children }: { children: ReactNode }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

const ICONS = {
  clients: (
    <Svg>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5M16 4.5a3.5 3.5 0 0 1 0 7M18 14.8c1.9.7 3.1 2.4 3.5 5.2" />
    </Svg>
  ),
  exports: (
    <Svg>
      <path d="M12 4v11M7 10l5 5 5-5M4 20h16" />
    </Svg>
  ),
  spanish: (
    <Svg>
      <path d="M4 5h16v11H8l-4 4z" />
    </Svg>
  ),
  locked: (
    <Svg>
      <path d="M5 12l5 5 9-10" />
    </Svg>
  ),
  device: (
    <Svg>
      <rect x="6" y="2" width="12" height="20" rx="3" />
      <path d="M11 18h2" />
    </Svg>
  ),
  mfa: (
    <Svg>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </Svg>
  ),
  firm: (
    <Svg>
      <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" />
    </Svg>
  ),
  location: (
    <Svg>
      <path d="M12 21s-7-6.5-7-12a7 7 0 0 1 14 0c0 5.5-7 12-7 12z" />
      <path d="M4 4l16 16" />
    </Svg>
  ),
};

type CardKey = 'firms.clients' | 'firms.exports' | 'firms.spanish' | 'firms.locked' | 'privacy.device' | 'privacy.mfa' | 'privacy.firm' | 'privacy.location';

function IconCard({ id, icon }: { id: CardKey; icon: ReactNode }) {
  const { t } = useT();
  return (
    <div className="landing-card">
      <div className="landing-icon">{icon}</div>
      <h3>{t(`landing.${id}.title`)}</h3>
      <p>{t(`landing.${id}.body`)}</p>
    </div>
  );
}

function LanguageSwitch() {
  const { t, lang } = useT();
  const setLang = useSetLang();
  return (
    <div role="group" aria-label={t('lang.label')} className="landing-lang">
      {LANGS.map((l) => (
        // Each language name is shown in its own language.
        <button key={l} type="button" lang={l} aria-pressed={lang === l} onClick={() => setLang(l)}>
          {t(`lang.${l}`)}
        </button>
      ))}
    </div>
  );
}

// The hero's drawing of the app: decoration only.
function HeroArt() {
  const { t } = useT();
  return (
    <div className="landing-art" aria-hidden="true">
      <div className="landing-art-phone">
        <div className="landing-art-heading">{t('landing.art.add')}</div>
        <div className="landing-art-photo">
          <div className="landing-art-receipt">
            <div className="landing-art-line landing-art-line-strong landing-art-line-title" />
            <div className="landing-art-line" />
            <div className="landing-art-line landing-art-line-80" />
            <div className="landing-art-line landing-art-line-60" />
            <div className="landing-art-line landing-art-line-strong landing-art-line-total" />
          </div>
        </div>
        <div className="landing-art-button landing-art-button-primary">{t('landing.art.takePhoto')}</div>
        <div className="landing-art-button">{t('landing.art.library')}</div>
      </div>
      <div className="landing-art-card">
        <div className="landing-art-heading">{t('landing.art.check')}</div>
        <div className="landing-art-row">
          <span>{t('landing.art.vendor')}</span>
          <b>{ART.vendor}</b>
        </div>
        <div className="landing-art-row">
          <span>{t('landing.art.date')}</span>
          <b>{ART.date}</b>
        </div>
        <div className="landing-art-row landing-art-row-unsure">
          <span>{t('landing.art.total')}</span>
          <b>{ART.total}</b>
        </div>
        <div className="landing-art-button landing-art-button-primary">{t('landing.art.confirm')}</div>
      </div>
      <div className="landing-art-saved">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 12l5 5 9-10" />
        </svg>
        {t('landing.art.saved', { client: ART.client })}
      </div>
    </div>
  );
}

export function LandingPage() {
  const { t } = useT();
  const title = t('landing.title');

  useEffect(() => {
    const previous = document.title;
    document.title = title;
    return () => {
      document.title = previous;
    };
  }, [title]);

  return (
    <div className="landing">
      <header className="landing-header">
        <div className="landing-wrap">
          <Link to="/" className="landing-logo" aria-label={t('nav.brand')}>
            <span className="landing-logo-mark">
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" />
                <path d="M9 8h6M9 12h6" />
              </svg>
            </span>
            <span className="landing-wordmark">crinkl</span>
          </Link>
          <nav aria-label={t('landing.sections')} className="landing-sections">
            <a href="#how" className="landing-section-link">{t('landing.nav.how')}</a>
            <a href="#firms" className="landing-section-link">{t('landing.nav.firms')}</a>
            <a href="#privacy" className="landing-section-link">{t('landing.nav.privacy')}</a>
          </nav>
          <div className="landing-actions">
            <LanguageSwitch />
            <Link to="/sign-in" className="landing-signin">{t('landing.signIn')}</Link>
          </div>
        </div>
      </header>

      <main>
        <section className="landing-wrap landing-hero">
          <div className="landing-hero-text">
            <span className="landing-badge">{t('landing.hero.badge')}</span>
            <h1>{t('landing.hero.title')}</h1>
            <p className="landing-lead">{t('landing.hero.lead')}</p>
            <div className="landing-ctas">
              <Link to="/sign-in" className="landing-cta landing-cta-primary">{t('landing.signIn')}</Link>
              <a href={CONTACT_URL} className="landing-cta landing-cta-secondary">{t('landing.contact')}</a>
            </div>
            <p className="landing-note">{t('landing.hero.note')}</p>
          </div>
          <HeroArt />
        </section>

        <section id="how" className="landing-wrap landing-section">
          <div className="landing-section-head">
            <p className="landing-eyebrow">{t('landing.how.eyebrow')}</p>
            <h2>{t('landing.how.title')}</h2>
          </div>
          <div className="landing-grid">
            {(['step1', 'step2', 'step3'] as const).map((step, i) => (
              <div key={step} className="landing-card">
                <span className="landing-step">{i + 1}</span>
                <h3>{t(`landing.how.${step}.title`)}</h3>
                <p>{t(`landing.how.${step}.body`)}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="firms" className="landing-firms">
          <div className="landing-wrap">
            <div className="landing-firms-text">
              <p className="landing-eyebrow">{t('landing.firms.eyebrow')}</p>
              <h2>{t('landing.firms.title')}</h2>
              <p>{t('landing.firms.lead')}</p>
            </div>
            <div className="landing-grid">
              <IconCard id="firms.clients" icon={ICONS.clients} />
              <IconCard id="firms.exports" icon={ICONS.exports} />
              <IconCard id="firms.spanish" icon={ICONS.spanish} />
              <IconCard id="firms.locked" icon={ICONS.locked} />
            </div>
          </div>
        </section>

        <section id="privacy" className="landing-wrap landing-section landing-privacy">
          <div className="landing-section-head">
            <p className="landing-eyebrow">{t('landing.privacy.eyebrow')}</p>
            <h2>{t('landing.privacy.title')}</h2>
          </div>
          <div className="landing-grid">
            <IconCard id="privacy.device" icon={ICONS.device} />
            <IconCard id="privacy.mfa" icon={ICONS.mfa} />
            <IconCard id="privacy.firm" icon={ICONS.firm} />
            <IconCard id="privacy.location" icon={ICONS.location} />
          </div>
        </section>

        <section className="landing-wrap landing-section">
          <div className="landing-soon">
            <div className="landing-soon-text">
              <span className="landing-soon-badge">{t('soon.badge')}</span>
              <h2>{t('landing.soon.title')}</h2>
              <p>{t('landing.soon.body')}</p>
            </div>
            <div className="landing-soon-contact">
              <p>{t('landing.soon.questions')}</p>
              <a href={CONTACT_URL} className="landing-cta landing-cta-mint">{t('landing.contact')}</a>
            </div>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="landing-wrap">
          <span className="landing-footer-brand">crinkl</span>
          <span>{t('landing.footer.copyright')}</span>
          <div className="landing-footer-links">
            <Link to="/licenses">{t('landing.footer.licenses')}</Link>
            <Link to="/sign-in">{t('landing.signIn')}</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
