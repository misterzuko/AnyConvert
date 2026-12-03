import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createYieldController,
  DEFAULT_LONG_TASK_DEADLINE_MS,
  yieldToMain,
} from './yieldToMain';

describe('yieldToMain & createYieldController', () => {
  const originalDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'scheduler',
  );

  afterEach(() => {
    if (originalDescriptor) {
      Object.defineProperty(globalThis, 'scheduler', originalDescriptor);
    } else {
      delete (globalThis as { scheduler?: unknown }).scheduler;
    }
    vi.restoreAllMocks();
  });

  it('uses globalThis.scheduler.yield when available', async () => {
    const yieldMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(globalThis, 'scheduler', {
      configurable: true,
      writable: true,
      value: { yield: yieldMock },
    });

    await yieldToMain();
    expect(yieldMock).toHaveBeenCalledTimes(1);
  });

  it('falls back to setTimeout when scheduler.yield is unavailable', async () => {
    Object.defineProperty(globalThis, 'scheduler', {
      configurable: true,
      writable: true,
      value: {},
    });

    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');
    await yieldToMain();
    expect(setTimeoutSpy).toHaveBeenCalledWith(expect.any(Function), 0);
  });

  it('yields only when elapsed time reaches the 50ms deadline', async () => {
    const yieldMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(globalThis, 'scheduler', {
      configurable: true,
      writable: true,
      value: { yield: yieldMock },
    });

    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);

    const yieldIfNeeded = createYieldController(DEFAULT_LONG_TASK_DEADLINE_MS);

    now = 1020;
    expect(await yieldIfNeeded()).toBe(false);
    expect(yieldMock).not.toHaveBeenCalled();

    now = 1049;
    expect(await yieldIfNeeded()).toBe(false);
    expect(yieldMock).not.toHaveBeenCalled();

    now = 1050;
    expect(await yieldIfNeeded()).toBe(true);
    expect(yieldMock).toHaveBeenCalledTimes(1);

    // Timer resets after yielding
    now = 1080;
    expect(await yieldIfNeeded()).toBe(false);
    expect(yieldMock).toHaveBeenCalledTimes(1);

    now = 1110;
    expect(await yieldIfNeeded()).toBe(true);
    expect(yieldMock).toHaveBeenCalledTimes(2);
  });
});
