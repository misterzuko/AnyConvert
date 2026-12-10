import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import JSZip from 'jszip';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { I18nProvider } from '../../i18n/useI18n';
import { readBlobAsArrayBuffer } from '../shared/fileReaderUtils';
import {
  rarToTarModule,
  rarToZipModule,
  tarToRarModule,
  zipToRarModule,
} from './index';
import {
  convertMultipleArchives,
  convertRarToTar,
  convertRarToZip,
  convertTarToRar,
  convertZipToRar,
  isLikelyRarFile,
} from './shared/archiveConverter';
import {
  buildRar5Bytes,
  crc32,
  encodeVint,
  sanitizeArchiveEntryPath,
} from './shared/rarCodec';
import { extractRarEntries } from './shared/rarExtractor';
import { buildTarBytes, parseTarEntries } from './shared/tarCodec';

async function createSampleZip(
  entries: Record<string, string | Uint8Array>,
  name = 'bundle.zip',
): Promise<File> {
  const zip = new JSZip();
  for (const [path, content] of Object.entries(entries)) {
    zip.file(path, content);
  }
  const bytes = await zip.generateAsync({ type: 'uint8array' });
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new File([copy.buffer], name, { type: 'application/zip' });
}

describe('RAR archive converters (RAR <-> ZIP, RAR <-> TAR)', () => {
  const originalFetch = globalThis.fetch;

  beforeAll(async () => {
    const wasmPath = resolve(
      process.cwd(),
      'node_modules/node-unrar-js/esm/js/unrar.wasm',
    );
    const wasmBytes = await readFile(wasmPath);
    const wasmBuf = wasmBytes.buffer.slice(
      wasmBytes.byteOffset,
      wasmBytes.byteOffset + wasmBytes.byteLength,
    );
    vi.stubGlobal(
      'fetch',
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url.includes('unrar.wasm')) {
          return new Response(wasmBuf, {
            status: 200,
            headers: { 'Content-Type': 'application/wasm' },
          });
        }
        return originalFetch(input, init);
      },
    );
  });

  afterAll(() => {
    vi.stubGlobal('fetch', originalFetch);
  });

  it('validates RAR files and exposes module metadata', () => {
    expect(rarToZipModule.id).toBe('rar-to-zip');
    expect(rarToZipModule.sourceFormat).toBe('rar');
    expect(rarToZipModule.targetFormat).toBe('zip');

    expect(rarToTarModule.id).toBe('rar-to-tar');
    expect(rarToTarModule.sourceFormat).toBe('rar');
    expect(rarToTarModule.targetFormat).toBe('tar');

    expect(zipToRarModule.id).toBe('zip-to-rar');
    expect(zipToRarModule.sourceFormat).toBe('zip');
    expect(zipToRarModule.targetFormat).toBe('rar');

    expect(tarToRarModule.id).toBe('tar-to-rar');
    expect(tarToRarModule.sourceFormat).toBe('tar');
    expect(tarToRarModule.targetFormat).toBe('rar');

    expect(
      isLikelyRarFile(new File(['x'], 'bundle.rar', { type: '' })),
    ).toBe(true);
    expect(
      isLikelyRarFile(new File(['x'], 'bundle.zip', { type: 'application/zip' })),
    ).toBe(false);
  });

  it('computes IEEE 802.3 CRC-32 accurately with Slicing-by-8 across all alignments', () => {
    expect(crc32(new Uint8Array(0))).toBe(0);
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    expect(crc32(new TextEncoder().encode('a'))).toBe(0xe8b7be43);
    expect(crc32(new TextEncoder().encode('abcdefgh'))).toBe(0xaeef2a50);
    expect(crc32(new TextEncoder().encode('abcdefghijklmnop'))).toBe(0x943ac093);

    expect(Array.from(encodeVint(0))).toEqual([0]);
    expect(Array.from(encodeVint(127))).toEqual([127]);
    expect(Array.from(encodeVint(128))).toEqual([0x80, 0x01]);
    expect(Array.from(encodeVint(16384))).toEqual([0x80, 0x80, 0x01]);
  });

  it('sanitizes Zip-Slip / Tar-Slip traversal paths safely', () => {
    expect(sanitizeArchiveEntryPath('../../etc/passwd')).toBe('etc/passwd');
    expect(sanitizeArchiveEntryPath('/abs/path\\nested\\file.txt')).toBe(
      'abs/path/nested/file.txt',
    );
    expect(sanitizeArchiveEntryPath('a/b/../c/./d.txt')).toBe('a/c/d.txt');
    expect(sanitizeArchiveEntryPath('./')).toBe('');
  });

  it('builds spec-compliant RAR 5.0 archives verified by official UnRAR (node-unrar-js)', async () => {
    const binaryPayload = new Uint8Array(1024);
    for (let i = 0; i < binaryPayload.length; i++) {
      binaryPayload[i] = (i * 31) & 0xff;
    }
    const rarBytes = await buildRar5Bytes([
      { name: 'docs/', data: new Uint8Array(0), isDirectory: true, mtimeSeconds: 1700000000 },
      {
        name: 'docs/hello-世界.txt',
        data: new TextEncoder().encode('Halo Dunia RAR5!'),
        isDirectory: false,
        mtimeSeconds: 1700000100,
      },
      {
        name: 'empty.txt',
        data: new Uint8Array(0),
        isDirectory: false,
      },
      {
        name: 'bin/data.bin',
        data: binaryPayload,
        isDirectory: false,
      },
    ]);

    // Check RAR 5.0 8-byte signature
    expect(Array.from(rarBytes.subarray(0, 8))).toEqual([
      0x52, 0x61, 0x72, 0x21, 0x1a, 0x07, 0x01, 0x00,
    ]);

    const extracted = await extractRarEntries(rarBytes.buffer as ArrayBuffer);
    const byName = new Map(extracted.map((e) => [e.name, e]));

    expect(byName.get('docs')?.isDirectory).toBe(true);
    expect(
      new TextDecoder().decode(byName.get('docs/hello-世界.txt')?.data),
    ).toBe('Halo Dunia RAR5!');
    expect(byName.get('empty.txt')?.data.length).toBe(0);
    expect(Array.from(byName.get('bin/data.bin')?.data ?? [])).toEqual(
      Array.from(binaryPayload),
    );
  });

  it('converts ZIP to RAR and round-trips back via RAR to ZIP', async () => {
    const zipFile = await createSampleZip(
      {
        'readme.txt': 'ZIP to RAR works locally!',
        'nested/notes.md': '# Title\n\nContent',
      },
      'project.zip',
    );

    const rarResult = await convertZipToRar(zipFile);
    expect(rarResult.artifacts).toHaveLength(1);
    expect(rarResult.artifacts[0].fileName).toBe('project.rar');
    expect(rarResult.artifacts[0].mimeType).toBe('application/vnd.rar');

    const rarBuffer = await readBlobAsArrayBuffer(rarResult.artifacts[0].blob);
    const rarFile = new File([rarBuffer], 'project.rar', {
      type: 'application/vnd.rar',
    });

    const roundTripZipResult = await convertRarToZip(rarFile);
    const roundTripZip = await JSZip.loadAsync(
      await readBlobAsArrayBuffer(roundTripZipResult.artifacts[0].blob),
    );
    expect(await roundTripZip.file('readme.txt')?.async('string')).toBe(
      'ZIP to RAR works locally!',
    );
    expect(await roundTripZip.file('nested/notes.md')?.async('string')).toBe(
      '# Title\n\nContent',
    );
  });

  it('converts TAR (including long paths) to RAR and round-trips back via RAR to TAR', async () => {
    const longPath =
      'deep/directory/structure/with/a/very/long/path/segment/exceeding/one/hundred/characters/archive-entry.txt';
    const tarBytes = await buildTarBytes([
      {
        name: 'alpha.txt',
        data: new TextEncoder().encode('alpha payload'),
        isDirectory: false,
      },
      {
        name: longPath,
        data: new TextEncoder().encode('long path payload'),
        isDirectory: false,
      },
    ]);
    const tarCopy = new Uint8Array(tarBytes.byteLength);
    tarCopy.set(tarBytes);
    const tarFile = new File([tarCopy.buffer], 'bundle.tar', {
      type: 'application/x-tar',
    });

    const rarResult = await convertTarToRar(tarFile);
    expect(rarResult.artifacts).toHaveLength(1);
    expect(rarResult.artifacts[0].fileName).toBe('bundle.rar');
    expect(rarResult.artifacts[0].mimeType).toBe('application/vnd.rar');

    const rarBuffer = await readBlobAsArrayBuffer(rarResult.artifacts[0].blob);
    const rarFile = new File([rarBuffer], 'bundle.rar', {
      type: 'application/vnd.rar',
    });

    const tarRoundTrip = await convertRarToTar(rarFile);
    const parsedTar = await parseTarEntries(
      new Uint8Array(await readBlobAsArrayBuffer(tarRoundTrip.artifacts[0].blob)),
    );
    const byName = new Map(parsedTar.map((e) => [e.name, e]));
    expect(new TextDecoder().decode(byName.get('alpha.txt')?.data)).toBe(
      'alpha payload',
    );
    expect(new TextDecoder().decode(byName.get(longPath)?.data)).toBe(
      'long path payload',
    );
  });

  it('merges multiple ZIP archives into a single RAR with deduplicated paths', async () => {
    const zipA = await createSampleZip({ 'dup.txt': 'first' }, 'one.zip');
    const zipB = await createSampleZip({ 'dup.txt': 'second' }, 'two.zip');

    const merged = await convertMultipleArchives([zipA, zipB], 'zip', 'rar', {
      merge: true,
    });
    expect(merged.artifacts).toHaveLength(1);
    expect(merged.artifacts[0].fileName).toBe('one.rar');

    const rarBuffer = await readBlobAsArrayBuffer(merged.artifacts[0].blob);
    const entries = await extractRarEntries(rarBuffer);
    const byName = new Map(entries.map((e) => [e.name, e]));
    expect(new TextDecoder().decode(byName.get('dup.txt')?.data)).toBe('first');
    expect(new TextDecoder().decode(byName.get('dup (2).txt')?.data)).toBe(
      'second',
    );
  });

  it('rejects empty or invalid RAR/ZIP/TAR inputs cleanly', async () => {
    const emptyRar = new File([], 'empty.rar', {
      type: 'application/vnd.rar',
    });
    await expect(convertRarToZip(emptyRar)).rejects.toThrow();

    const wrongType = new File(['abc'], 'wrong.txt', { type: 'text/plain' });
    await expect(convertRarToTar(wrongType)).rejects.toMatchObject({
      code: 'INVALID_FILE_TYPE',
    });
    await expect(convertZipToRar(wrongType)).rejects.toMatchObject({
      code: 'INVALID_FILE_TYPE',
    });
    await expect(convertTarToRar(wrongType)).rejects.toMatchObject({
      code: 'INVALID_FILE_TYPE',
    });

    const emptyZip = new File([], 'empty.zip', { type: 'application/zip' });
    await expect(convertZipToRar(emptyZip)).rejects.toMatchObject({
      code: 'EMPTY_FILE',
    });
  });

  it('renders ZIP to RAR and TAR to RAR views, shows localized Store notice, and completes conversion', async () => {
    const zipFile = await createSampleZip({ 'hello.txt': 'hi' }, 'ui.zip');
    const ZipToRarView = zipToRarModule.View;
    const { unmount } = render(
      <I18nProvider initialLocale="en">
        <ZipToRarView onClose={() => {}} />
      </I18nProvider>,
    );

    fireEvent.change(screen.getByTestId('converter-file-input'), {
      target: { files: [zipFile] },
    });
    expect(screen.getByText(/RAR 5\.0 \(Store\)/i)).toBeTruthy();
    fireEvent.click(screen.getByTestId('convert-action-button'));

    await waitFor(() => {
      expect(screen.getByTestId('converter-result')).toBeTruthy();
    });
    expect(screen.getByText('ui.rar')).toBeTruthy();
    unmount();

    const tarBytes = await buildTarBytes([
      {
        name: 'data.txt',
        data: new TextEncoder().encode('hello tar'),
        isDirectory: false,
      },
    ]);
    const tarCopy = new Uint8Array(tarBytes.byteLength);
    tarCopy.set(tarBytes);
    const tarFile = new File([tarCopy.buffer], 'ui.tar', {
      type: 'application/x-tar',
    });

    const TarToRarView = tarToRarModule.View;
    render(
      <I18nProvider initialLocale="id">
        <TarToRarView onClose={() => {}} />
      </I18nProvider>,
    );

    fireEvent.change(screen.getByTestId('converter-file-input'), {
      target: { files: [tarFile] },
    });
    expect(screen.getByText(/RAR 5\.0 \(Store\)/i)).toBeTruthy();
    fireEvent.click(screen.getByTestId('convert-action-button'));

    await waitFor(() => {
      expect(screen.getByTestId('converter-result')).toBeTruthy();
    });
    expect(screen.getByText('ui.rar')).toBeTruthy();
  });

  it('renders RAR to ZIP and RAR to TAR views with optional password field', () => {
    const RarToZipView = rarToZipModule.View;
    const { unmount } = render(
      <I18nProvider initialLocale="en">
        <RarToZipView onClose={() => {}} />
      </I18nProvider>,
    );

    const rarFile = new File([new Uint8Array(12)], 'photos.rar', {
      type: 'application/vnd.rar',
    });
    fireEvent.change(screen.getByTestId('converter-file-input'), {
      target: { files: [rarFile] },
    });

    expect(screen.getByLabelText('Archive password (optional)')).toBeTruthy();
    expect(screen.getByTestId('convert-action-button').textContent).toContain(
      'Convert to ZIP',
    );
    unmount();

    const RarToTarView = rarToTarModule.View;
    render(
      <I18nProvider initialLocale="id">
        <RarToTarView onClose={() => {}} />
      </I18nProvider>,
    );
    fireEvent.change(screen.getByTestId('converter-file-input'), {
      target: { files: [rarFile] },
    });
    expect(screen.getByLabelText('Kata sandi arsip (opsional)')).toBeTruthy();
    expect(screen.getByTestId('convert-action-button').textContent).toContain(
      'Konversi ke TAR',
    );
  });
});
