import { useId, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useT } from '../i18n/I18nProvider';
import { SoonPill } from '../soon/SoonPill';
import { AccountMenu } from './AccountMenu';
import { ClientSwitcher } from './ClientSwitcher';
import { Icon } from './icons';
import { addTarget, isActive, SIDEBAR_FOOT, SIDEBAR_MAIN, TABS_LEFT, TABS_RIGHT, type NavItem } from './nav';
import './shell.css';

// The signed-in frame: a sidebar on computers (≥1024px), bottom tabs on phones and
// tablets. Both are in the DOM; CSS hides one with display: none, which also takes it
// out of the accessibility tree.
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="shell">
      <Sidebar />
      <div className="shell-main">
        <TopBar />
        <div className="shell-content">{children}</div>
      </div>
      <BottomTabs />
    </div>
  );
}

function Logo() {
  const { t } = useT();
  return (
    <Link to="/" className="shell-logo" aria-label={t('nav.brand')}>
      <span className="shell-logo-tile">
        <Icon name="logo" size={20} strokeWidth={2.2} />
      </span>
      <span className="shell-logo-word" aria-hidden="true">
        crinkl
      </span>
    </Link>
  );
}

function NavLink({ item, className }: { item: NavItem; className: string }) {
  const { t } = useT();
  const { pathname } = useLocation();
  return (
    <Link to={item.to} className={className} aria-current={isActive(item, pathname) ? 'page' : undefined}>
      <Icon name={item.icon} size={className === 'shell-tab' ? 22 : 18} />
      <span className="shell-nav-label">{t(item.label)}</span>
      {item.soon && <SoonPill />}
    </Link>
  );
}

function Sidebar() {
  const { t } = useT();
  const { pathname } = useLocation();
  return (
    <aside className="shell-sidebar">
      <Logo />
      <Link to={addTarget(pathname)} className="shell-add">
        <Icon name="plus" strokeWidth={2.4} />
        {t('nav.addReceipts')}
      </Link>
      <nav aria-label={t('nav.label')} className="shell-sidebar-nav">
        <ul>
          {SIDEBAR_MAIN.map((item) => (
            <li key={item.label}>
              <NavLink item={item} className="shell-nav" />
            </li>
          ))}
        </ul>
        <ul className="shell-sidebar-foot">
          {SIDEBAR_FOOT.map((item) => (
            <li key={item.label}>
              <NavLink item={item} className="shell-nav" />
            </li>
          ))}
        </ul>
      </nav>
    </aside>
  );
}

// Search isn't built yet: a focusable, read-only field whose hint says so. On phones
// it's an icon button whose name says so, distinct from a page's own Search button.
function SearchSoon({ compact }: { compact?: boolean }) {
  const { t } = useT();
  const hintId = useId();
  if (compact) {
    return (
      <span className="shell-search-wrap shell-phone">
        <button type="button" className="shell-icon-button" aria-label={t('search.soonButton')} aria-disabled="true">
          <Icon name="search" size={20} />
        </button>
        <span className="shell-tooltip" aria-hidden="true">
          {t('soon.badge')}
        </span>
      </span>
    );
  }
  return (
    <span className="shell-search-wrap shell-search shell-desktop">
      <Icon name="search" />
      <input
        type="search"
        readOnly
        aria-disabled="true"
        aria-label={t('search.label')}
        aria-describedby={hintId}
        placeholder={t('search.placeholder')}
      />
      <span id={hintId} className="shell-tooltip" role="tooltip">
        {t('soon.badge')}
      </span>
    </span>
  );
}

function TopBar() {
  const { t } = useT();
  return (
    <header className="shell-topbar">
      <span className="shell-phone">
        <Logo />
      </span>
      <SearchSoon />
      <span className="shell-desktop">
        <ClientSwitcher />
      </span>
      <span className="shell-topbar-end">
        <SearchSoon compact />
        <Link to="/help" className="shell-icon-button shell-desktop" aria-label={t('topbar.help')}>
          <Icon name="help" size={20} />
        </Link>
        <AccountMenu />
      </span>
    </header>
  );
}

function BottomTabs() {
  const { t } = useT();
  const { pathname } = useLocation();
  return (
    <nav aria-label={t('nav.tabsLabel')} className="shell-tabs">
      {TABS_LEFT.map((item) => (
        <NavLink key={item.label} item={item} className="shell-tab" />
      ))}
      <Link to={addTarget(pathname)} className="shell-tab shell-tab-add">
        <span className="shell-tab-add-button">
          <Icon name="plus" size={26} strokeWidth={2.4} />
        </span>
        <span className="shell-nav-label">{t('nav.add')}</span>
      </Link>
      {TABS_RIGHT.map((item) => (
        <NavLink key={item.label} item={item} className="shell-tab" />
      ))}
    </nav>
  );
}
