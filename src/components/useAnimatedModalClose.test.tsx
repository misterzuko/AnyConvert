import { fireEvent, render, screen } from '@testing-library/preact';
import { useState } from 'preact/hooks';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONVERTERS } from '../data/converters';
import { I18nProvider } from '../i18n/useI18n';
import type { ConverterModule } from '../module/types';
import { ConverterModal } from './ConverterModal';
import { LookMoreModal } from './LookMoreModal';

const SAMPLE_ITEM = CONVERTERS[0];
const FAKE_MODULE: ConverterModule = {
  id: SAMPLE_ITEM.id,
  modulePath: 'test',
  sourceFormat: SAMPLE_ITEM.sourceFormat,
  targetFormat: SAMPLE_ITEM.targetFormat,
  accept: '.pdf',
  convert: vi.fn(),
  View: () => <div>Body</div>,
};

function mockActiveCssAnimation(duration = '200ms') {
  const originalGetComputedStyle = window.getComputedStyle.bind(window);
  return vi.spyOn(window, 'getComputedStyle').mockImplementation((el) => {
    const style = originalGetComputedStyle(el);
    return new Proxy(style, {
      get(target, prop) {
        if (prop === 'animationName') return 'clay-sheet-in';
        if (prop === 'animationDuration') return duration;
        const val = Reflect.get(target, prop, target);
        return typeof val === 'function' ? val.bind(target) : val;
      },
    });
  });
}

describe('Bottom sheet enter & exit animations', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('plays slide-up on open and slide-down exit animation before unmounting ConverterModal', () => {
    mockActiveCssAnimation('200ms');

    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <I18nProvider initialLocale="en">
          <button type="button" onClick={() => setOpen(true)}>
            Open
          </button>
          <ConverterModal
            item={open ? SAMPLE_ITEM : null}
            module={FAKE_MODULE}
            triggerEl={null}
            onClose={() => setOpen(false)}
          />
        </I18nProvider>
      );
    }

    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));

    const backdrop = screen.getByTestId('converter-modal-backdrop');
    const dialog = screen.getByTestId('converter-modal');
    expect(backdrop.className).toContain('clay-backdrop-enter');
    expect(dialog.className).toContain('clay-sheet-enter');
    expect(dialog.className).toContain('clay-modal-enter');

    // Trigger close -> stays mounted with exit classes until animationEnd
    fireEvent.click(screen.getByLabelText('Close dialog'));
    expect(screen.getByTestId('converter-modal')).toBeTruthy();
    expect(backdrop.className).toContain('clay-backdrop-exit');
    expect(dialog.className).toContain('clay-sheet-exit');
    expect(dialog.className).toContain('clay-modal-exit');

    fireEvent.animationEnd(dialog);
    expect(screen.queryByTestId('converter-modal')).toBeNull();
  });

  it('plays slide-down exit animation on LookMoreModal and closes via fallback timer if animationEnd does not fire', async () => {
    vi.useFakeTimers();
    mockActiveCssAnimation('200ms');

    function Harness() {
      const [open, setOpen] = useState(true);
      return (
        <I18nProvider initialLocale="en">
          <LookMoreModal
            isOpen={open}
            visibleCategories={['pdf', 'docx', 'jpg', 'png']}
            triggerEl={null}
            onApplyCategories={vi.fn()}
            onClose={() => setOpen(false)}
          />
        </I18nProvider>
      );
    }

    render(<Harness />);

    const backdrop = screen.getByTestId('look-more-modal-backdrop');
    const dialog = screen.getByTestId('look-more-modal');
    expect(dialog.className).toContain('clay-sheet-enter');

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(backdrop.className).toContain('clay-backdrop-exit');
    expect(dialog.className).toContain('clay-sheet-exit');
    expect(screen.getByTestId('look-more-modal')).toBeTruthy();

    await vi.advanceTimersByTimeAsync(260);
    expect(screen.queryByTestId('look-more-modal')).toBeNull();
  });
});
