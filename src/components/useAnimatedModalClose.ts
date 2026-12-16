import type { RefObject } from 'preact';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';

const EXIT_ANIMATION_FALLBACK_MS = 240;
const ENTER_ANIMATION_CLEAR_MS = 280;

function parseCssDurationMs(raw: string | undefined): number {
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

function shouldAnimateExit(dialogEl: HTMLElement | null): boolean {
  if (!dialogEl || typeof window === 'undefined') return false;
  if (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return false;
  }
  const style = window.getComputedStyle(dialogEl);
  if (style.animationName === 'none') return false;
  return parseCssDurationMs(style.animationDuration) > 0;
}

/**
 * Coordinates smooth CSS enter and exit animations for modals/bottom sheets,
 * clearing the enter animation once finished so interactive transforms and
 * snap transitions are never overridden by keyframe fill-mode.
 */
export function useAnimatedModalClose(
  isOpen: boolean,
  dialogRef: RefObject<HTMLElement>,
  onClose: () => void,
) {
  const [isClosing, setIsClosing] = useState(false);
  const [hasEntered, setHasEntered] = useState(false);
  const exitTimerRef = useRef<number | null>(null);
  const enterTimerRef = useRef<number | null>(null);
  const isClosingRef = useRef(false);

  const clearExitTimer = useCallback(() => {
    if (exitTimerRef.current !== null) {
      window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
  }, []);

  const clearEnterTimer = useCallback(() => {
    if (enterTimerRef.current !== null) {
      window.clearTimeout(enterTimerRef.current);
      enterTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!isOpen) {
      clearExitTimer();
      clearEnterTimer();
      isClosingRef.current = false;
      setIsClosing(false);
      setHasEntered(false);
      return;
    }

    setHasEntered(false);
    clearEnterTimer();
    enterTimerRef.current = window.setTimeout(() => {
      setHasEntered(true);
    }, ENTER_ANIMATION_CLEAR_MS);
  }, [isOpen, clearExitTimer, clearEnterTimer]);

  useEffect(() => {
    return () => {
      clearExitTimer();
      clearEnterTimer();
    };
  }, [clearExitTimer, clearEnterTimer]);

  const markEntered = useCallback(() => {
    clearEnterTimer();
    setHasEntered(true);
  }, [clearEnterTimer]);

  const finishClose = useCallback(() => {
    if (!isClosingRef.current) return;
    clearExitTimer();
    isClosingRef.current = false;
    setIsClosing(false);
    onClose();
  }, [clearExitTimer, onClose]);

  const startClose = useCallback(() => {
    if (isClosingRef.current) return;

    if (!shouldAnimateExit(dialogRef.current)) {
      onClose();
      return;
    }

    clearEnterTimer();
    setHasEntered(true);
    isClosingRef.current = true;
    setIsClosing(true);

    const durationMs =
      parseCssDurationMs(
        dialogRef.current
          ? window.getComputedStyle(dialogRef.current).animationDuration
          : undefined,
      ) || EXIT_ANIMATION_FALLBACK_MS;

    clearExitTimer();
    exitTimerRef.current = window.setTimeout(
      finishClose,
      Math.max(durationMs + 40, EXIT_ANIMATION_FALLBACK_MS),
    );
  }, [clearEnterTimer, clearExitTimer, dialogRef, finishClose, onClose]);

  const handleDialogAnimationEnd = useCallback(
    (event: AnimationEvent) => {
      if (event.target !== event.currentTarget) return;
      if (isClosingRef.current) {
        finishClose();
      } else {
        markEntered();
      }
    },
    [finishClose, markEntered],
  );

  return {
    isClosing,
    hasEntered,
    markEntered,
    startClose,
    handleDialogAnimationEnd,
  };
}
