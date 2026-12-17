import type { RefObject } from 'preact';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'preact/hooks';

export type BottomSheetSnap = 'default' | 'expanded';

const MOBILE_MEDIA_QUERY = '(max-width: 639px)';
const SWIPE_EXPAND_PX = 36;
const SWIPE_COLLAPSE_PX = 36;
const SWIPE_DISMISS_PX = 44;
const FLICK_MIN_PX = 20;
const FLICK_VELOCITY_PX_PER_MS = 0.35;
const GPU_SNAP_DURATION_MS = 220;

function isMobileSheetViewport(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof window.matchMedia === 'function') {
    const mql = window.matchMedia(MOBILE_MEDIA_QUERY);
    if (mql.matches) return true;
  }
  return (
    typeof window.innerWidth === 'number' &&
    window.innerWidth > 0 &&
    window.innerWidth < 640
  );
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest('button, a, input, select, textarea, [role="button"]'),
  );
}

function getViewportHeight(): number {
  return typeof window !== 'undefined' && window.innerHeight > 0
    ? window.innerHeight
    : 800;
}

function parseTransitionDurationMs(raw: string | undefined): number {
  if (!raw) return 0;
  const first = raw.split(',')[0]?.trim() ?? '';
  if (!first) return 0;
  if (first.endsWith('ms')) {
    const val = Number.parseFloat(first);
    return Number.isFinite(val) ? val : 0;
  }
  if (first.endsWith('s')) {
    const val = Number.parseFloat(first);
    return Number.isFinite(val) ? val * 1000 : 0;
  }
  return 0;
}

const GPU_SNAP_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';
const GPU_SNAP_TRANSITION = `transform ${GPU_SNAP_DURATION_MS}ms ${GPU_SNAP_EASING}`;

function shouldRunGpuSnapAnimation(dialogEl: HTMLElement | null): boolean {
  if (!dialogEl || typeof window === 'undefined') return false;
  if (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return false;
  }
  const style = window.getComputedStyle(dialogEl);
  const rawToken =
    typeof style.getPropertyValue === 'function'
      ? style.getPropertyValue('--sheet-snap-duration')
      : '';
  const tokenDuration = parseTransitionDurationMs(rawToken);
  if (tokenDuration > 0) return true;
  return parseTransitionDurationMs(style.transitionDuration) > 0;
}

interface CenteredBodyMetrics {
  innerEl: HTMLElement;
  myAutoOffset: number;
  naturalSheetHeight: number;
}

/**
 * Measures the vertically centered inner wrapper inside `ConverterModal` (if any)
 * so GPU sheet translations can counter-translate it by `-myAutoOffset` and land
 * at the exact pixel position of the target snap with 0px jump and 0 reflow frames.
 */
function measureCenteredBody(
  dialogEl: HTMLElement | null,
  dragZoneEl: HTMLElement | null,
  viewportH: number,
): CenteredBodyMetrics | null {
  if (!dialogEl) return null;
  const bodyEl = dialogEl.querySelector<HTMLElement>(
    '[data-testid="converter-modal-body"]',
  );
  const innerEl = bodyEl?.firstElementChild;
  if (!bodyEl || !(innerEl instanceof HTMLElement)) return null;

  const style = window.getComputedStyle(bodyEl);
  const padTop = Number.parseFloat(style.paddingTop) || 0;
  const padBottom = Number.parseFloat(style.paddingBottom) || 0;
  const padY = padTop + padBottom;
  const headerH = dragZoneEl?.getBoundingClientRect().height || 0;
  const innerH = innerEl.getBoundingClientRect().height || 0;
  const bodyH = bodyEl.clientHeight || Math.max(0, viewportH - headerH);

  const naturalSheetHeight =
    headerH > 0 && innerH > 0
      ? Math.min(viewportH, Math.round(headerH + innerH + padY))
      : 0;

  if (bodyEl.scrollHeight > bodyEl.clientHeight + 2) {
    return { innerEl, myAutoOffset: 0, naturalSheetHeight };
  }

  const myAutoOffset =
    innerH > 0 ? Math.max(0, Math.round((bodyH - padY - innerH) / 2)) : 0;

  return { innerEl, myAutoOffset, naturalSheetHeight };
}

export interface BottomSheetDragOptions {
  isOpen: boolean;
  isClosing: boolean;
  dialogRef: RefObject<HTMLElement>;
  backdropRef: RefObject<HTMLElement>;
  dragZoneRef: RefObject<HTMLElement>;
  /** Allow default bottom sheet to grow with inner content up to 100dvh before scrolling. */
  fitContentOnMobile?: boolean;
  onInteractionStart?: () => void;
  onDismiss: () => void;
}

