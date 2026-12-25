import { ShieldCheck } from 'lucide-preact';
import { useState } from 'preact/hooks';
import { useI18n } from '../i18n/useI18n';
import { getCurrentAppVersion } from '../pwa/releaseNotes';
import { LOCALE_SEO_META } from '../seo/metadata';
import { FaqModal } from './FaqModal';

export interface FooterProps {
  onOpenFaq?: (triggerEl: HTMLElement | null) => void;
}

export function Footer({ onOpenFaq }: FooterProps = {}) {
  const { locale, t } = useI18n();
  const appVersion = `V ${getCurrentAppVersion()}`;
  const seoMeta = LOCALE_SEO_META[locale];
  const [localFaqState, setLocalFaqState] = useState<{
    isOpen: boolean;
    triggerEl: HTMLElement | null;
  }>({ isOpen: false, triggerEl: null });

  const handleFaqClick = (event: MouseEvent) => {
    const triggerEl = event.currentTarget as HTMLElement | null;
    if (onOpenFaq) {
      onOpenFaq(triggerEl);
      return;
    }
    setLocalFaqState({ isOpen: true, triggerEl });
  };

  return (
    <>
      <footer
        data-testid="app-footer"
        className="relative z-10 mt-auto border-t border-slate-300/60 bg-transparent pt-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] sm:py-6"
      >
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-2 px-4 text-xs text-slate-500 sm:flex-row sm:px-6 lg:px-8">
          <div className="inline-flex items-center gap-2 text-slate-600">
            <ShieldCheck
              className="h-4 w-4 shrink-0 text-emerald-600"
              aria-hidden="true"
            />
            <span>{t.footer.privacyNote}</span>
          </div>
          <div className="inline-flex flex-wrap items-center justify-center gap-3 text-slate-600">
            <button
              type="button"
              data-testid="footer-faq-button"
              aria-haspopup="dialog"
              onClick={handleFaqClick}
              className="clay-focus cursor-pointer rounded-lg font-medium text-slate-600 transition-colors hover:text-slate-900"
            >
              {seoMeta.faqHeading}
            </button>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <a
              href="/privacy-policy.html"
              data-testid="footer-privacy-policy-link"
              className="clay-focus rounded-lg font-medium text-slate-600 transition-colors hover:text-slate-900"
            >
              {t.footer.privacyPolicy}
            </a>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span className="font-medium" data-testid="footer-app-version">
              {appVersion}
            </span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>

            <a
              href=""
              target="_blank"
              rel="noopener noreferrer"
              aria-label="GitHub misterzuko"
              className="clay-focus inline-flex items-center gap-1.5 rounded-lg font-medium text-slate-600 transition-colors hover:text-slate-900"
            >
              <svg
                viewBox="0 0 24 24"
                fill="currentColor"
                className="h-4 w-4 shrink-0"
                aria-hidden="true"
              >
                <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0 0 24 12c0-6.63-5.37-12-12-12Z" />
              </svg>
              <span>GitHub</span>
            </a>
          </div>
        </div>
      </footer>

      {!onOpenFaq && (
        <FaqModal
          isOpen={localFaqState.isOpen}
          triggerEl={localFaqState.triggerEl}
          onClose={() =>
            setLocalFaqState((prev) => ({ ...prev, isOpen: false }))
          }
        />
      )}
    </>
  );
}
