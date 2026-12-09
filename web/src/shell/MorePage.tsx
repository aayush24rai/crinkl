import { Link } from 'react-router-dom';
import { useT } from '../i18n/I18nProvider';
import { SoonPill } from '../soon/SoonPill';
import { Icon } from './icons';
import { MORE_LIST } from './nav';

// The phone's More tab: everything the bottom tabs leave out.
export function MorePage() {
  const { t } = useT();
  return (
    <main className="shell-page shell-page-narrow">
      <h1>{t('more.title')}</h1>
      <ul className="more-list">
        {MORE_LIST.map((item) => (
          <li key={item.label}>
            <Link to={item.to}>
              <Icon name={item.icon} size={20} />
              <span className="shell-nav-label">{t(item.label)}</span>
              {item.soon && <SoonPill />}
              <Icon name="next" />
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
