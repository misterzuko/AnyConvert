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

function shouldRunGpuSnapAnimation(dialogEl: HTMLElement | null): boolean {
  if (!dialogEl || typeof window === 'undefined') return false;
  if (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return false;
  }
  const style = window.getComputedStyle(dialogEl);
  return parseTransitionDurationMs(style.transitionDuration) > 0;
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
    dialogEl.style.transition = '';
    dialogEl.style.transform = '';
  }, [dialogRef]);

  useEffect(() => {
    if (!isOpen) {
      clearPendingAnimations();
      dragStateRef.current = null;
      defaultHeightRef.current = 0;
      pendingExpandFromYRef.current = null;
      clearInlineTransform();
      setSnap('default');
    }
  }, [isOpen, clearPendingAnimations, clearInlineTransform]);

  useEffect(() => clearPendingAnimations, [clearPendingAnimations]);

  // Pure-GPU FLIP expand animation: runs once right after switching to `expanded`
  // by translating from the previous top offset to 0 (compositor-only, 0 layout frames).
  useLayoutEffect(() => {
    if (snap !== 'expanded') return;
    const startOffsetY = pendingExpandFromYRef.current;
    pendingExpandFromYRef.current = null;
    if (startOffsetY === null || startOffsetY <= 8) return;

    const dialogEl = dialogRef.current;
    if (!dialogEl || !shouldRunGpuSnapAnimation(dialogEl)) return;

    clearPendingAnimations();
    dialogEl.style.transition = 'none';
    dialogEl.style.transform = `translate3d(0, ${Math.round(startOffsetY)}px, 0)`;

    const raf =
      typeof requestAnimationFrame === 'function'
        ? requestAnimationFrame
        : (cb: FrameRequestCallback) => window.setTimeout(() => cb(0), 0);

    animFrameRef.current = raf(() => {
      animFrameRef.current = null;
      if (!dialogRef.current) return;
      // Commit start transform before enabling compositor transition.
      void dialogRef.current.offsetHeight;
      dialogRef.current.style.transition = '';
      dialogRef.current.style.transform = 'translate3d(0, 0, 0)';

      animTimerRef.current = window.setTimeout(() => {
        animTimerRef.current = null;
        if (dialogRef.current) {
          dialogRef.current.style.transform = '';
        }
      }, GPU_SNAP_DURATION_MS + 30);
    });
  }, [snap, dialogRef, clearPendingAnimations]);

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
    const viewportH = getViewportHeight();
    const targetDefaultH =
      defaultHeightRef.current > 0
        ? defaultHeightRef.current
        : Math.round(viewportH * 0.78);
    const collapseOffsetY = Math.max(0, Math.round(viewportH - targetDefaultH));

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

    // Slide the full-screen sheet down purely on GPU compositor, then commit `default`
    // snap in a single frame with zero layout reflow during the animation.
    clearPendingAnimations();
    isAnimatingCollapseRef.current = true;
    dialogEl.style.transition = '';
    dialogEl.style.transform = `translate3d(0, ${collapseOffsetY}px, 0)`;

    const finishCollapse = () => {
      if (!isAnimatingCollapseRef.current) return;
      isAnimatingCollapseRef.current = false;
      clearPendingAnimations();
      if (dialogRef.current) {
        dialogRef.current.style.transition = 'none';
        dialogRef.current.style.transform = '';
      }
      setSnap('default');
      if (typeof requestAnimationFrame === 'function') {
        animFrameRef.current = requestAnimationFrame(() => {
          animFrameRef.current = null;
          if (dialogRef.current) {
            dialogRef.current.style.transition = '';
          }
        });
      }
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
  }, [clearInlineTransform, clearPendingAnimations, dialogRef]);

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
