import type { RefObject } from 'preact';
import { useEffect, useLayoutEffect, useState } from 'preact/hooks';
import { EXTENSION_ASSETS, type ConverterItem } from '../data/converters';
import type { SourceCategory } from '../i18n/types';

export interface ConnectorOverlayProps {
  containerRef: RefObject<HTMLDivElement>;
  selectedCategory: SourceCategory | null;
  visibleCategories?: readonly SourceCategory[];
  items: readonly ConverterItem[];
}

interface Point {
  x: number;
  y: number;
}

interface CardBox {
  cx: number;
  top: number;
  bottom: number;
  left: number;
}

interface ConnectorPath {
  d: string;
  delayMs: number;
}

interface ConnectorDot {
  x: number;
  y: number;
  delayMs: number;
}

interface ConnectorGeometry {
  paths: ConnectorPath[];
  dots: ConnectorDot[];
}

function buildCurve(from: Point, to: Point): string {
  const dy = to.y - from.y;
  const c1y = from.y + dy * 0.52;
  const c2y = to.y - dy * 0.48;
  return `M ${from.x.toFixed(1)} ${from.y.toFixed(1)} C ${from.x.toFixed(1)} ${c1y.toFixed(1)}, ${to.x.toFixed(1)} ${c2y.toFixed(1)}, ${to.x.toFixed(1)} ${to.y.toFixed(1)}`;
}

function getOffsetBox(el: HTMLElement, rootEl: HTMLElement): CardBox | null {
  if (el.offsetWidth === 0 || el.offsetHeight === 0) return null;
  let x = 0;
  let y = 0;
  let curr: HTMLElement | null = el;
  while (curr && curr !== rootEl) {
    x += curr.offsetLeft;
    y += curr.offsetTop;
    curr = curr.offsetParent as HTMLElement | null;
  }
  if (curr !== rootEl) return null;
  return {
    cx: x + el.offsetWidth / 2,
    top: y,
    bottom: y + el.offsetHeight,
    left: x,
  };
}

function computeConnectorGeometry(
  rootEl: HTMLDivElement | null,
  selectedCategory: SourceCategory | null,
): ConnectorGeometry {
  if (!rootEl || rootEl.offsetWidth === 0 || rootEl.offsetHeight === 0) {
    return { paths: [], dots: [] };
  }

  const cardEls = Array.from(
    rootEl.querySelectorAll<HTMLElement>('[data-tool-id]'),
  );
  if (cardEls.length === 0) {
    return { paths: [], dots: [] };
  }

  const boxes: CardBox[] = cardEls
    .map((el) => getOffsetBox(el, rootEl))
    .filter((b): b is CardBox => b !== null)
    .sort((a, b) => a.top - b.top || a.left - b.left);

  if (boxes.length === 0) return { paths: [], dots: [] };

  // Group cards into visual rows based on vertical top alignment
  const rows: CardBox[][] = [];
  for (const box of boxes) {
    const lastRow = rows[rows.length - 1];
    if (!lastRow || Math.abs(box.top - lastRow[0].top) > 16) {
      rows.push([box]);
    } else {
      lastRow.push(box);
    }
  }

  const paths: ConnectorPath[] = [];
  const dots: ConnectorDot[] = [];
  const dotKeys = new Set<string>();

  const addDot = (x: number, y: number, delayMs: number) => {
    const key = `${Math.round(x)}:${Math.round(y)}`;
    if (dotKeys.has(key)) return;
    dotKeys.add(key);
    dots.push({ x, y, delayMs });
  };

  // Connect selected main file-type button -> first row of converter cards
  if (selectedCategory !== null) {
    const btnEl = rootEl.querySelector<HTMLElement>(
      `[data-file-type="${selectedCategory}"]`,
    );
    const btnBox = btnEl ? getOffsetBox(btnEl, rootEl) : null;
    if (btnBox) {
      const source: Point = {
        x: btnBox.cx,
        y: btnBox.bottom,
      };
      addDot(source.x, source.y, 0);

      rows[0].forEach((card, index) => {
        const target: Point = { x: card.cx, y: card.top };
        const delayMs = index * 45;
        paths.push({ d: buildCurve(source, target), delayMs });
        addDot(target.x, target.y, delayMs + 220);
      });
    }
  }

  // Connect lower rows -> upper rows ("rows bawah menjaring rows atas")
  for (let r = 1; r < rows.length; r++) {
    const upperRow = rows[r - 1];
    const lowerRow = rows[r];

    lowerRow.forEach((child, index) => {
      let nearestParent = upperRow[0];
      let minDist = Math.abs(nearestParent.cx - child.cx);
      for (let i = 1; i < upperRow.length; i++) {
        const dist = Math.abs(upperRow[i].cx - child.cx);
        if (dist < minDist) {
          minDist = dist;
          nearestParent = upperRow[i];
        }
      }

      const from: Point = { x: nearestParent.cx, y: nearestParent.bottom };
      const to: Point = { x: child.cx, y: child.top };
      const delayMs = r * 180 + index * 40;

      addDot(from.x, from.y, delayMs);
      paths.push({ d: buildCurve(from, to), delayMs });
      addDot(to.x, to.y, delayMs + 220);
    });
  }

  return { paths, dots };
}

