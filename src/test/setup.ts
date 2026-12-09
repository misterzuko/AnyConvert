import { options } from 'preact';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/preact';

// Prevent Preact's 100ms RAF_TIMEOUT from calling cancelAnimationFrame after jsdom teardown
options.requestAnimationFrame = (callback) => {
  queueMicrotask(callback);
};

afterEach(() => {
  cleanup();
});
