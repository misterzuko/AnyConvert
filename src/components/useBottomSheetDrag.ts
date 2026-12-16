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
const EXPAND_DISTANCE_PX = 56;
const DISMISS_DISTANCE_DEFAULT_PX = 90;
const COLLAPSE_DISTANCE_EXPANDED_PX = 56;
const DISMISS_DISTANCE_EXPANDED_PX = 220;
const FLICK_VELOCITY_PX_PER_MS = 0.45;
const SNAP_TRANSITION_CLEANUP_MS = 290;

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
 * Smooth 60/120fps interactive bottom-sheet drag gestures on mobile (< 640px).
 * Mutates DOM styles directly during pointermove (zero VDOM re-renders while
 * dragging), then smoothly transitions between `default` and `expanded` snaps.
 */
export function useBottomSheetDrag({
  isOpen,
  isClosing,
  dialogRef,
  backdropRef,
  dragZoneRef,
  fitContentOnMobile = false,
  onInteractionStart,
  onDismiss,
}: BottomSheetDragOptions) {
  const [snap, setSnap] = useState<BottomSheetSnap>('default');
  const [exitFromPx, setExitFromPx] = useState(0);

  const defaultHeightRef = useRef<number>(0);
  const cleanupTimerRef = useRef<number | null>(null);
  const dragStateRef = useRef<{
    pointerId: number;
    startY: number;
    startTime: number;
    startHeight: number;
    startSnap: BottomSheetSnap;
    lastTranslateY: number;
    hadHeightDrag: boolean;
  } | null>(null);

  const clearCleanupTimer = useCallback(() => {
    if (cleanupTimerRef.current !== null) {
      window.clearTimeout(cleanupTimerRef.current);
      cleanupTimerRef.current = null;
    }
  }, []);

  const clearInlineDragStyles = useCallback(
    (includeHeight = true) => {
      const dialogEl = dialogRef.current;
      const backdropEl = backdropRef.current;
      if (dialogEl) {
        dialogEl.style.transition = '';
        dialogEl.style.transform = '';
        dialogEl.style.borderTopLeftRadius = '';
        dialogEl.style.borderTopRightRadius = '';
        if (includeHeight) {
          dialogEl.style.height = '';
          dialogEl.style.maxHeight = '';
        }
      }
      if (backdropEl) {
        backdropEl.style.transition = '';
        backdropEl.style.opacity = '';
      }
    },
    [backdropRef, dialogRef],
  );

  useEffect(() => {
    if (!isOpen) {
      clearCleanupTimer();
      dragStateRef.current = null;
      defaultHeightRef.current = 0;
      clearInlineDragStyles(true);
      setSnap('default');
      setExitFromPx(0);
    }
  }, [isOpen, clearCleanupTimer, clearInlineDragStyles]);

  useEffect(() => clearCleanupTimer, [clearCleanupTimer]);

  const scheduleHeightClear = useCallback(() => {
    clearCleanupTimer();
    cleanupTimerRef.current = window.setTimeout(() => {
      const dialogEl = dialogRef.current;
      if (dialogEl && !dragStateRef.current) {
        dialogEl.style.height = '';
        dialogEl.style.maxHeight = '';
        dialogEl.style.borderTopLeftRadius = '';
        dialogEl.style.borderTopRightRadius = '';
      }
    }, SNAP_TRANSITION_CLEANUP_MS);
  }, [clearCleanupTimer, dialogRef]);

  const finishDrag = useCallback(
    (
      deltaY: number,
      elapsedMs: number,
      startSnap: BottomSheetSnap,
      startHeight: number,
      lastTranslateY: number,
      hadHeightDrag: boolean,
    ) => {
      const velocity = deltaY / Math.max(1, elapsedMs);
      const dialogEl = dialogRef.current;
      const backdropEl = backdropRef.current;
      const viewportH = getViewportHeight();
      const bodyEl = dialogEl?.querySelector<HTMLElement>(
        '[data-testid="converter-modal-body"]',
      );
      const bodyInnerEl = bodyEl?.firstElementChild as HTMLElement | null;
      const measuredNaturalH =
        fitContentOnMobile && dragZoneRef.current && bodyEl && bodyInnerEl
          ? (() => {
              const headerH = dragZoneRef.current.getBoundingClientRect().height;
              const innerH = bodyInnerEl.getBoundingClientRect().height;
              if (headerH <= 0 || innerH <= 0) return 0;
              const style = window.getComputedStyle(bodyEl);
              const padY =
                (Number.parseFloat(style.paddingTop) || 0) +
                (Number.parseFloat(style.paddingBottom) || 0);
              return Math.min(viewportH, Math.round(headerH + innerH + padY));
            })()
          : 0;
      const targetDefaultH =
        measuredNaturalH > 0
          ? measuredNaturalH
          : defaultHeightRef.current || Math.round(viewportH * 0.78);

      dragStateRef.current = null;

      if (dialogEl) {
        dialogEl.style.transition = '';
      }
      if (backdropEl) {
        backdropEl.style.transition = '';
      }

      const dismissFromDrag = (offsetY: number) => {
        setExitFromPx(Math.max(0, Math.round(offsetY)));
        clearInlineDragStyles(true);
        onDismiss();
      };

      const snapToExpanded = () => {
        if (dialogEl) {
          dialogEl.style.transform = '';
          dialogEl.style.borderTopLeftRadius = '0px';
          dialogEl.style.borderTopRightRadius = '0px';
          dialogEl.style.height = `${viewportH}px`;
          dialogEl.style.maxHeight = `${viewportH}px`;
        }
        if (backdropEl) {
          backdropEl.style.opacity = '';
        }
        setSnap('expanded');
        scheduleHeightClear();
      };

      const snapToDefault = () => {
        if (dialogEl) {
          dialogEl.style.transform = '';
          dialogEl.style.borderTopLeftRadius = '';
          dialogEl.style.borderTopRightRadius = '';
          if (hadHeightDrag || startSnap === 'expanded') {
            dialogEl.style.height = `${targetDefaultH}px`;
            dialogEl.style.maxHeight = `${targetDefaultH}px`;
            scheduleHeightClear();
          } else {
            dialogEl.style.height = '';
            dialogEl.style.maxHeight = '';
          }
        }
        if (backdropEl) {
          backdropEl.style.opacity = '';
        }
        setSnap('default');
      };

      if (startSnap === 'default') {
        if (
          deltaY <= -EXPAND_DISTANCE_PX ||
          (deltaY <= -24 && velocity <= -FLICK_VELOCITY_PX_PER_MS)
        ) {
          snapToExpanded();
          return;
        }
        if (
          deltaY >= DISMISS_DISTANCE_DEFAULT_PX ||
          (deltaY >= 36 && velocity >= FLICK_VELOCITY_PX_PER_MS)
        ) {
          dismissFromDrag(lastTranslateY || deltaY);
          return;
        }
        if (dialogEl && hadHeightDrag) {
          dialogEl.style.height = `${startHeight}px`;
          dialogEl.style.maxHeight = `${startHeight}px`;
        }
        snapToDefault();
        return;
      }

      // startSnap === 'expanded'
      if (
        deltaY >= DISMISS_DISTANCE_EXPANDED_PX ||
        (deltaY >= 120 && velocity >= 0.75)
      ) {
        dismissFromDrag(lastTranslateY || deltaY);
        return;
      }
      if (
        deltaY >= COLLAPSE_DISTANCE_EXPANDED_PX ||
        (deltaY >= 32 && velocity >= FLICK_VELOCITY_PX_PER_MS)
      ) {
        snapToDefault();
        return;
      }
      snapToExpanded();
    },
    [
      backdropRef,
      clearInlineDragStyles,
      dialogRef,
      dragZoneRef,
      fitContentOnMobile,
      onDismiss,
      scheduleHeightClear,
    ],
  );

  useLayoutEffect(() => {
    if (!isOpen) return;
    const zoneEl = dragZoneRef.current;
    if (!zoneEl) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (isClosing || !isMobileSheetViewport()) return;
      if (
        event.button !== undefined &&
        event.button !== 0 &&
        event.pointerType === 'mouse'
      ) {
        return;
      }
      if (isInteractiveTarget(event.target)) return;

      onInteractionStart?.();
      clearCleanupTimer();

      const dialogEl = dialogRef.current;
      const backdropEl = backdropRef.current;
      const viewportH = getViewportHeight();
      const measuredHeight = dialogEl?.getBoundingClientRect().height || 0;
      const startHeight =
        measuredHeight > 0
          ? measuredHeight
          : snap === 'expanded'
            ? viewportH
            : Math.round(viewportH * 0.78);

      if (snap === 'default' && measuredHeight > 0) {
        defaultHeightRef.current = measuredHeight;
      } else if (snap === 'default' && defaultHeightRef.current === 0) {
        defaultHeightRef.current = startHeight;
      }

      if (dialogEl) {
        dialogEl.style.transition = 'none';
      }
      if (backdropEl) {
        backdropEl.style.transition = 'none';
      }

      dragStateRef.current = {
        pointerId: event.pointerId ?? 0,
        startY: event.clientY,
        startTime: Date.now(),
        startHeight,
        startSnap: snap,
        lastTranslateY: 0,
        hadHeightDrag: false,
      };
      setExitFromPx(0);
    };

    const handlePointerMove = (event: PointerEvent) => {
      const state = dragStateRef.current;
      const pid = event.pointerId ?? 0;
      if (!state || state.pointerId !== pid) return;

      const dialogEl = dialogRef.current;
      const backdropEl = backdropRef.current;
      if (!dialogEl) return;

      const viewportH = getViewportHeight();
      const deltaY = event.clientY - state.startY;

      if (state.startSnap === 'default') {
        if (deltaY < 0) {
          const nextH = Math.min(viewportH, state.startHeight + Math.abs(deltaY));
          const range = Math.max(1, viewportH - state.startHeight);
          const progress = Math.min(1, (nextH - state.startHeight) / range);
          const radius = Math.round(24 * (1 - progress));

          state.hadHeightDrag = true;
          state.lastTranslateY = 0;

          dialogEl.style.transform = '';
          dialogEl.style.height = `${nextH}px`;
          dialogEl.style.maxHeight = `${nextH}px`;
          dialogEl.style.borderTopLeftRadius = `${radius}px`;
          dialogEl.style.borderTopRightRadius = `${radius}px`;
          if (backdropEl) backdropEl.style.opacity = '';
          return;
        }

        state.lastTranslateY = deltaY;
        if (state.hadHeightDrag) {
          dialogEl.style.height = '';
          dialogEl.style.maxHeight = '';
          dialogEl.style.borderTopLeftRadius = '';
          dialogEl.style.borderTopRightRadius = '';
          state.hadHeightDrag = false;
        }
        dialogEl.style.transform = `translate3d(0, ${deltaY}px, 0)`;
        if (backdropEl) {
          backdropEl.style.opacity = String(Math.max(0.2, 1 - deltaY / 360));
        }
        return;
      }

      // state.startSnap === 'expanded'
      if (deltaY <= 0) {
        state.lastTranslateY = 0;
        dialogEl.style.transform = '';
        dialogEl.style.height = `${viewportH}px`;
        dialogEl.style.maxHeight = `${viewportH}px`;
        dialogEl.style.borderTopLeftRadius = '0px';
        dialogEl.style.borderTopRightRadius = '0px';
        if (backdropEl) backdropEl.style.opacity = '';
        return;
      }

      const targetDefaultH =
        defaultHeightRef.current || Math.round(viewportH * 0.78);
      const collapseRange = Math.max(1, viewportH - targetDefaultH);
      state.hadHeightDrag = true;

      if (deltaY <= collapseRange) {
        const nextH = Math.max(targetDefaultH, viewportH - deltaY);
        const progress = Math.min(1, deltaY / collapseRange);
        const radius = Math.round(24 * progress);

        state.lastTranslateY = 0;
        dialogEl.style.transform = '';
        dialogEl.style.height = `${nextH}px`;
        dialogEl.style.maxHeight = `${nextH}px`;
        dialogEl.style.borderTopLeftRadius = `${radius}px`;
        dialogEl.style.borderTopRightRadius = `${radius}px`;
        if (backdropEl) backdropEl.style.opacity = '';
      } else {
        const extra = deltaY - collapseRange;
        state.lastTranslateY = extra;
        dialogEl.style.height = `${targetDefaultH}px`;
        dialogEl.style.maxHeight = `${targetDefaultH}px`;
        dialogEl.style.borderTopLeftRadius = '24px';
        dialogEl.style.borderTopRightRadius = '24px';
        dialogEl.style.transform = `translate3d(0, ${extra}px, 0)`;
        if (backdropEl) {
          backdropEl.style.opacity = String(Math.max(0.2, 1 - extra / 360));
        }
      }
    };

    const handlePointerUp = (event: PointerEvent) => {
      const state = dragStateRef.current;
      const pid = event.pointerId ?? 0;
      if (!state || state.pointerId !== pid) return;
      const finalDeltaY = event.clientY - state.startY;
      finishDrag(
        finalDeltaY,
        Date.now() - state.startTime,
        state.startSnap,
        state.startHeight,
        state.lastTranslateY,
        state.hadHeightDrag,
      );
    };

    const handlePointerCancel = (event: PointerEvent) => {
      const state = dragStateRef.current;
      const pid = event.pointerId ?? 0;
      if (!state || state.pointerId !== pid) return;
      dragStateRef.current = null;
      clearInlineDragStyles(true);
    };

    zoneEl.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('pointermove', handlePointerMove);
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
    dialogRef,
    backdropRef,
    dragZoneRef,
    onInteractionStart,
    clearCleanupTimer,
    clearInlineDragStyles,
    finishDrag,
  ]);

  const defaultMaxHeightClass = fitContentOnMobile
    ? 'max-h-[100dvh]'
    : 'max-h-[78dvh]';

  const sheetLayoutClasses =
    snap === 'expanded'
      ? 'h-[100dvh] max-h-[100dvh] rounded-none sm:h-auto sm:max-h-[90vh] sm:rounded-[24px]'
      : `${defaultMaxHeightClass} rounded-t-3xl rounded-b-none sm:max-h-[90vh] sm:rounded-[24px]`;

  const sheetStyle: Record<string, string | number | undefined> =
    isClosing && exitFromPx > 0
      ? { '--sheet-exit-from': `${exitFromPx}px` }
      : {};

  return {
    snap,
    sheetLayoutClasses,
    sheetStyle,
  };
}
