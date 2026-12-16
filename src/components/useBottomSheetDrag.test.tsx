import { fireEvent, render, screen } from '@testing-library/preact';
import { useState } from 'preact/hooks';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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

function mockMobileViewport(isMobile: boolean) {
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    writable: true,
    value: isMobile ? 390 : 1024,
  });
  Object.defineProperty(window, 'innerHeight', {
    configurable: true,
    writable: true,
    value: isMobile ? 844 : 900,
  });
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: isMobile && query.includes('639px'),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

class MockPointerEvent extends MouseEvent {
  pointerId: number;
  pointerType: string;

  constructor(type: string, params: PointerEventInit = {}) {
    super(type, { bubbles: true, cancelable: true, ...params });
    this.pointerId = params.pointerId ?? 0;
    this.pointerType = params.pointerType ?? 'touch';
  }
}

function sendPointer(
  target: Window | Document | Node | Element,
  type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel',
  init: PointerEventInit,
) {
  fireEvent(target, new MockPointerEvent(type, init));
}

describe('Interactive bottom sheet drag gestures', () => {
  const originalInnerWidth = window.innerWidth;
  const originalInnerHeight = window.innerHeight;
  const originalMatchMedia = window.matchMedia;

  beforeEach(() => {
    mockMobileViewport(true);
  });

  afterEach(() => {
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: originalInnerWidth,
    });
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      writable: true,
      value: originalInnerHeight,
    });
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: originalMatchMedia,
    });
    vi.restoreAllMocks();
  });

  it('starts in non-fullscreen default snap, drags up to fullscreen, drags down back to default, and snaps back on short drag', () => {
    function Harness() {
      const [open, setOpen] = useState(true);
      return (
        <I18nProvider initialLocale="en">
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

    const dialog = screen.getByTestId('converter-modal');
    const handle = screen.getByTestId('sheet-drag-handle');

    // Default snap is NOT full screen (auto height up to 100dvh so uploaded files + options fit without premature scrollbars)
    expect(dialog.getAttribute('data-sheet-snap')).toBe('default');
    expect(dialog.className.split(' ')).toContain('max-h-[100dvh]');
    expect(dialog.className.split(' ')).not.toContain('h-[100dvh]');

    // Swipe up past threshold -> immediately snaps to full screen without per-frame height mutation
    sendPointer(handle, 'pointerdown', { pointerId: 1, clientY: 300 });
    sendPointer(window, 'pointermove', { pointerId: 1, clientY: 220 });
    expect(dialog.style.height).toBe('');
    expect(dialog.getAttribute('data-sheet-snap')).toBe('expanded');
    sendPointer(window, 'pointerup', { pointerId: 1, clientY: 210 });

    expect(dialog.getAttribute('data-sheet-snap')).toBe('expanded');
    expect(dialog.className).toContain('h-[100dvh]');
    expect(dialog.className).toContain('rounded-none');

    const modalBody = screen.getByTestId('converter-modal-body');
    expect(modalBody.className).toContain('flex-col');
    expect(modalBody.firstElementChild?.className).toContain('my-auto');

    // Swipe down from full screen -> collapses back to default without layout-thrashing inline styles
    const nowSpy = vi.spyOn(Date, 'now');
    nowSpy.mockReturnValue(1000);
    sendPointer(handle, 'pointerdown', { pointerId: 2, clientY: 40 });
    sendPointer(window, 'pointermove', { pointerId: 2, clientY: 120 });
    expect(dialog.style.height).toBe('');
    expect(dialog.style.borderTopLeftRadius).toBe('');
    nowSpy.mockReturnValue(1500);
    sendPointer(window, 'pointerup', { pointerId: 2, clientY: 120 });

    expect(dialog.getAttribute('data-sheet-snap')).toBe('default');
    expect(dialog.className).toContain('max-h-[100dvh]');
    expect(dialog.style.transform).toBe('');

    // Short slow movement down from default (< 44px) -> zero DOM mutation and does not close
    nowSpy.mockReturnValue(2000);
    sendPointer(handle, 'pointerdown', { pointerId: 3, clientY: 300 });
    sendPointer(window, 'pointermove', { pointerId: 3, clientY: 320 });
    expect(dialog.style.transform).toBe('');
    expect(dialog.style.height).toBe('');
    nowSpy.mockReturnValue(2500);
    sendPointer(window, 'pointerup', { pointerId: 3, clientY: 320 });

    expect(screen.getByTestId('converter-modal')).toBeTruthy();
    expect(dialog.style.transform).toBe('');
  });

  it('dismisses LookMoreModal (default max-h-[78dvh]) when dragged down past dismiss threshold on mobile', () => {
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

    const dialog = screen.getByTestId('look-more-modal');
    expect(dialog.className).toContain('max-h-[78dvh]');
    const handle = screen.getByTestId('sheet-drag-handle');
    expect(dialog.getAttribute('data-sheet-snap')).toBe('default');

    sendPointer(handle, 'pointerdown', { pointerId: 4, clientY: 200 });
    sendPointer(window, 'pointermove', { pointerId: 4, clientY: 320 });
    sendPointer(window, 'pointerup', { pointerId: 4, clientY: 320 });

    expect(screen.queryByTestId('look-more-modal')).toBeNull();
  });

  it('keeps SelectedFilesPanel uncapped on mobile so ConverterModal expands to inner content before scrolling', async () => {
    const { jpgToPdfModule } = await import('../module/image');
    const JpgToPdfView = jpgToPdfModule.View;

    render(
      <I18nProvider initialLocale="en">
        <ConverterModal
          item={SAMPLE_ITEM}
          module={{
            ...FAKE_MODULE,
            View: JpgToPdfView,
          }}
          triggerEl={null}
          onClose={vi.fn()}
        />
      </I18nProvider>,
    );

    const fileInput = screen.getByTestId('converter-file-input') as HTMLInputElement;
    fireEvent.change(fileInput, {
      target: {
        files: [
          new File(['a'], '1.jpg', { type: 'image/jpeg' }),
          new File(['b'], '2.jpg', { type: 'image/jpeg' }),
          new File(['c'], '3.jpg', { type: 'image/jpeg' }),
        ],
      },
    });

    const dialog = screen.getByTestId('converter-modal');
    const ul = screen.getByTestId('selected-files-ul');
    expect(dialog.className).toContain('max-h-[100dvh]');
    expect(ul.className).not.toContain('max-h-56');
    expect(ul.className.split(' ')).not.toContain('overflow-y-auto');
  });
});
