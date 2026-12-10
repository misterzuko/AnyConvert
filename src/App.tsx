import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { ComingSoonToast } from './components/ComingSoonToast';
import { ConnectorOverlay } from './components/ConnectorOverlay';
import { ConverterGrid } from './components/ConverterGrid';
import { ConverterModal } from './components/ConverterModal';
import { FileTypeSelector } from './components/FileTypeSelector';
import { Footer } from './components/Footer';
import { LookMoreModal } from './components/LookMoreModal';
import { Navbar } from './components/Navbar';
import { PwaToast } from './components/PwaToast';
import { SearchBar } from './components/SearchBar';
import { ToolPreviewModal } from './components/ToolPreviewModal';
import {
  ALL_SOURCE_FILE_TYPES,
  CONVERTERS,
  MAX_VISIBLE_FILE_TYPES,
  SOURCE_FILE_TYPES,
  type ConverterItem,
} from './data/converters';
import { filterConverters } from './data/filterConverters';
import type { SourceCategory } from './i18n/types';
import { I18nProvider, useI18n } from './i18n/useI18n';
import { getConverterModule } from './module/registry';
import { usePwaStatus } from './pwa/usePwaStatus';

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
  const [selectedTool, setSelectedTool] = useState<{
    item: ConverterItem;
    triggerEl: HTMLButtonElement | null;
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

  const activeModule = useMemo(
    () => (selectedTool ? getConverterModule(selectedTool.item.id) : null),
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
    triggerEl: HTMLButtonElement | null,
  ) => {
    if (item.status === 'coming-soon') {
      setToastState((prev) => ({ item, nonce: (prev?.nonce ?? 0) + 1 }));
      return;
    }
    setToastState(null);
    setSelectedTool({ item, triggerEl });
  };

  return (
    <div id="top" className="light-clay-backdrop flex min-h-screen flex-col">
      <Navbar
        canInstallApp={pwaStatus.canTriggerNativeInstall}
        isInstallingApp={pwaStatus.isInstalling}
        onInstallApp={() => void pwaStatus.installApp()}
      />

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center px-4 pt-10 pb-[calc(7.5rem+env(safe-area-inset-bottom,0px))] sm:px-6 sm:py-14 lg:px-8">
        <section aria-label={t.brand.name} className="text-center">
          <h1 className="mx-auto max-w-3xl text-balance text-2xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            {t.hero.tagline}
          </h1>

          <div className="mt-7">
            <SearchBar query={query} onQueryChange={setQuery} />
          </div>
        </section>

        <div ref={connectorAreaRef} className="relative">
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

      <Footer />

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
        onUpdateNow={() => void pwaStatus.updateNow()}
        onDismissUpdate={pwaStatus.dismissUpdate}
        hasBottomOffset={Boolean(toastState?.item)}
        showInstallPrompt={pwaStatus.showInstallPrompt}
        isIosInstallHint={pwaStatus.isIosInstallHint}
        isInstalling={pwaStatus.isInstalling}
        isCachingOffline={pwaStatus.isCachingOffline}
        offlineReady={pwaStatus.offlineReady}
        onInstallApp={() => void pwaStatus.installApp()}
        onDismissInstall={pwaStatus.dismissInstall}
        showOfflineReadyToast={pwaStatus.showOfflineReadyToast}
        onDismissOfflineReady={pwaStatus.dismissOfflineReady}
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

      {activeModule ? (
        <ConverterModal
          item={selectedTool?.item ?? null}
          module={activeModule}
          triggerEl={selectedTool?.triggerEl ?? null}
          onClose={() => setSelectedTool(null)}
        />
      ) : (
        <ToolPreviewModal
          item={selectedTool?.item ?? null}
          triggerEl={selectedTool?.triggerEl ?? null}
          onClose={() => setSelectedTool(null)}
        />
      )}
    </div>
  );
}

export function App() {
  return (
    <I18nProvider>
      <LandingWorkspace />
    </I18nProvider>
  );
}
