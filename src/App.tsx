import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { ComingSoonToast } from './components/ComingSoonToast';
import { ConnectorOverlay } from './components/ConnectorOverlay';
import { ConverterGrid } from './components/ConverterGrid';
import { ConverterModal } from './components/ConverterModal';
import { FaqModal } from './components/FaqModal';
import { FileTypeSelector } from './components/FileTypeSelector';
import { Footer } from './components/Footer';
import { InstallAppModal } from './components/InstallAppModal';
import { LookMoreModal } from './components/LookMoreModal';
import { Navbar } from './components/Navbar';
import { PwaToast } from './components/PwaToast';
import { SearchBar } from './components/SearchBar';
import { SnowOverlay } from './components/SnowOverlay';
import { ToolPreviewModal } from './components/ToolPreviewModal';
import { UpdateModal } from './components/UpdateModal';
import {
  ALL_SOURCE_FILE_TYPES,
  CONVERTERS,
  MAX_VISIBLE_FILE_TYPES,
  SOURCE_FILE_TYPES,
  type ConverterItem,
} from './data/converters';
import type { FrequentShortcut } from './data/frequentShortcuts';
import { filterConverters } from './data/filterConverters';
import type { SourceCategory } from './i18n/types';
import { I18nProvider, useI18n } from './i18n/useI18n';
import { hasConverterModule } from './module/registry';
import type { ImageToPdfPreset } from './module/types';
import { usePwaStatus } from './pwa/usePwaStatus';
import { useChristmasThemeActive } from './theme/christmasTheme';
import merryHatAvif from './img/optimized/MerryHat.avif';
import merryHatImg from './img/optimized/MerryHat.webp';

export const VISIBLE_CATEGORIES_STORAGE_KEY = 'anyconvert.visibleCategories';

function isSupportedCategory(value: unknown): value is SourceCategory {
  return (
    typeof value === 'string' &&
    (ALL_SOURCE_FILE_TYPES as readonly string[]).includes(value)
  );
}

export function readStoredVisibleCategories(): SourceCategory[] {
  try {
    const raw = window.localStorage.getItem(VISIBLE_CATEGORIES_STORAGE_KEY);
    if (!raw) return [...SOURCE_FILE_TYPES];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...SOURCE_FILE_TYPES];
    const valid: SourceCategory[] = [];
    for (const item of parsed) {
      if (isSupportedCategory(item) && !valid.includes(item)) {
        valid.push(item);
        if (valid.length >= MAX_VISIBLE_FILE_TYPES) break;
      }
    }
    return valid.length > 0 ? valid : [...SOURCE_FILE_TYPES];
  } catch {
    return [...SOURCE_FILE_TYPES];
  }
}

function writeStoredVisibleCategories(categories: readonly SourceCategory[]): void {
  try {
    window.localStorage.setItem(
      VISIBLE_CATEGORIES_STORAGE_KEY,
      JSON.stringify(categories),
    );
  } catch {
    // Ignore storage access errors in restricted browsing contexts.
  }
}

