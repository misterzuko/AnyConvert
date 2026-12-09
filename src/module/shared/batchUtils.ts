import { PDFDocument } from 'pdf-lib';
import { getBaseFileName } from '../pdf/shared/downloadUtils';
import {
  ConverterError,
  type ConversionResult,
  type ConvertedArtifact,
  type ProgressCallback,
} from '../types';
import {
  readBlobAsArrayBuffer,
  readBlobAsText,
} from './fileReaderUtils';
import { throwIfAborted, yieldToMain } from './yieldToMain';

/**
 * Ensure every artifact in a batch has a unique `fileName` so preview maps,
 * list keys, and ZIP entries never collide or overwrite one another.
 */
export function deduplicateArtifacts(
  artifacts: readonly ConvertedArtifact[],
): ConvertedArtifact[] {
  const seen = new Map<string, number>();
  return artifacts.map((artifact) => {
    const key = artifact.fileName.toLowerCase();
    const count = seen.get(key) ?? 0;
    seen.set(key, count + 1);
    if (count === 0) {
      return artifact;
    }

    const dotIdx = artifact.fileName.lastIndexOf('.');
    const stem =
      dotIdx > 0 ? artifact.fileName.slice(0, dotIdx) : artifact.fileName;
    const ext = dotIdx > 0 ? artifact.fileName.slice(dotIdx) : '';
    let candidate = `${stem} (${count + 1})${ext}`;
    while (seen.has(candidate.toLowerCase())) {
      const next = (seen.get(key) ?? 1) + 1;
      seen.set(key, next);
      candidate = `${stem} (${next})${ext}`;
    }
    seen.set(candidate.toLowerCase(), 1);
    return { ...artifact, fileName: candidate };
  });
}

/**
 * Validate that the total size of a batch does not exceed a browser safety cap.
 */
export function assertTotalBatchSizeLimit(
  files: readonly File[],
  maxBytes: number,
): void {
  const totalBytes = files.reduce((sum, f) => sum + f.size, 0);
  if (totalBytes > maxBytes) {
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    throw new ConverterError(
      'FILE_TOO_LARGE',
      `Selected files exceed the ${maxMb} MB browser processing limit`,
    );
  }
}

/**
 * Execute a single-file converter sequentially across one or more files,
 * aggregating artifacts, counts, and progress cleanly.
 */
export async function runSequentialBatch(
  files: readonly File[],
  targetFormat: string,
  convertOne: (
    file: File,
    onProgress?: ProgressCallback,
    signal?: AbortSignal,
  ) => Promise<ConversionResult>,
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  if (files.length === 0) {
    throw new ConverterError('EMPTY_FILE', 'No files provided');
  }
  if (files.length === 1) {
    return convertOne(files[0], onProgress, signal);
  }

  const total = files.length;
  const allArtifacts: ConvertedArtifact[] = [];
  let totalPages = 0;
  let totalWords = 0;
  let hasWordCount = false;
  let totalBlocks = 0;
  let hasBlockCount = false;
  let anyHasText = false;
  let sawHasTextFlag = false;

  for (let i = 0; i < total; i++) {
    throwIfAborted(signal);
    const file = files[i];
    const sliceStart = Math.round((i / total) * 88) + 5;
    const sliceSpan = Math.max(1, Math.round((1 / total) * 88));

    onProgress?.({
      phase: 'processing',
      current: i + 1,
      total,
      percent: sliceStart,
    });

    const singleResult = await convertOne(
      file,
      (inner) => {
        const innerPct = Math.min(100, Math.max(0, inner.percent));
        const percent = Math.min(
          95,
          sliceStart + Math.round((innerPct / 100) * sliceSpan),
        );
        onProgress?.({
          phase: inner.phase === 'loading' && i === 0 ? 'loading' : 'processing',
          current: i + 1,
          total,
          percent,
        });
      },
      signal,
    );

    allArtifacts.push(...singleResult.artifacts);
    totalPages += singleResult.pageCount;
    if (typeof singleResult.wordCount === 'number') {
      totalWords += singleResult.wordCount;
      hasWordCount = true;
    }
    if (typeof singleResult.blockCount === 'number') {
      totalBlocks += singleResult.blockCount;
      hasBlockCount = true;
    }
    if (typeof singleResult.hasText === 'boolean') {
      sawHasTextFlag = true;
      if (singleResult.hasText) {
        anyHasText = true;
      }
    }

    if (i < total - 1) {
      await yieldToMain();
    }
  }

  const deduped = deduplicateArtifacts(allArtifacts);
  const firstBase = getBaseFileName(files[0].name);

  onProgress?.({
    phase: 'finalizing',
    current: total,
    total,
    percent: 100,
  });

  return {
    artifacts: deduped,
    pageCount: totalPages,
    ...(hasWordCount ? { wordCount: totalWords } : {}),
    ...(hasBlockCount ? { blockCount: totalBlocks } : {}),
    ...(sawHasTextFlag ? { hasText: anyHasText } : {}),
    zipFileName: `${firstBase}_batch_${targetFormat}.zip`,
  };
}

