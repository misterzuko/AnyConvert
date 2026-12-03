import JSZip from 'jszip';
import { readBlobAsArrayBuffer } from '../../shared/fileReaderUtils';
import { runWorkerTask } from '../../shared/workerRunner';
import type { ConvertedArtifact } from '../../types';

/**
 * Strip extension and unsafe characters to build a clean output base filename.
 */
export function getBaseFileName(fileName: string): string {
  const withoutExt = fileName.replace(/\.[^.]+$/, '').trim();
  const sanitized = withoutExt.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim();
  return sanitized || 'document';
}

/**
 * Pad page numbers consistently for alphabetical sorting (e.g. 01, 02, ... 10).
 */
export function padPageNumber(pageNumber: number, totalPages: number): string {
  const digits = Math.max(2, String(totalPages).length);
  return String(pageNumber).padStart(digits, '0');
}

/**
 * Format byte sizes into human-readable labels.
 */
export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

/**
 * Trigger a local browser download for a Blob.
 */
export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1500);
}

/**
 * Bundle multiple converted artifacts into a single ZIP Blob (off-main-thread
 * via Web Worker when supported).
 */
export async function createZipFromArtifacts(
  artifacts: readonly ConvertedArtifact[],
): Promise<Blob> {
  if (typeof Worker !== 'undefined') {
    const items = await Promise.all(
      artifacts.map(async (artifact) => ({
        fileName: artifact.fileName,
        buffer: await readBlobAsArrayBuffer(artifact.blob),
      })),
    );
    const transfer = items.map((item) => item.buffer);
    const zipBuffer = await runWorkerTask<
      {
        kind: 'bundle-zip';
        items: { fileName: string; buffer: ArrayBuffer }[];
      },
      ArrayBuffer
    >({
      createWorker: () =>
        new Worker(new URL('../../archive/archive.worker.ts', import.meta.url), {
          type: 'module',
        }),
      payload: { kind: 'bundle-zip', items },
      transfer,
      fallback: async () => {
        const zip = new JSZip();
        for (const artifact of artifacts) {
          zip.file(artifact.fileName, artifact.blob);
        }
        return zip.generateAsync({
          type: 'arraybuffer',
          compression: 'DEFLATE',
          compressionOptions: { level: 6 },
        });
      },
    });
    return new Blob([zipBuffer], { type: 'application/zip' });
  }

  const zip = new JSZip();
  for (const artifact of artifacts) {
    zip.file(artifact.fileName, artifact.blob);
  }
  return zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}
