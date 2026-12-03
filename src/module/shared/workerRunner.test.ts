import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConverterError } from '../types';
import { runWorkerTask } from './workerRunner';

class MockWorker {
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  onmessageerror: ((event: MessageEvent) => void) | null = null;
  postMessage = vi.fn();
  terminate = vi.fn();

  emitMessage(data: unknown) {
    this.onmessage?.({ data } as MessageEvent);
  }
}

describe('runWorkerTask', () => {
  const originalWorker = globalThis.Worker;

  afterEach(() => {
    globalThis.Worker = originalWorker;
    vi.restoreAllMocks();
  });

  it('forwards progress, resolves result, and terminates worker on completion', async () => {
    const mockWorker = new MockWorker();
    globalThis.Worker = vi.fn() as unknown as typeof Worker;

    const progressEvents: number[] = [];
    const taskPromise = runWorkerTask<{ value: number }, string>({
      createWorker: () => mockWorker as unknown as Worker,
      payload: { value: 42 },
      onProgress: (p) => progressEvents.push(p.percent),
      fallback: async () => 'fallback',
    });

    mockWorker.emitMessage({
      type: 'progress',
      progress: { phase: 'processing', current: 1, total: 2, percent: 50 },
    });
    mockWorker.emitMessage({ type: 'result', payload: 'done-42' });

    await expect(taskPromise).resolves.toBe('done-42');
    expect(progressEvents).toEqual([50]);
    expect(mockWorker.terminate).toHaveBeenCalledTimes(1);
  });

  it('calls worker.terminate() immediately when AbortSignal aborts', async () => {
    const mockWorker = new MockWorker();
    globalThis.Worker = vi.fn() as unknown as typeof Worker;

    const controller = new AbortController();
    const taskPromise = runWorkerTask<string, string>({
      createWorker: () => mockWorker as unknown as Worker,
      payload: 'heavy-job',
      signal: controller.signal,
      fallback: async () => 'fallback',
    });

    controller.abort();

    await expect(taskPromise).rejects.toMatchObject({
      code: 'CANCELLED',
    });
    expect(mockWorker.terminate).toHaveBeenCalledTimes(1);

    // Late result arriving after termination is ignored cleanly
    mockWorker.emitMessage({ type: 'result', payload: 'stale' });
  });

  it('propagates worker error messages as ConverterError', async () => {
    const mockWorker = new MockWorker();
    globalThis.Worker = vi.fn() as unknown as typeof Worker;

    const taskPromise = runWorkerTask<string, string>({
      createWorker: () => mockWorker as unknown as Worker,
      payload: 'bad',
      fallback: async () => 'fallback',
    });

    mockWorker.emitMessage({
      type: 'error',
      code: 'EMPTY_FILE',
      message: 'Empty input',
    });

    await expect(taskPromise).rejects.toBeInstanceOf(ConverterError);
    await expect(taskPromise).rejects.toMatchObject({ code: 'EMPTY_FILE' });
    expect(mockWorker.terminate).toHaveBeenCalledTimes(1);
  });

  it('falls back to main-thread execution when Worker API is unavailable', async () => {
    // @ts-expect-error simulating environment without Worker
    globalThis.Worker = undefined;

    const fallback = vi.fn().mockResolvedValue('fallback-ok');
    const result = await runWorkerTask<string, string>({
      createWorker: () => {
        throw new Error('should not be called');
      },
      payload: 'data',
      fallback,
    });

    expect(result).toBe('fallback-ok');
    expect(fallback).toHaveBeenCalledTimes(1);
  });
});
