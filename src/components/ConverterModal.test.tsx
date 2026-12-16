import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/preact';
import { useState } from 'preact/hooks';
import { CONVERTERS, type ConverterItem } from '../data/converters';
import { I18nProvider } from '../i18n/useI18n';
import {
  clearConverterModuleCache,
  loadConverterModule,
  type AnyConverterModule,
} from '../module/registry';
import { ConverterCard } from './ConverterCard';
import { ConverterModal } from './ConverterModal';

const PDF_TO_JPG_ITEM =
  CONVERTERS.find((item) => item.id === 'pdf-to-jpg') ?? CONVERTERS[0];

function ConverterModalHarness({
  customLoadModule,
}: {
  customLoadModule?: (
    id: ConverterItem['id'],
  ) => Promise<AnyConverterModule | null>;
} = {}) {
  const [selected, setSelected] = useState<{
    item: ConverterItem;
    trigger: HTMLButtonElement | null;
  } | null>(null);

  return (
    <div>
      <ConverterCard
        item={PDF_TO_JPG_ITEM}
        onSelect={(item, trigger) => setSelected({ item, trigger })}
      />
      <ConverterModal
        item={selected?.item ?? null}
        loadModule={customLoadModule}
        triggerEl={selected?.trigger ?? null}
        onClose={() => setSelected(null)}
      />
    </div>
  );
}

describe('ConverterModal', () => {
  beforeEach(() => {
    clearConverterModuleCache();
  });

  it('opens with accessible dialog semantics, lazy-loads module, traps focus, and closes via Escape restoring trigger focus', async () => {
    render(
      <I18nProvider initialLocale="en">
        <ConverterModalHarness />
      </I18nProvider>,
    );

    const cardButton = screen.getByRole('button', { name: /PDF to JPG/i });
    cardButton.focus();
    fireEvent.click(cardButton);

    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-labelledby')).toBe('converter-modal-title');
    expect(within(dialog).getByText('PDF to JPG')).toBeTruthy();

    const closeBtn = within(dialog).getByLabelText('Close dialog');
    const uploadBtn = await within(dialog).findByTestId(
      'upload-file-button',
      {},
      { timeout: 5000 },
    );
    expect(document.activeElement).toBe(closeBtn);

    // Shift+Tab from first focusable wraps to last focusable
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(uploadBtn);

    // Tab from last focusable wraps back to first focusable
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(document.activeElement).toBe(closeBtn);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(cardButton);

    // Reopening uses cached module immediately without loading spinner
    fireEvent.click(cardButton);
    const reopenedDialog = screen.getByRole('dialog');
    expect(within(reopenedDialog).queryByTestId('converter-loading')).toBeNull();
    expect(within(reopenedDialog).getByTestId('upload-file-button')).toBeTruthy();
  });

  it('closes on backdrop click and updates resolution preset aria-pressed state', async () => {
    render(
      <I18nProvider initialLocale="en">
        <ConverterModalHarness />
      </I18nProvider>,
    );

    const cardButton = screen.getByRole('button', { name: /PDF to JPG/i });
    fireEvent.click(cardButton);

    const fileInput = (await screen.findByTestId(
      'converter-file-input',
      {},
      { timeout: 5000 },
    )) as HTMLInputElement;
    const pdfFile = new File(['%PDF-1.4\n'], 'sample.pdf', {
      type: 'application/pdf',
    });
    fireEvent.change(fileInput, { target: { files: [pdfFile] } });

    const btn2x = screen.getByRole('button', { name: '2x' });
    const btn3x = screen.getByRole('button', { name: '3x' });
    expect(btn2x.getAttribute('aria-pressed')).toBe('true');
    expect(btn3x.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(btn3x);
    expect(btn3x.getAttribute('aria-pressed')).toBe('true');
    expect(btn2x.getAttribute('aria-pressed')).toBe('false');

    // Click backdrop
    const backdrop = screen.getByTestId('converter-modal-backdrop');
    vi.spyOn(backdrop, 'click');
    fireEvent.click(backdrop);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows recoverable offline/network error state and retries loading when Retry is clicked', async () => {
    let attempts = 0;
    const flakyLoader = vi.fn(async (id: ConverterItem['id']) => {
      attempts += 1;
      if (attempts === 1) {
        throw new Error('Failed to fetch dynamically imported module');
      }
      return loadConverterModule(id);
    });

    render(
      <I18nProvider initialLocale="en">
        <ConverterModalHarness customLoadModule={flakyLoader} />
      </I18nProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: /PDF to JPG/i }));

    const errorBox = await screen.findByTestId('converter-load-error');
    expect(errorBox.getAttribute('role')).toBe('alert');
    expect(within(errorBox).getByText('Unable to load converter')).toBeTruthy();

    fireEvent.click(screen.getByTestId('converter-retry-button'));
    expect(
      await screen.findByTestId('upload-file-button', {}, { timeout: 5000 }),
    ).toBeTruthy();
    expect(flakyLoader).toHaveBeenCalledTimes(2);
  });
});
