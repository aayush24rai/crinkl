import { useId } from 'react';
import { useSetLang, useT, type Lang } from '../i18n/I18nProvider';

const LANGS: Lang[] = ['en', 'es'];

// English / Español radios, in Settings and in the account menu.
export function LanguageChoice({ hint }: { hint?: string }) {
  const { t, lang } = useT();
  const setLang = useSetLang();
  const name = useId();
  return (
    <fieldset className="shell-language">
      <legend>{t('lang.label')}</legend>
      {LANGS.map((l) => (
        <label key={l} className="shell-radio">
          <input type="radio" name={name} checked={lang === l} onChange={() => setLang(l)} />
          {/* Each language name is shown in its own language. */}
          <span lang={l}>{t(`lang.${l}`)}</span>
        </label>
      ))}
      {hint && <p className="shell-hint-text">{hint}</p>}
    </fieldset>
  );
}