function LandingWorkspace() {
  const { t } = useI18n();
  const [visibleCategories, setVisibleCategories] = useState<SourceCategory[]>(
    readStoredVisibleCategories,
  );
  const [selectedCategory, setSelectedCategory] = useState<SourceCategory | null>(
    null,
  );
  const [query, setQuery] = useState('');
  const [lookMoreState, setLookMoreState] = useState<{
    isOpen: boolean;
    triggerEl: HTMLElement | null;
  }>({ isOpen: false, triggerEl: null });
  const [installModalState, setInstallModalState] = useState<{
    isOpen: boolean;
    triggerEl: HTMLElement | null;
  }>({ isOpen: false, triggerEl: null });
  const [faqModalState, setFaqModalState] = useState<{
    isOpen: boolean;
    triggerEl: HTMLElement | null;
  }>({ isOpen: false, triggerEl: null });
  const [selectedTool, setSelectedTool] = useState<{
    item: ConverterItem;
    preset?: ImageToPdfPreset;
    triggerEl: HTMLElement | null;
  } | null>(null);
  const [toastState, setToastState] = useState<{
    item: ConverterItem;
    nonce: number;
  } | null>(null);
  const pwaStatus = usePwaStatus();

  const connectorAreaRef = useRef<HTMLDivElement>(null);

  const hasActiveSelection =
    selectedCategory !== null || query.trim().length > 0;

  const visibleConverters = useMemo(
    () =>
      filterConverters(CONVERTERS, {
        category: selectedCategory,
        query,
      }),
    [selectedCategory, query],
  );

  const selectedHasModule = useMemo(
    () => (selectedTool ? hasConverterModule(selectedTool.item.id) : false),
    [selectedTool],
  );

  useEffect(() => {
    if (!toastState) return;
    const timer = window.setTimeout(() => {
      setToastState(null);
    }, 2600);
    return () => window.clearTimeout(timer);
  }, [toastState]);

  const handleResetFilters = () => {
    setSelectedCategory(null);
    setQuery('');
  };

  const handleApplyCategories = (nextCategories: SourceCategory[]) => {
    setVisibleCategories(nextCategories);
    writeStoredVisibleCategories(nextCategories);
    if (selectedCategory && !nextCategories.includes(selectedCategory)) {
      setSelectedCategory(null);
    }
  };

  const handleSelectConverter = (
    item: ConverterItem,
    triggerEl: HTMLElement | null,
    preset?: ImageToPdfPreset,
  ) => {
    if (item.status === 'coming-soon') {
      setToastState((prev) => ({ item, nonce: (prev?.nonce ?? 0) + 1 }));
      return;
    }
    setToastState(null);
    setSelectedTool({ item, preset, triggerEl });
  };

  const handleSelectShortcut = (
    shortcut: FrequentShortcut,
    triggerEl: HTMLElement | null,
  ) => {
    const item = CONVERTERS.find((c) => c.id === shortcut.converterId);
    if (!item) return;

    const preset: ImageToPdfPreset | undefined = shortcut.preset
      ? {
          ...shortcut.preset,
          titleOverride: shortcut.isScanner
            ? t.frequentSearch.scannerModalTitle
            : undefined,
        }
      : undefined;

    handleSelectConverter(item, triggerEl, preset);
  };

  const isChristmasTheme = useChristmasThemeActive();
  const firstSpaceIdx = t.hero.tagline.indexOf(' ');
  const heroFirstWord =
    firstSpaceIdx === -1
      ? t.hero.tagline.slice(0, 1)
      : t.hero.tagline.slice(0, firstSpaceIdx);
  const heroRestTagline =
    firstSpaceIdx === -1
      ? t.hero.tagline.slice(1)
      : t.hero.tagline.slice(firstSpaceIdx);

  return (
    <div id="top" className="light-clay-backdrop relative flex min-h-screen supports-[height:100dvh]:min-h-dvh flex-col">
      {isChristmasTheme && (
        <SnowOverlay
          paused={Boolean(
            selectedTool ||
              lookMoreState.isOpen ||
              pwaStatus.isUpdateModalOpen ||
              installModalState.isOpen ||
              faqModalState.isOpen,
          )}
        />
      )}

      <Navbar
        canInstallApp={pwaStatus.canTriggerNativeInstall}
        isInstallingApp={pwaStatus.isInstalling}
        onInstallApp={() =>
          setInstallModalState({
            isOpen: true,
            triggerEl: document.activeElement as HTMLElement | null,
          })
        }
      />

      <main className="relative mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <section aria-label={t.brand.name} className="relative text-center">
          <h1 className="relative z-10 mx-auto max-w-3xl text-balance text-2xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            {isChristmasTheme ? (
              <>
                <span className="relative inline-block leading-none whitespace-nowrap">
                  <picture className="contents">
                    <source srcSet={merryHatAvif} type="image/avif" />
                    <img
                      src={merryHatImg}
                      alt=""
                      aria-hidden="true"
                      data-testid="hero-merry-hat"
                      decoding="async"
                      className="pointer-events-none absolute -top-[0.43em] -left-[0.48em] z-10 h-[1.12em] w-[1.12em] max-w-none -rotate-[37deg] select-none sm:drop-shadow-[0_2px_4px_rgba(15,23,42,0.16)]"
                    />
                  </picture>
                  {heroFirstWord}
                </span>
                {heroRestTagline}
              </>
            ) : (
              t.hero.tagline
            )}
          </h1>

          <div className="mt-7">
            <SearchBar
              query={query}
              onQueryChange={setQuery}
              onSelectShortcut={handleSelectShortcut}
            />
          </div>
        </section>

        <div ref={connectorAreaRef} className="relative z-10">
          <ConnectorOverlay
            containerRef={connectorAreaRef}
            selectedCategory={selectedCategory}
            visibleCategories={visibleCategories}
            items={visibleConverters}
          />

          <div className="relative z-10">
            <FileTypeSelector
              visibleCategories={visibleCategories}
              selectedCategory={selectedCategory}
              onSelectCategory={setSelectedCategory}
              onMoreClick={(triggerEl) =>
                setLookMoreState({ isOpen: true, triggerEl })
              }
            />
          </div>

          <section aria-label={t.controls.convertersRegionLabel}>
            <ConverterGrid
              items={visibleConverters}
              hasActiveSelection={hasActiveSelection}
              onSelectConverter={handleSelectConverter}
              onResetFilters={handleResetFilters}
            />
          </section>
        </div>
      </main>

      <Footer
        onOpenFaq={(triggerEl) =>
          setFaqModalState({ isOpen: true, triggerEl })
        }
      />

      <ComingSoonToast
        key={toastState?.nonce ?? 'idle'}
        item={toastState?.item ?? null}
        onDismiss={() => setToastState(null)}
      />

      <PwaToast
        showOfflineToast={pwaStatus.showOfflineToast}
        onDismissOffline={pwaStatus.dismissOffline}
        needRefresh={pwaStatus.needRefresh}
        isUpdating={pwaStatus.isUpdating}
        onUpdateNow={() => void pwaStatus.startUpdate()}
        onOpenUpdateModal={pwaStatus.openUpdateModal}
        isUpdateModalOpen={pwaStatus.isUpdateModalOpen}
        updateVersion={pwaStatus.releaseNotes?.version ?? null}
        onDismissUpdate={pwaStatus.dismissUpdate}
        hasBottomOffset={Boolean(toastState?.item)}
        showInstallPrompt={
          pwaStatus.showInstallPrompt && !installModalState.isOpen
        }
        isIosInstallHint={pwaStatus.isIosInstallHint}
        isInstalling={pwaStatus.isInstalling}
        isCachingOffline={pwaStatus.isCachingOffline}
        cachingProgress={pwaStatus.cachingProgress}
        offlineReady={pwaStatus.offlineReady}
        onInstallApp={() =>
          setInstallModalState({
            isOpen: true,
            triggerEl: document.activeElement as HTMLElement | null,
          })
        }
        onDismissInstall={pwaStatus.dismissInstall}
        showOfflineReadyToast={pwaStatus.showOfflineReadyToast}
        onDismissOfflineReady={pwaStatus.dismissOfflineReady}
      />

      <InstallAppModal
        isOpen={installModalState.isOpen}
        canTriggerNativeInstall={pwaStatus.canTriggerNativeInstall}
        isIosInstallHint={pwaStatus.isIosInstallHint}
        isInstalling={pwaStatus.isInstalling}
        triggerEl={installModalState.triggerEl}
        onInstallBrowser={() => {
          void pwaStatus.installApp().finally(() => {
            setInstallModalState((prev) => ({ ...prev, isOpen: false }));
          });
        }}
        onClose={() =>
          setInstallModalState((prev) => ({ ...prev, isOpen: false }))
        }
      />

      <FaqModal
        isOpen={faqModalState.isOpen}
        triggerEl={faqModalState.triggerEl}
        onClose={() => setFaqModalState((prev) => ({ ...prev, isOpen: false }))}
      />

      <UpdateModal
        isOpen={pwaStatus.isUpdateModalOpen}
        currentVersion={pwaStatus.currentVersion}
        releaseNotes={pwaStatus.releaseNotes}
        updateStage={pwaStatus.updateStage}
        updateProgress={pwaStatus.updateProgress}
        updateErrorKind={pwaStatus.updateErrorKind}
        onStartUpdate={() => void pwaStatus.startUpdate()}
        onClose={pwaStatus.closeUpdateModal}
      />

      <LookMoreModal
        isOpen={lookMoreState.isOpen}
        visibleCategories={visibleCategories}
        triggerEl={lookMoreState.triggerEl}
        onApplyCategories={handleApplyCategories}
        onClose={() =>
          setLookMoreState((prev) => ({ ...prev, isOpen: false }))
        }
      />

      <ConverterModal
        item={selectedHasModule ? (selectedTool?.item ?? null) : null}
        preset={selectedHasModule ? selectedTool?.preset : undefined}
        triggerEl={selectedHasModule ? (selectedTool?.triggerEl ?? null) : null}
        onClose={() => setSelectedTool(null)}
      />

      <ToolPreviewModal
        item={!selectedHasModule ? (selectedTool?.item ?? null) : null}
        triggerEl={!selectedHasModule ? (selectedTool?.triggerEl ?? null) : null}
        onClose={() => setSelectedTool(null)}
      />
    </div>
  );
}

export function App() {
  return (
    <I18nProvider syncUrl>
      <LandingWorkspace />
    </I18nProvider>
  );
}