/**
 * Lightweight gesture-triggered bottom sheet for mobile (< 640px).
 *
 * Performs ZERO DOM/layout mutations during `pointermove` so dragging never
 * causes layout thrashing or jank on budget Android devices. Once a swipe up
 * or down crosses the threshold, the sheet immediately animates to full screen,
 * back to default, or dismisses using compositor-only `transform: translate3d`.
 */
export function useBottomSheetDrag({
  isOpen,
  isClosing,
  dialogRef,
  dragZoneRef,
  fitContentOnMobile = false,
  onInteractionStart,
  onDismiss,
}: BottomSheetDragOptions) {
  const [snap, setSnap] = useState<BottomSheetSnap>('default');

  const defaultHeightRef = useRef<number>(0);
  const pendingExpandFromYRef = useRef<number | null>(null);
  const pendingCollapseCleanupRef = useRef(false);
  const animTimerRef = useRef<number | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const isAnimatingCollapseRef = useRef(false);
  const dragStateRef = useRef<{
    pointerId: number;
    startY: number;
    startTime: number;
    startSnap: BottomSheetSnap;
    triggered: boolean;
  } | null>(null);

  const clearPendingAnimations = useCallback(() => {
    if (animTimerRef.current !== null) {
      window.clearTimeout(animTimerRef.current);
      animTimerRef.current = null;
    }
    if (animFrameRef.current !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    isAnimatingCollapseRef.current = false;
  }, []);

  const clearInlineTransform = useCallback(() => {
    const dialogEl = dialogRef.current;
    if (!dialogEl) return;
    dialogEl.style.willChange = '';
    dialogEl.style.transition = '';
    dialogEl.style.transform = '';
    dialogEl.style.borderTopLeftRadius = '';
    dialogEl.style.borderTopRightRadius = '';
    const innerEl = dialogEl.querySelector<HTMLElement>(
      '[data-testid="converter-modal-body"] > :first-child',
    );
    if (innerEl) {
      innerEl.style.transition = '';
      innerEl.style.transform = '';
    }
  }, [dialogRef]);

  useEffect(() => {
    if (!isOpen) {
      clearPendingAnimations();
      dragStateRef.current = null;
      defaultHeightRef.current = 0;
      pendingExpandFromYRef.current = null;
      pendingCollapseCleanupRef.current = false;
      clearInlineTransform();
      setSnap('default');
    }
  }, [isOpen, clearPendingAnimations, clearInlineTransform]);

  useEffect(() => clearPendingAnimations, [clearPendingAnimations]);

  // Synchronize atomic DOM transform cleanup when collapsing to `default` AND
  // run pure-GPU FLIP expand animation when switching to `expanded`.
  useLayoutEffect(() => {
    const dialogEl = dialogRef.current;

    if (snap === 'default') {
      if (!pendingCollapseCleanupRef.current) return;
      pendingCollapseCleanupRef.current = false;
      if (!dialogEl) return;

      // `.clay-sheet-transition` has NO permanent CSS `transition`, so clearing
      // inline `transition` & `transform` here is guaranteed 100% instantaneous
      // with zero risk of a phantom reverse transition from below the viewport.
      const innerEl = dialogEl.querySelector<HTMLElement>(
        '[data-testid="converter-modal-body"] > :first-child',
      );
      dialogEl.style.willChange = '';
      dialogEl.style.transition = '';
      dialogEl.style.transform = '';
      dialogEl.style.borderTopLeftRadius = '';
      dialogEl.style.borderTopRightRadius = '';
      if (innerEl) {
        innerEl.style.transition = '';
        innerEl.style.transform = '';
      }
      return;
    }

    // snap === 'expanded': Pure-GPU FLIP glide up from previous top offset to 0.
    const startOffsetY = pendingExpandFromYRef.current;
    pendingExpandFromYRef.current = null;
    if (startOffsetY === null || startOffsetY <= 8) return;
    if (!dialogEl || !shouldRunGpuSnapAnimation(dialogEl)) return;

    clearPendingAnimations();
    const roundedOffset = Math.round(startOffsetY);
    const expandedH = dialogEl.getBoundingClientRect().height || getViewportHeight();
    const bodyMetrics = measureCenteredBody(
      dialogEl,
      dragZoneRef.current,
      expandedH,
    );
    const innerEl =
      bodyMetrics && bodyMetrics.myAutoOffset > 0 ? bodyMetrics.innerEl : null;
    const innerShiftY = bodyMetrics ? -bodyMetrics.myAutoOffset : 0;

    dialogEl.style.willChange = 'transform';
    dialogEl.style.transition = 'none';
    dialogEl.style.transform = `translate3d(0, ${roundedOffset}px, 0)`;
    if (innerEl && innerShiftY !== 0) {
      innerEl.style.transition = 'none';
      innerEl.style.transform = `translate3d(0, ${innerShiftY}px, 0)`;
    }

    const raf =
      typeof requestAnimationFrame === 'function'
        ? requestAnimationFrame
        : (cb: FrameRequestCallback) => window.setTimeout(() => cb(0), 0);

    animFrameRef.current = raf(() => {
      animFrameRef.current = null;
      const el = dialogRef.current;
      if (!el) return;
      // Commit inverted start transform before enabling compositor transition.
      void el.offsetHeight;
      el.style.transition = GPU_SNAP_TRANSITION;
      el.style.transform = 'translate3d(0, 0, 0)';
      if (innerEl && innerShiftY !== 0) {
        innerEl.style.transition = GPU_SNAP_TRANSITION;
        innerEl.style.transform = 'translate3d(0, 0, 0)';
      }

      const finishExpand = () => {
        if (animTimerRef.current !== null) {
          window.clearTimeout(animTimerRef.current);
          animTimerRef.current = null;
        }
        el.removeEventListener('transitionend', handleTransitionEnd);
        el.style.willChange = '';
        el.style.transition = '';
        el.style.transform = '';
        if (innerEl) {
          innerEl.style.transition = '';
          innerEl.style.transform = '';
        }
      };

      const handleTransitionEnd = (event: TransitionEvent) => {
        if (event.target !== el || event.propertyName !== 'transform') return;
        finishExpand();
      };
      el.addEventListener('transitionend', handleTransitionEnd);

      animTimerRef.current = window.setTimeout(
        finishExpand,
        GPU_SNAP_DURATION_MS + 30,
      );
    });
  }, [snap, dialogRef, dragZoneRef, clearPendingAnimations]);

  const triggerExpand = useCallback(() => {
    const dialogEl = dialogRef.current;
    const rect = dialogEl?.getBoundingClientRect();
    if (rect && rect.height > 0) {
      defaultHeightRef.current = rect.height;
      pendingExpandFromYRef.current = rect.top > 8 ? rect.top : null;
    } else {
      pendingExpandFromYRef.current = null;
    }
    setSnap('expanded');
  }, [dialogRef]);

  const triggerCollapseToDefault = useCallback(() => {
    const dialogEl = dialogRef.current;
    const expandedH = dialogEl?.getBoundingClientRect().height || getViewportHeight();
    const bodyMetrics = measureCenteredBody(
      dialogEl,
      dragZoneRef.current,
      expandedH,
    );
    const targetDefaultH =
      fitContentOnMobile && bodyMetrics && bodyMetrics.naturalSheetHeight > 0
        ? bodyMetrics.naturalSheetHeight
        : defaultHeightRef.current > 0
          ? defaultHeightRef.current
          : Math.round(expandedH * 0.78);
    const collapseOffsetY = Math.max(0, Math.round(expandedH - targetDefaultH));

    if (
      !dialogEl ||
      collapseOffsetY <= 8 ||
      !shouldRunGpuSnapAnimation(dialogEl)
    ) {
      clearPendingAnimations();
      clearInlineTransform();
      setSnap('default');
      return;
    }

    // Slide full-screen sheet down purely on GPU compositor while counter-translating
    // centered inner content by `-myAutoOffset` so content lands at the exact
    // pixel of `default` snap, then swap atomically in `useLayoutEffect([snap])`.
    clearPendingAnimations();
    isAnimatingCollapseRef.current = true;
    const innerEl =
      bodyMetrics && bodyMetrics.myAutoOffset > 0 ? bodyMetrics.innerEl : null;
    const innerShiftY = bodyMetrics ? -bodyMetrics.myAutoOffset : 0;

    // Seed explicit start transforms and flush once so Chrome always interpolates
    // cleanly from 0px -> collapseOffsetY without skipping the start frame.
    dialogEl.style.willChange = 'transform';
    dialogEl.style.transition = 'none';
    dialogEl.style.transform = 'translate3d(0, 0, 0)';
    dialogEl.style.borderTopLeftRadius = '24px';
    dialogEl.style.borderTopRightRadius = '24px';
    if (innerEl && innerShiftY !== 0) {
      innerEl.style.transition = 'none';
      innerEl.style.transform = 'translate3d(0, 0, 0)';
    }
    void dialogEl.offsetHeight;

    dialogEl.style.transition = GPU_SNAP_TRANSITION;
    dialogEl.style.transform = `translate3d(0, ${collapseOffsetY}px, 0)`;
    if (innerEl && innerShiftY !== 0) {
      innerEl.style.transition = GPU_SNAP_TRANSITION;
      innerEl.style.transform = `translate3d(0, ${innerShiftY}px, 0)`;
    }

    const finishCollapse = () => {
      if (!isAnimatingCollapseRef.current) return;
      isAnimatingCollapseRef.current = false;
      clearPendingAnimations();
      // Keep transform intact until Preact commits `snap = 'default'` in useLayoutEffect.
      pendingCollapseCleanupRef.current = true;
      setSnap('default');
    };

    const handleTransitionEnd = (event: TransitionEvent) => {
      if (event.target !== dialogEl || event.propertyName !== 'transform') return;
      dialogEl.removeEventListener('transitionend', handleTransitionEnd);
      finishCollapse();
    };
    dialogEl.addEventListener('transitionend', handleTransitionEnd);

    animTimerRef.current = window.setTimeout(() => {
      dialogEl.removeEventListener('transitionend', handleTransitionEnd);
      finishCollapse();
    }, GPU_SNAP_DURATION_MS + 30);
  }, [clearInlineTransform, clearPendingAnimations, dialogRef, dragZoneRef, fitContentOnMobile]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    const zoneEl = dragZoneRef.current;
    if (!zoneEl) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (isClosing || isAnimatingCollapseRef.current || !isMobileSheetViewport()) {
        return;
      }
      if (
        event.button !== undefined &&
        event.button !== 0 &&
        event.pointerType === 'mouse'
      ) {
        return;
      }
      if (isInteractiveTarget(event.target)) return;

      onInteractionStart?.();

      dragStateRef.current = {
        pointerId: event.pointerId ?? 0,
        startY: event.clientY,
        startTime: Date.now(),
        startSnap: snap,
        triggered: false,
      };
    };

    const handlePointerMove = (event: PointerEvent) => {
      const state = dragStateRef.current;
      const pid = event.pointerId ?? 0;
      if (!state || state.pointerId !== pid || state.triggered) return;

      const deltaY = event.clientY - state.startY;

      // Gesture-trigger only: ZERO DOM/style mutations while moving finger.
      if (state.startSnap === 'default') {
        if (deltaY <= -SWIPE_EXPAND_PX) {
          state.triggered = true;
          dragStateRef.current = null;
          triggerExpand();
          return;
        }
        if (deltaY >= SWIPE_DISMISS_PX) {
          state.triggered = true;
          dragStateRef.current = null;
          onDismiss();
        }
        return;
      }

      // state.startSnap === 'expanded'
      if (deltaY >= SWIPE_COLLAPSE_PX) {
        state.triggered = true;
        dragStateRef.current = null;
        triggerCollapseToDefault();
      }
    };

    const handlePointerUp = (event: PointerEvent) => {
      const state = dragStateRef.current;
      const pid = event.pointerId ?? 0;
      if (!state || state.pointerId !== pid) return;
      dragStateRef.current = null;
      if (state.triggered) return;

      const deltaY = event.clientY - state.startY;
      const elapsedMs = Math.max(1, Date.now() - state.startTime);
      const velocity = deltaY / elapsedMs;

      // Support quick flicks even if distance was slightly under threshold.
      if (state.startSnap === 'default') {
        if (
          deltaY <= -SWIPE_EXPAND_PX ||
          (deltaY <= -FLICK_MIN_PX && velocity <= -FLICK_VELOCITY_PX_PER_MS)
        ) {
          triggerExpand();
        } else if (
          deltaY >= SWIPE_DISMISS_PX ||
          (deltaY >= FLICK_MIN_PX && velocity >= FLICK_VELOCITY_PX_PER_MS)
        ) {
          onDismiss();
        }
        return;
      }

      if (
        deltaY >= SWIPE_COLLAPSE_PX ||
        (deltaY >= FLICK_MIN_PX && velocity >= FLICK_VELOCITY_PX_PER_MS)
      ) {
        triggerCollapseToDefault();
      }
    };

    const handlePointerCancel = (event: PointerEvent) => {
      const state = dragStateRef.current;
      const pid = event.pointerId ?? 0;
      if (!state || state.pointerId !== pid) return;
      dragStateRef.current = null;
    };

    zoneEl.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);

    return () => {
      zoneEl.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
    };
  }, [
    isOpen,
    isClosing,
    snap,
    dragZoneRef,
    onInteractionStart,
    onDismiss,
    triggerExpand,
    triggerCollapseToDefault,
  ]);

  const defaultMaxHeightClass = fitContentOnMobile
    ? 'max-h-[100dvh]'
    : 'max-h-[78dvh]';

  const sheetLayoutClasses =
    snap === 'expanded'
      ? 'h-[100dvh] max-h-[100dvh] rounded-none sm:h-auto sm:max-h-[90vh] sm:rounded-[24px]'
      : `${defaultMaxHeightClass} rounded-t-3xl rounded-b-none sm:max-h-[90vh] sm:rounded-[24px]`;

  const sheetStyle: Record<string, string | number | undefined> = {};

  return {
    snap,
    sheetLayoutClasses,
    sheetStyle,
  };
}
