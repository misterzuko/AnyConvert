import { fireEvent, render, screen } from '@testing-library/preact';
import { useRef } from 'preact/hooks';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONVERTERS } from '../data/converters';
import { ConnectorOverlay } from './ConnectorOverlay';

const PDF_ITEMS = CONVERTERS.filter((c) => c.category === 'pdf').slice(0, 2);

function mockMatchMedia(matches: boolean) {
  const mql = {
    matches,
    media: '(min-width: 768px)',
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  };
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: vi.fn().mockReturnValue(mql),
  });
  return mql;
}

function OverlayHarness() {
  const containerRef = useRef<HTMLDivElement>(null);
  return (
    <div ref={containerRef} data-testid="overlay-root">
      <ConnectorOverlay
        containerRef={containerRef}
        selectedCategory="pdf"
        visibleCategories={['pdf', 'docx', 'jpg', 'png']}
        items={PDF_ITEMS}
      />
      <button type="button" data-file-type="pdf">
        PDF
      </button>
      {PDF_ITEMS.map((item) => (
        <button key={item.id} type="button" data-tool-id={item.id}>
          {item.label}
        </button>
      ))}
    </div>
  );
}

describe('ConnectorOverlay mobile viewport guard', () => {
  const originalMatchMedia = window.matchMedia;
  const originalResizeObserver = globalThis.ResizeObserver;

  afterEach(() => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: originalMatchMedia,
    });
    globalThis.ResizeObserver = originalResizeObserver;
    vi.restoreAllMocks();
  });

  it('skips ResizeObserver, resize listeners, and geometry calculation on mobile (< 768px)', () => {
    mockMatchMedia(false);
    const observeSpy = vi.fn();
    const disconnectSpy = vi.fn();
    globalThis.ResizeObserver = vi.fn().mockImplementation(() => ({
      observe: observeSpy,
      disconnect: disconnectSpy,
      unobserve: vi.fn(),
    })) as unknown as typeof ResizeObserver;

    const addWindowListenerSpy = vi.spyOn(window, 'addEventListener');

    render(<OverlayHarness />);

    expect(screen.queryByTestId('connector-overlay')).toBeNull();
    expect(observeSpy).not.toHaveBeenCalled();
    expect(
      addWindowListenerSpy.mock.calls.some(([type]) => type === 'resize'),
    ).toBe(false);
  });

  it('attaches ResizeObserver and renders SVG connector curves on desktop (>= 768px)', async () => {
    mockMatchMedia(true);
    const observeSpy = vi.fn();
    const disconnectSpy = vi.fn();
    globalThis.ResizeObserver = vi.fn().mockImplementation(() => ({
      observe: observeSpy,
      disconnect: disconnectSpy,
      unobserve: vi.fn(),
    })) as unknown as typeof ResizeObserver;

    // Mock layout dimensions for jsdom so computeConnectorGeometry generates paths
    const defineOffset = (
      proto: object,
      prop: string,
      getter: (this: HTMLElement) => number | HTMLElement | null,
    ) => {
      Object.defineProperty(proto, prop, {
        configurable: true,
        get: getter,
      });
    };

    const { container } = render(<OverlayHarness />);
    const root = container.querySelector('[data-testid="overlay-root"]') as HTMLDivElement;

    defineOffset(root, 'offsetWidth', () => 800);
    defineOffset(root, 'offsetHeight', () => 400);

    const btn = root.querySelector('[data-file-type="pdf"]') as HTMLElement;
    defineOffset(btn, 'offsetWidth', () => 120);
    defineOffset(btn, 'offsetHeight', () => 60);
    defineOffset(btn, 'offsetLeft', () => 40);
    defineOffset(btn, 'offsetTop', () => 0);
    defineOffset(btn, 'offsetParent', () => root);

    const cards = root.querySelectorAll<HTMLElement>('[data-tool-id]');
    cards.forEach((card, i) => {
      defineOffset(card, 'offsetWidth', () => 160);
      defineOffset(card, 'offsetHeight', () => 90);
      defineOffset(card, 'offsetLeft', () => i * 200);
      defineOffset(card, 'offsetTop', () => 120);
      defineOffset(card, 'offsetParent', () => root);
    });

    expect(observeSpy).toHaveBeenCalledWith(root);

    // Trigger resize so geometry recalculates with mocked offsets
    fireEvent(window, new Event('resize'));
    expect(await screen.findByTestId('connector-overlay')).toBeTruthy();
  });
});
