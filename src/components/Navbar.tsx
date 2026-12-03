import anyConvertLogoAvif from '../img/optimized/AnyConvert-Clay-crop.avif';
import anyConvertLogo from '../img/optimized/AnyConvert-Clay-crop.webp';
import type { Locale } from '../i18n/types';
import { useI18n } from '../i18n/useI18n';

const LOCALES: readonly { code: Locale; label: string }[] = [
  { code: 'en', label: 'EN' },
  { code: 'id', label: 'ID' },
];

export function Navbar() {
  const { locale, setLocale, t } = useI18n();

  return (
    <header className="w-full pt-5 pb-3">
      <nav
        aria-label={t.brand.name}
        className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8"
      >
        <a
          href="#top"
          className="clay-focus inline-flex items-center rounded-2xl py-1 pr-2 transition-opacity hover:opacity-90"
        >
          <picture className="contents">
            <source srcSet={anyConvertLogoAvif} type="image/avif" />
            <img
              src={anyConvertLogo}
              alt={t.brand.logoAlt}
              decoding="async"
              className="h-10 w-auto sm:h-12"
              style={{ filter: 'drop-shadow(0 2px 6px rgba(15, 23, 42, 0.16))' }}
            />
          </picture>
        </a>

        <div
          role="group"
          aria-label={t.controls.languageSwitcherLabel}
          className="clay-recessed inline-flex shrink-0 items-center gap-1 rounded-2xl p-1"
        >
          {LOCALES.map(({ code, label }) => {
            const isActive = locale === code;
            return (
              <button
                key={code}
                type="button"
                aria-pressed={isActive}
                onClick={() => setLocale(code)}
                className={`clay-focus cursor-pointer rounded-xl px-3 py-1.5 text-xs font-semibold transition-all ${
                  isActive
                    ? 'clay-pill-active'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </nav>
    </header>
  );
}
