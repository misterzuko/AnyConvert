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

  it('plays clay-sheet-exit slide-down animation when swiping down to dismiss after enter completes', () => {
    const onClose = vi.fn();
    const originalGetComputedStyle = window.getComputedStyle;
    vi.spyOn(window, 'getComputedStyle').mockImplementation((el: Element) => {
      const base = originalGetComputedStyle(el);
      if (el instanceof HTMLElement && el.classList.contains('clay-sheet-exit')) {
        return {
          ...base,
          animationName: 'clay-sheet-out',
          animationDuration: '220ms',
          transitionDuration: '220ms',
        } as CSSStyleDeclaration;
      }
      return {
        ...base,
        animationName: 'none',
        animationDuration: '0s',
        transitionDuration: '220ms',
      } as CSSStyleDeclaration;
    });

    render(
      <I18nProvider initialLocale="en">
        <ConverterModal
          item={SAMPLE_ITEM}
          module={FAKE_MODULE}
          triggerEl={null}
          onClose={onClose}
        />
      </I18nProvider>,
    );

    const dialog = screen.getByTestId('converter-modal');
    const handle = screen.getByTestId('sheet-drag-handle');

    // Swipe down past dismiss threshold from default snap
    sendPointer(handle, 'pointerdown', { pointerId: 10, clientY: 300 });
    sendPointer(window, 'pointermove', { pointerId: 10, clientY: 360 });

    // Must apply exit animation class and wait for animationend instead of disappearing instantly
    expect(dialog.className).toContain('clay-sheet-exit');
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.animationEnd(dialog);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('counter-translates centered inner content during GPU collapse from fullscreen and swaps cleanly on transitionend', () => {
    const originalGetComputedStyle = window.getComputedStyle;
    vi.spyOn(window, 'getComputedStyle').mockImplementation((el: Element) => {
      const base = originalGetComputedStyle(el);
      return {
        ...base,
        paddingTop: '8px',
        paddingBottom: '20px',
        getPropertyValue: (prop: string) =>
          prop === '--sheet-snap-duration' ? '220ms' : '',
      } as CSSStyleDeclaration;
    });

    render(
      <I18nProvider initialLocale="en">
        <ConverterModal
          item={SAMPLE_ITEM}
          module={FAKE_MODULE}
          triggerEl={null}
          onClose={vi.fn()}
        />
      </I18nProvider>,
    );

    const dialog = screen.getByTestId('converter-modal');
    const handle = screen.getByTestId('sheet-drag-handle');
    const dragZone = handle.parentElement as HTMLElement;
    const bodyEl = screen.getByTestId('converter-modal-body');
    const innerEl = bodyEl.firstElementChild as HTMLElement;

    // Mock realistic mobile dimensions (default: 420px at y=424, expanded: 844px at y=0)
    vi.spyOn(dialog, 'getBoundingClientRect').mockImplementation(() => {
      const isExpanded = dialog.getAttribute('data-sheet-snap') === 'expanded';
      return {
        top: isExpanded ? 0 : 424,
        height: isExpanded ? 844 : 420,
        left: 0,
        right: 390,
        bottom: 844,
        width: 390,
        x: 0,
        y: isExpanded ? 0 : 424,
        toJSON: () => ({}),
      };
    });
    vi.spyOn(dragZone, 'getBoundingClientRect').mockReturnValue({
      top: 0,
      height: 76,
      left: 0,
      right: 390,
      bottom: 76,
      width: 390,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    vi.spyOn(innerEl, 'getBoundingClientRect').mockReturnValue({
      top: 300,
      height: 316,
      left: 0,
      right: 390,
      bottom: 616,
      width: 390,
      x: 0,
      y: 300,
      toJSON: () => ({}),
    });
    Object.defineProperty(bodyEl, 'clientHeight', { configurable: true, value: 768 });
    Object.defineProperty(bodyEl, 'scrollHeight', { configurable: true, value: 768 });

    // Expand to full screen first
    sendPointer(handle, 'pointerdown', { pointerId: 11, clientY: 500 });
    sendPointer(window, 'pointermove', { pointerId: 11, clientY: 440 });
    expect(dialog.getAttribute('data-sheet-snap')).toBe('expanded');

    // Swipe down from full screen -> animates dialog down by +424px and inner content up by -212px
    sendPointer(handle, 'pointerdown', { pointerId: 12, clientY: 40 });
    sendPointer(window, 'pointermove', { pointerId: 12, clientY: 100 });

    expect(dialog.getAttribute('data-sheet-snap')).toBe('expanded');
    expect(dialog.style.transition).toContain('transform 220ms');
    expect(dialog.style.transform).toBe('translate3d(0, 424px, 0)');
    expect(innerEl.style.transform).toBe('translate3d(0, -212px, 0)');

    // Complete GPU transition -> atomically switches to default and clears transition + transforms immediately
    const transitionEnd = new Event('transitionend', { bubbles: true });
    Object.defineProperty(transitionEnd, 'propertyName', { value: 'transform' });
    fireEvent(dialog, transitionEnd);

    expect(dialog.getAttribute('data-sheet-snap')).toBe('default');
    expect(dialog.style.transition).toBe('');
    expect(dialog.style.transform).toBe('');
    expect(innerEl.style.transition).toBe('');
    expect(innerEl.style.transform).toBe('');
  });
});
