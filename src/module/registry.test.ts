import { beforeEach, describe, expect, it } from 'vitest';
import type { ConverterToolId } from '../i18n/types';
import {
  clearConverterModuleCache,
  getCachedConverterModule,
  getRegisteredConverterIds,
  hasConverterModule,
  loadConverterModule,
} from './registry';

describe('lazy converter module registry', () => {
  beforeEach(() => {
    clearConverterModuleCache();
  });

  it('registers all 88 converter tools without eagerly populating the module cache', () => {
    const ids = getRegisteredConverterIds();
    expect(ids).toHaveLength(88);
    for (const id of ids) {
      expect(hasConverterModule(id)).toBe(true);
      expect(getCachedConverterModule(id)).toBeNull();
    }
  });

  it('loads a converter module asynchronously, deduplicates concurrent calls, and caches the result', async () => {
    expect(getCachedConverterModule('md-to-txt')).toBeNull();

    const p1 = loadConverterModule('md-to-txt');
    const p2 = loadConverterModule('md-to-txt');
    expect(p1).toBe(p2);

    const mod = await p1;
    expect(mod).not.toBeNull();
    expect(mod?.id).toBe('md-to-txt');
    expect(getCachedConverterModule('md-to-txt')).toBe(mod);

    const cachedAgain = await loadConverterModule('md-to-txt');
    expect(cachedAgain).toBe(mod);
  });

  it('returns null for unregistered converter IDs', async () => {
    const unknownId = 'unknown-format-tool' as ConverterToolId;
    expect(hasConverterModule(unknownId)).toBe(false);
    expect(getCachedConverterModule(unknownId)).toBeNull();
    expect(await loadConverterModule(unknownId)).toBeNull();
  });
});
