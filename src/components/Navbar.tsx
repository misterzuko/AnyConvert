import { Download, Languages } from 'lucide-preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import deFlag from '../img/flags/de.svg';
import enFlag from '../img/flags/en.svg';
import filFlag from '../img/flags/fil.svg';
import hiFlag from '../img/flags/hi.svg';
import idFlag from '../img/flags/id.svg';
import jaFlag from '../img/flags/ja.svg';
import ruFlag from '../img/flags/ru.svg';
import zhFlag from '../img/flags/zh.svg';
import anyConvertLogoAvif from '../img/optimized/AnyConvert-Clay-crop.avif';
import anyConvertLogo from '../img/optimized/AnyConvert-Clay-crop.webp';
import type { Locale } from '../i18n/types';
import { useI18n } from '../i18n/useI18n';

export interface NavbarProps {
  canInstallApp?: boolean;
  isInstallingApp?: boolean;
  onInstallApp?: () => void;
}

const LOCALES: readonly {
  code: Locale;
  shortLabel: string;
  nativeName: string;
  flagSrc: string;
}[] = [
  { code: 'id', shortLabel: 'ID', nativeName: 'Bahasa Indonesia', flagSrc: idFlag },
  { code: 'en', shortLabel: 'EN', nativeName: 'English', flagSrc: enFlag },
  { code: 'ru', shortLabel: 'RU', nativeName: 'Русский', flagSrc: ruFlag },
  { code: 'hi', shortLabel: 'HI', nativeName: 'हिन्दी', flagSrc: hiFlag },
  { code: 'fil', shortLabel: 'FIL', nativeName: 'Filipino', flagSrc: filFlag },
  { code: 'zh', shortLabel: 'ZH', nativeName: '简体中文', flagSrc: zhFlag },
  { code: 'ja', shortLabel: 'JA', nativeName: '日本語', flagSrc: jaFlag },
  { code: 'de', shortLabel: 'DE', nativeName: 'Deutsch', flagSrc: deFlag },
];

export function Navbar({
  canInstallApp = false,
  isInstallingApp = false,
  onInstallApp,
}: NavbarProps = {}) {
  const { locale, setLocale, t } = useI18n();
  const [isOpen, setIsOpen] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setIsOpen(false);
        triggerRef.current?.focus();
        return;
      }

      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const items = itemRefs.current.filter(Boolean) as HTMLButtonElement[];
        if (items.length === 0) return;
        const currentIndex = items.indexOf(
          document.activeElement as HTMLButtonElement,
        );
        const delta = event.key === 'ArrowDown' ? 1 : -1;
        const nextIndex =
          currentIndex === -1
            ? 0
            : (currentIndex + delta + items.length) % items.length;
        items[nextIndex]?.focus();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleSelectLocale = (nextLocale: Locale) => {
    setLocale(nextLocale);
    setIsOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <header className="relative z-20 w-full pt-5 pb-3">
      <nav
        aria-label={t.brand.name}
        className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8"
      >
        <a
          href="#top"
          className="clay-focus inline-flex h-12 items-center rounded-2xl py-1 pr-2 transition-opacity hover:opacity-90 sm:h-14"
        >
          <picture className="contents">
            <source srcSet={anyConvertLogoAvif} type="image/avif" />
            <img
              src={anyConvertLogo}
              alt={t.brand.logoAlt}
              decoding="async"
              className="h-10 w-auto sm:h-12 sm:drop-shadow-[0_2px_6px_rgba(15,23,42,0.16)]"
            />
          </picture>
        </a>

        <div className="flex shrink-0 items-center gap-2">
          {canInstallApp && onInstallApp && (
            <button
              type="button"
              data-testid="navbar-install-button"
              onClick={onInstallApp}
              disabled={isInstallingApp}
              aria-label={t.pwa.installTitle}
              className="clay-focus inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-2xl border border-white/75 bg-white/85 px-3 text-xs font-medium text-slate-600 transition-all duration-150 hover:border-white/90 hover:bg-white hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-60 sm:h-11 sm:border-white/60 sm:bg-white/40 sm:px-3.5 sm:text-sm sm:backdrop-blur-sm sm:hover:bg-white/65"
            >
              <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                {isInstallingApp
                  ? t.pwa.installingButton
                  : t.pwa.installNavbarLabel}
              </span>
            </button>
          )}

          <div ref={menuContainerRef} className="relative flex shrink-0 items-center">
            <button
              ref={triggerRef}
              type="button"
              data-testid="language-menu-button"
              aria-label={t.controls.languageSwitcherLabel}
              aria-haspopup="menu"
              aria-expanded={isOpen}
              onClick={() => setIsOpen((prev) => !prev)}
              className={`clay-focus inline-flex h-12 w-12 cursor-pointer items-center justify-center rounded-2xl bg-transparent transition-all duration-150 sm:h-14 sm:w-14 ${
                isOpen
                  ? 'text-blue-600'
                  : 'text-slate-700 hover:scale-105 hover:text-slate-900'
              }`}
            >
              <Languages
                className="h-6 w-6 sm:h-7 sm:w-7 sm:drop-shadow-[0_2px_5px_rgba(15,23,42,0.12)]"
                strokeWidth={1.9}
                aria-hidden="true"
              />
            </button>

            {isOpen && (
              <div
                role="menu"
                data-testid="language-menu-list"
                aria-label={t.controls.languageSwitcherLabel}
                className="clay-modal-enter absolute top-full right-0 z-40 mt-1.5 grid w-max origin-top-right grid-cols-2 gap-1.5 rounded-3xl border border-white/85 bg-[#f8fbff]/95 p-1.5 shadow-[0_6px_18px_rgba(139,161,189,0.24)] sm:border-white/75 sm:bg-[#f8fbff]/60 sm:shadow-[0_10px_28px_rgba(139,161,189,0.22),inset_0_2px_4px_rgba(255,255,255,0.75)] sm:backdrop-blur-md"
              >
                {LOCALES.map(({ code, shortLabel, nativeName, flagSrc }, index) => {
                  const isActive = locale === code;
                  return (
                    <button
                      key={code}
                      ref={(el) => {
                        itemRefs.current[index] = el;
                      }}
                      type="button"
                      role="menuitemradio"
                      aria-checked={isActive}
                      aria-label={`${shortLabel} — ${nativeName}`}
                      title={nativeName}
                      data-locale={code}
                      onClick={() => handleSelectLocale(code)}
                      className={`clay-focus flex h-10 w-10 cursor-pointer items-center justify-center rounded-full transition-all ${
                        isActive
                          ? 'bg-white/85 ring-2 ring-blue-500/50 shadow-xs'
                          : 'bg-transparent opacity-75 hover:scale-105 hover:bg-white/50 hover:opacity-100'
                      }`}
                    >
                      <img
                        src={flagSrc}
                        alt=""
                        aria-hidden="true"
                        decoding="async"
                        className="h-6 w-6 rounded-full object-cover ring-1 ring-slate-900/10"
                      />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </nav>
    </header>
  );
}
