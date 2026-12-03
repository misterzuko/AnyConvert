import {
  ConverterError,
  type ConversionProgress,
  type ConverterErrorCode,
  type ProgressCallback,
} from '../types';
import { throwIfAborted } from './yieldToMain';

export type WorkerOutboundMessage<TResult> =
  | { type: 'progress'; progress: ConversionProgress }
  | { type: 'result'; payload: TResult }
  | { type: 'error'; code: ConverterErrorCode; message: string };

export interface RunWorkerTaskOptions<TPayload, TResult> {
  createWorker: () => Worker;
  payload: TPayload;
  transfer?: Transferable[];
  onProgress?: ProgressCallback;
  signal?: AbortSignal;
  fallback: (signal?: AbortSignal) => Promise<TResult>;
}

/**
 * Execute a conversion job inside a dedicated Web Worker with `postMessage`
 * progress updates, `AbortSignal -> worker.terminate()` cancellation, and an
 * automatic fallback when the Web Worker API is unavailable.
 */
export async function runWorkerTask<TPayload, TResult>({
  createWorker,
  payload,
  transfer,
  onProgress,
  signal,
  fallback,
}: RunWorkerTaskOptions<TPayload, TResult>): Promise<TResult> {
  throwIfAborted(signal);

  if (typeof Worker === 'undefined') {
    return fallback(signal);
  }

  let worker: Worker;
  try {
    worker = createWorker();
  } catch {
    return fallback(signal);
  }

  return new Promise<TResult>((resolve, reject) => {
    let settled = false;

    const cleanup = () => {
      worker.onmessage = null;
      worker.onerror = null;
      worker.onmessageerror = null;
      signal?.removeEventListener('abort', handleAbort);
      worker.terminate();
    };

    const handleAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new ConverterError('CANCELLED', 'Conversion cancelled'));
    };

    if (signal?.aborted) {
      handleAbort();
      return;
    }

    signal?.addEventListener('abort', handleAbort, { once: true });

    worker.onmessage = (event: MessageEvent<WorkerOutboundMessage<TResult>>) => {
      if (settled) return;
      const msg = event.data;
      if (!msg) return;

      if (msg.type === 'progress') {
        if (!signal?.aborted) {
          onProgress?.(msg.progress);
        }
        return;
      }

      if (msg.type === 'result') {
        settled = true;
        cleanup();
        if (signal?.aborted) {
          reject(new ConverterError('CANCELLED', 'Conversion cancelled'));
        } else {
          resolve(msg.payload);
        }
        return;
      }

      if (msg.type === 'error') {
        settled = true;
        cleanup();
        reject(new ConverterError(msg.code, msg.message));
      }
    };

    worker.onerror = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(
        new ConverterError(
          'CONVERSION_FAILED',
          err.message || 'Worker execution failed',
        ),
      );
    };

    worker.onmessageerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(
        new ConverterError(
          'CONVERSION_FAILED',
          'Failed to deserialize worker response',
        ),
      );
    };

    try {
      if (transfer && transfer.length > 0) {
        worker.postMessage(payload, transfer);
      } else {
        worker.postMessage(payload);
      }
    } catch (error) {
      if (settled) return;
      settled = true;
      cleanup();
      reject(
        error instanceof ConverterError
          ? error
          : new ConverterError('CONVERSION_FAILED', 'Failed to start worker'),
      );
    }
  });
}
