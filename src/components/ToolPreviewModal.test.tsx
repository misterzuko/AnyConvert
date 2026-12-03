import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/preact';
import { useState } from 'preact/hooks';
import { CONVERTERS, type ConverterItem } from '../data/converters';
import { I18nProvider } from '../i18n/useI18n';
import { ConverterCard } from './ConverterCard';
import { ToolPreviewModal } from './ToolPreviewModal';

const COMING_SOON_ITEM =
  CONVERTERS.find((item) => item.status === 'coming-soon') ?? CONVERTERS[0];

function ModalHarness() {
  const [selected, setSelected] = useState<{
    item: ConverterItem;
    trigger: HTMLButtonElement | null;
  } | null>(null);

  return (
    <div>
      <ConverterCard
        item={COMING_SOON_ITEM}
        onSelect={(item, trigger) => setSelected({ item, trigger })}
      />
      <ToolPreviewModal
        item={selected?.item ?? null}
        triggerEl={selected?.trigger ?? null}
        onClose={() => setSelected(null)}
      />
    </div>
  );
}

describe('ToolPreviewModal', () => {
  it('opens with accessible dialog semantics and closes via Escape restoring focus', () => {
    render(
      <I18nProvider initialLocale="en">
        <ModalHarness />
      </I18nProvider>,
    );

    const cardButton = screen.getByRole('button', {
      name: new RegExp(COMING_SOON_ITEM.label, 'i'),
    });
    cardButton.focus();
    fireEvent.click(cardButton);

    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(within(dialog).getByText(COMING_SOON_ITEM.label)).toBeTruthy();
    expect(within(dialog).getByText('Coming Soon')).toBeTruthy();
    expect(within(dialog).getAllByRole('img')).toHaveLength(2);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(cardButton);
  });

  it('closes when clicking the close button or backdrop', () => {
    render(
      <I18nProvider initialLocale="en">
        <ModalHarness />
      </I18nProvider>,
    );

    const cardButton = screen.getByRole('button', {
      name: new RegExp(COMING_SOON_ITEM.label, 'i'),
    });

    fireEvent.click(cardButton);
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Close dialog'));
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(cardButton);
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.click(screen.getByTestId('tool-modal-backdrop'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
