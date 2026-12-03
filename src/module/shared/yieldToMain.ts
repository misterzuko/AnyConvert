import { ConverterError } from '../types';

/**
 * Default task budget in milliseconds before yielding to the main thread.
 * Tasks exceeding 50ms are classified as "long tasks" by the browser.
 */
export const DEFAULT_LONG_TASK_DEADLINE_MS = 50;

interface SchedulerLike {
  yield?: () => Promise<void>;
}

function getNow(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

/**
 * Throw a structured `CANCELLED` error when an operation's AbortSignal has fired.
 */
export function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new ConverterError('CANCELLED', 'Conversion cancelled');
  }
}

/**
 * Yield execution back to the browser's main thread so pending user inputs,
 * layout, and paint updates can run before continuing heavy work.
 *
 * Uses `scheduler.yield()` when supported for prioritized continuations,
 * falling back to `setTimeout(..., 0)` in unsupported browsers.
 */
export function yieldToMain(): Promise<void> {
  const scheduler = (globalThis as { scheduler?: SchedulerLike }).scheduler;
  if (scheduler && typeof scheduler.yield === 'function') {
    return scheduler.yield();
  }

  return new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });
}

/**
 * Create a deadline-based yield controller that only yields when elapsed work
 * since the last yield meets or exceeds `deadlineMs` (default 50ms).
 * Optionally aborts immediately when `signal` is aborted.
 */
export function createYieldController(
  deadlineMs: number = DEFAULT_LONG_TASK_DEADLINE_MS,
  signal?: AbortSignal,
): () => Promise<boolean> {
  let lastYield = getNow();

  return async function yieldIfNeeded(): Promise<boolean> {
    throwIfAborted(signal);
    if (getNow() - lastYield < deadlineMs) {
      return false;
    }

    await yieldToMain();
    throwIfAborted(signal);
    lastYield = getNow();
    return true;
  };
}