/**
 * Merge multiple PDF artifacts into a single PDF ConvertedArtifact using `pdf-lib`.
 */
export async function mergePdfArtifacts(
  artifacts: readonly ConvertedArtifact[],
  outputFileName: string,
  signal?: AbortSignal,
): Promise<{ artifact: ConvertedArtifact; pageCount: number }> {
  const mergedPdf = await PDFDocument.create();

  for (const artifact of artifacts) {
    throwIfAborted(signal);
    const buffer = await readBlobAsArrayBuffer(artifact.blob);
    const srcPdf = await PDFDocument.load(buffer);
    const pageIndices = srcPdf.getPageIndices();
    const copiedPages = await mergedPdf.copyPages(srcPdf, pageIndices);
    for (const page of copiedPages) {
      mergedPdf.addPage(page);
    }
  }

  throwIfAborted(signal);
  const bytes = await mergedPdf.save();
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);

  return {
    artifact: {
      fileName: outputFileName,
      mimeType: 'application/pdf',
      blob: new Blob([copy.buffer], { type: 'application/pdf' }),
    },
    pageCount: mergedPdf.getPageCount(),
  };
}

/**
 * Convert one or more files into PDFs sequentially and either merge all pages
 * into a single PDF (when `merge` is true) or return individual PDF artifacts.
 */
export async function convertFilesToPdfWithMerge(
  files: readonly File[],
  merge: boolean,
  convertOne: (
    file: File,
    onProgress?: ProgressCallback,
    signal?: AbortSignal,
  ) => Promise<ConversionResult>,
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  const batch = await runSequentialBatch(
    files,
    'pdf',
    convertOne,
    onProgress,
    signal,
  );

  if (!merge || files.length === 1 || batch.artifacts.length <= 1) {
    return batch;
  }

  const outputName = `${getBaseFileName(files[0].name)}.pdf`;
  const merged = await mergePdfArtifacts(batch.artifacts, outputName, signal);

  return {
    artifacts: [merged.artifact],
    pageCount: merged.pageCount,
    ...(typeof batch.wordCount === 'number'
      ? { wordCount: batch.wordCount }
      : {}),
    ...(typeof batch.blockCount === 'number'
      ? { blockCount: batch.blockCount }
      : {}),
  };
}

/**
 * Convert one or more files into text/markdown sequentially and either merge
 * their `previewText` into one file (default) or keep separate artifacts.
 */
export async function convertFilesToTextWithMerge(
  files: readonly File[],
  targetExtension: 'txt' | 'md',
  mimeType: string,
  merge: boolean,
  separator: string,
  convertOne: (
    file: File,
    onProgress?: ProgressCallback,
    signal?: AbortSignal,
  ) => Promise<ConversionResult>,
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  const batch = await runSequentialBatch(
    files,
    targetExtension,
    convertOne,
    onProgress,
    signal,
  );

  if (!merge || files.length === 1) {
    return batch;
  }

  const parts: string[] = [];
  for (const artifact of batch.artifacts) {
    const text = await readBlobAsText(artifact.blob);
    if (text.trim()) {
      parts.push(text.trimEnd());
    }
  }
  const combined = parts.join(separator).trim();
  const outputText =
    targetExtension === 'md' && combined ? `${combined}\n` : combined;
  const outputName = `${getBaseFileName(files[0].name)}.${targetExtension}`;

  return {
    artifacts: [
      {
        fileName: outputName,
        mimeType,
        blob: new Blob([outputText], { type: mimeType }),
      },
    ],
    pageCount: batch.pageCount,
    previewText: combined,
    ...(typeof batch.wordCount === 'number'
      ? { wordCount: batch.wordCount }
      : {}),
    ...(typeof batch.blockCount === 'number'
      ? { blockCount: batch.blockCount }
      : {}),
    ...(typeof batch.hasText === 'boolean' ? { hasText: batch.hasText } : {}),
  };
}
