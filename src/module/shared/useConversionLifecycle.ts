import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import {
  ConverterError,
  type ConversionProgress,
  type ProgressCallback,
} from '../types';
import { useModalConversionCoordinator } from './conversionContext';
import { yieldToMain } from './yieldToMain';

export type CancelConfirmMode = 'none' | 'cancel' | 'close';

export interface StartConversionArgs {
  initialProgress: ConversionProgress;
  run: (signal: AbortSignal, reportProgress: ProgressCallback) => Promise<void>;
  onCancelled: () => void;
  onError: (error: unknown) => void;
}

/**
 * Manage conversion execution state, AbortController lifecycle, stale-run
 * guards (ignoring late decode/worker results after cancellation), and
 * confirmation state for Cancel / X / Escape actions.
 */
export function useConversionLifecycle() {
  const modalCoordinator = useModalConversionCoordinator();

  const [isConverting, setIsConverting] = useState(false);
  const [progress, setProgress] = useState<ConversionProgress | null>(null);
  const [cancelConfirmMode, setCancelConfirmMode] =
    useState<CancelConfirmMode>('none');

  const abortControllerRef = useRef<AbortController | null>(null);
  const runIdRef = useRef(0);
  const onCancelledRef = useRef<(() => void) | null>(null);

  const syncModalConverting = useCallback(
    (converting: boolean) => {
      modalCoordinator?.setIsConverting(converting);
    },
    [modalCoordinator],
  );

  useEffect(() => {
    if (!modalCoordinator) return;
    modalCoordinator.registerCloseGuard(() => {
      setCancelConfirmMode('close');
    });
    return () => {
      modalCoordinator.registerCloseGuard(null);
    };
  }, [modalCoordinator]);

  useEffect(() => {
    return () => {
      runIdRef.current += 1;
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      modalCoordinator?.setIsConverting(false);
    };
  }, [modalCoordinator]);

  const startConversion = useCallback(
    async ({
      initialProgress,
      run,
      onCancelled,
      onError,
    }: StartConversionArgs) => {
      if (isConverting) return;

      const runId = ++runIdRef.current;
      const controller = new AbortController();
      abortControllerRef.current = controller;
      onCancelledRef.current = onCancelled;

      setIsConverting(true);
      setCancelConfirmMode('none');
      setProgress(initialProgress);
      syncModalConverting(true);

      const isStale = () =>
        controller.signal.aborted || runId !== runIdRef.current;

      try {
        await yieldToMain();
        if (isStale()) return;

        await run(controller.signal, (nextProgress) => {
          if (!isStale()) {
            setProgress(nextProgress);
          }
        });
      } catch (error) {
        if (
          isStale() ||
          (error instanceof ConverterError && error.code === 'CANCELLED')
        ) {
          if (runId === runIdRef.current) {
            onCancelled();
          }
          return;
        }
        onError(error);
      } finally {
        if (runId === runIdRef.current) {
          abortControllerRef.current = null;
          setIsConverting(false);
          setCancelConfirmMode('none');
          syncModalConverting(false);
        }
      }
    },
    [isConverting, syncModalConverting],
  );

  const requestCancel = useCallback(() => {
    if (!isConverting) return;
    setCancelConfirmMode('cancel');
  }, [isConverting]);

  const dismissCancelConfirm = useCallback(() => {
    setCancelConfirmMode('none');
  }, []);

  const confirmCancel = useCallback(() => {
    const shouldCloseModal = cancelConfirmMode === 'close';
    runIdRef.current += 1;
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;

    setIsConverting(false);
    setCancelConfirmMode('none');
    setProgress(null);
    syncModalConverting(false);
    onCancelledRef.current?.();

    if (shouldCloseModal) {
      modalCoordinator?.closeModal();
    }
  }, [cancelConfirmMode, modalCoordinator, syncModalConverting]);

  const resetProgress = useCallback(() => {
    setProgress(null);
    setCancelConfirmMode('none');
  }, []);

  return {
    isConverting,
    progress,
    setProgress,
    cancelConfirmMode,
    startConversion,
    requestCancel,
    dismissCancelConfirm,
    confirmCancel,
    resetProgress,
  };
}