const DESKTOP_MEDIA_QUERY = '(min-width: 768px)';

function getIsDesktopViewport(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return true;
  }
  return window.matchMedia(DESKTOP_MEDIA_QUERY).matches;
}

export function ConnectorOverlay({
  containerRef,
  selectedCategory,
  visibleCategories,
  items,
}: ConnectorOverlayProps) {
  const [isDesktop, setIsDesktop] = useState<boolean>(getIsDesktopViewport);
  const [geometry, setGeometry] = useState<ConnectorGeometry>({
    paths: [],
    dots: [],
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }

    const mql = window.matchMedia(DESKTOP_MEDIA_QUERY);
    const sync = (matches: boolean) => {
      setIsDesktop(matches);
      if (!matches) {
        setGeometry({ paths: [], dots: [] });
      }
    };

    sync(mql.matches);
    const handleChange = (event: MediaQueryListEvent) => sync(event.matches);

    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', handleChange);
      return () => mql.removeEventListener('change', handleChange);
    }
    mql.addListener(handleChange);
    return () => mql.removeListener(handleChange);
  }, []);

  const itemsKey = items.map((item) => item.id).join(',');
  const visibleKey = visibleCategories ? visibleCategories.join(',') : '';
  const animKey = `${selectedCategory ?? 'search'}-${visibleKey}-${itemsKey}`;

  useLayoutEffect(() => {
    if (!isDesktop) return;

    const update = () => {
      setGeometry(computeConnectorGeometry(containerRef.current, selectedCategory));
    };

    const rafId =
      typeof window.requestAnimationFrame === 'function'
        ? window.requestAnimationFrame(update)
        : 0;
    update();

    return () => {
      if (rafId && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [isDesktop, containerRef, selectedCategory, visibleKey, itemsKey]);

  useEffect(() => {
    if (!isDesktop) return;

    const rootEl = containerRef.current;
    if (!rootEl) return;

    const handleResize = () => {
      setGeometry(computeConnectorGeometry(containerRef.current, selectedCategory));
    };

    window.addEventListener('resize', handleResize);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(handleResize);
      observer.observe(rootEl);
    }

    return () => {
      window.removeEventListener('resize', handleResize);
      observer?.disconnect();
    };
  }, [isDesktop, containerRef, selectedCategory, visibleKey, itemsKey]);

  if (!isDesktop || geometry.paths.length === 0) return null;

  const strokeColor = selectedCategory
    ? EXTENSION_ASSETS[selectedCategory].fg
    : '#2563eb';

  return (
    <svg
      aria-hidden="true"
      data-testid="connector-overlay"
      className="pointer-events-none absolute inset-0 hidden h-full w-full overflow-visible md:block"
    >
      <g
        key={animKey}
        style={{
          filter: 'drop-shadow(0 2px 4px rgba(148, 163, 184, 0.25))',
        }}
      >
        {geometry.paths.map((path, index) => (
          <path
            key={`${animKey}-p-${index}`}
            d={path.d}
            pathLength={1}
            fill="none"
            stroke={strokeColor}
            strokeOpacity={0.22}
            strokeWidth={2.25}
            strokeLinecap="round"
            className="connector-path-animate"
            style={{ animationDelay: `${path.delayMs}ms` }}
          />
        ))}
        {geometry.dots.map((dot, index) => (
          <circle
            key={`${animKey}-d-${index}`}
            cx={dot.x}
            cy={dot.y}
            r={3.5}
            fill={strokeColor}
            fillOpacity={0.35}
            className="connector-dot-animate"
            style={{ animationDelay: `${dot.delayMs}ms` }}
          />
        ))}
      </g>
    </svg>
  );
}
