import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { I18nProvider } from '../../i18n/useI18n';
import { readBlobAsArrayBuffer } from '../shared/fileReaderUtils';
import { tarToZipModule, zipToTarModule } from './index';
import { convertTarToZip, convertZipToTar } from './shared/archiveConverter';
import { buildTarBytes, parseTarEntries } from './shared/tarCodec';

async function createSampleZipFile(name = 'bundle.zip'): Promise<File> {
  const zip = new JSZip();
  zip.file('hello.txt', 'Hello AnyConvert Archive!');
  zip.file('nested/readme.md', '# Archive Test\n\nLocal conversion.');
  const bytes = await zip.generateAsync({ type: 'uint8array' });
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new File([copy.buffer], name, { type: 'application/zip' });
}

describe('Archive converters (ZIP <-> TAR)', () => {
  it('converts ZIP to TAR and back to ZIP preserving nested files and contents', async () => {
    const zipFile = await createSampleZipFile('project.zip');
    const tarResult = await convertZipToTar(zipFile);

    expect(tarResult.artifacts).toHaveLength(1);
    expect(tarResult.artifacts[0].fileName).toBe('project.tar');
    expect(tarResult.artifacts[0].mimeType).toBe('application/x-tar');

    const tarBytes = new Uint8Array(
      await readBlobAsArrayBuffer(tarResult.artifacts[0].blob),
    );
    const parsedEntries = await parseTarEntries(tarBytes);
    const fileNames = parsedEntries.map((e) => e.name);
    expect(fileNames).toContain('hello.txt');
    expect(fileNames).toContain('nested/readme.md');

    const tarFile = new File([tarBytes.buffer], 'project.tar', {
      type: 'application/x-tar',
    });
    const zipResult = await convertTarToZip(tarFile);

    expect(zipResult.artifacts).toHaveLength(1);
    expect(zipResult.artifacts[0].fileName).toBe('project.zip');
    expect(zipResult.artifacts[0].mimeType).toBe('application/zip');

    const roundTripZip = await JSZip.loadAsync(
      await readBlobAsArrayBuffer(zipResult.artifacts[0].blob),
    );
    expect(await roundTripZip.file('hello.txt')?.async('string')).toBe(
      'Hello AnyConvert Archive!',
    );
    expect(await roundTripZip.file('nested/readme.md')?.async('string')).toBe(
      '# Archive Test\n\nLocal conversion.',
    );
  });

  it('supports long paths in TAR codec via GNU LongLink', async () => {
    const longPath =
      'very/deeply/nested/directory/structure/with/a/super/long/path/segment/exceeding/one/hundred/characters/example.txt';
    const data = new TextEncoder().encode('long path content');
    const tarBytes = await buildTarBytes([
      { name: longPath, data, isDirectory: false },
    ]);
    const parsed = await parseTarEntries(tarBytes);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].name).toBe(longPath);
    expect(new TextDecoder().decode(parsed[0].data)).toBe('long path content');
  });

  it('rejects invalid extensions and empty files cleanly', async () => {
    const badFile = new File(['abc'], 'notes.txt', { type: 'text/plain' });
    await expect(convertZipToTar(badFile)).rejects.toMatchObject({
      code: 'INVALID_FILE_TYPE',
    });
    await expect(convertTarToZip(badFile)).rejects.toMatchObject({
      code: 'INVALID_FILE_TYPE',
    });

    const emptyZip = new File([], 'empty.zip', { type: 'application/zip' });
    await expect(convertZipToTar(emptyZip)).rejects.toMatchObject({
      code: 'EMPTY_FILE',
    });
  });

  it('renders ZIP to TAR and TAR to ZIP views and completes conversion in UI', async () => {
    const zipFile = await createSampleZipFile('ui-sample.zip');
    const ZipToTarView = zipToTarModule.View;
    const { unmount } = render(
      <I18nProvider>
        <ZipToTarView onClose={() => {}} />
      </I18nProvider>,
    );

    const zipInput = screen.getByTestId(
      'converter-file-input',
    ) as HTMLInputElement;
    fireEvent.change(zipInput, { target: { files: [zipFile] } });
    fireEvent.click(screen.getByTestId('convert-action-button'));

    await waitFor(() => {
      expect(screen.getByTestId('converter-result')).toBeTruthy();
    });
    expect(screen.getByText('ui-sample.tar')).toBeTruthy();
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
    const tarFile = new File([tarCopy.buffer], 'ui-sample.tar', {
      type: 'application/x-tar',
    });

    const TarToZipView = tarToZipModule.View;
    render(
      <I18nProvider>
        <TarToZipView onClose={() => {}} />
      </I18nProvider>,
    );

    const tarInput = screen.getByTestId(
      'converter-file-input',
    ) as HTMLInputElement;
    fireEvent.change(tarInput, { target: { files: [tarFile] } });
    fireEvent.click(screen.getByTestId('convert-action-button'));

    await waitFor(() => {
      expect(screen.getByTestId('converter-result')).toBeTruthy();
    });
    expect(screen.getByText('ui-sample.zip')).toBeTruthy();
  });

  it('uses ZIP STORE (method 0) for pre-compressed formats and DEFLATE (method 8) for text', async () => {
    const { bundleBuffersToZipBuffer, shouldStoreInZip } = await import(
      './shared/archiveCore'
    );
    expect(shouldStoreInZip('page-01.jpg')).toBe(true);
    expect(shouldStoreInZip('photo.PNG')).toBe(true);
    expect(shouldStoreInZip('doc.pdf')).toBe(true);
    expect(shouldStoreInZip('notes.txt')).toBe(false);
    expect(shouldStoreInZip('data.csv')).toBe(false);

    const jpgBytes = new Uint8Array(2048).fill(0xab);
    const txtBytes = new TextEncoder().encode('hello world '.repeat(200));
    const zipBuf = await bundleBuffersToZipBuffer([
      { fileName: 'page-01.jpg', buffer: jpgBytes.buffer },
      { fileName: 'notes.txt', buffer: txtBytes.buffer },
    ]);

    // Inspect local file header compression method (bytes +8..+9 of each PK\x03\x04 header)
    const view = new DataView(zipBuf);
    const bytes = new Uint8Array(zipBuf);
    const methods: Record<string, number> = {};
    for (let i = 0; i < bytes.length - 30; i++) {
      if (
        bytes[i] === 0x50 &&
        bytes[i + 1] === 0x4b &&
        bytes[i + 2] === 0x03 &&
        bytes[i + 3] === 0x04
      ) {
        const method = view.getUint16(i + 8, true);
        const nameLen = view.getUint16(i + 26, true);
        const name = new TextDecoder().decode(bytes.subarray(i + 30, i + 30 + nameLen));
        methods[name] = method;
      }
    }

    expect(methods['page-01.jpg']).toBe(0); // STORE
    expect(methods['notes.txt']).toBe(8); // DEFLATE

    const roundTrip = await JSZip.loadAsync(zipBuf);
    expect(await roundTrip.file('notes.txt')?.async('string')).toBe(
      'hello world '.repeat(200),
    );
  });

  it('merges multiple ZIP archives into a single TAR with deduplicated paths', async () => {
    const { convertMultipleArchives } = await import('./shared/archiveConverter');
    const zipA = await createSampleZipFile('a.zip');
    const zipB = await createSampleZipFile('b.zip');

    const merged = await convertMultipleArchives([zipA, zipB], 'zip', 'tar', {
      merge: true,
    });
    expect(merged.artifacts).toHaveLength(1);
    expect(merged.artifacts[0].fileName).toBe('a.tar');

    const tarBytes = new Uint8Array(
      await readBlobAsArrayBuffer(merged.artifacts[0].blob),
    );
    const entries = await parseTarEntries(tarBytes);
    const names = entries.map((e) => e.name);
    expect(names).toContain('hello.txt');
    expect(names).toContain('hello (2).txt');
    expect(names).toContain('nested/readme.md');
    expect(names).toContain('nested/readme (2).md');
  });
});
