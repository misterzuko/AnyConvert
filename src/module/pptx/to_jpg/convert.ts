import { getBaseFileName } from '../../pdf/shared/downloadUtils';
import { throwIfAborted } from '../../shared/yieldToMain';
import type { ConversionResult, ProgressCallback } from '../../types';
import { parsePptxFile } from '../shared/pptxParser';
import { renderPptxSlidesToImages } from '../shared/pptxRenderer';

export interface PptxToJpgOptions {
  /** Render resolution multiplier (1 = 96 DPI, 1.5 = 144 DPI, 2 = 192 DPI, 3 = 288 DPI). */
  scale?: number;
  /** JPEG compression quality between 0.5 and 1.0 (default 0.92). */
  quality?: number;
}

export async function convertPptxToJpg(
  file: File,
  options: PptxToJpgOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 10 });
  const presentation = await parsePptxFile(file, signal);
  try {
    throwIfAborted(signal);

    const artifacts = await renderPptxSlidesToImages(
      presentation,
      file.name,
      {
        mimeType: 'image/jpeg',
        extension: 'jpg',
        scale: options.scale ?? 2,
        quality: options.quality ?? 0.92,
      },
      onProgress,
      signal,
    );
    throwIfAborted(signal);

    onProgress?.({
      phase: 'finalizing',
      current: presentation.slideCount,
      total: presentation.slideCount,
      percent: 100,
    });

    return {
      artifacts,
      pageCount: presentation.slideCount,
      zipFileName: `${getBaseFileName(file.name)}_jpg.zip`,
    };
  } finally {
    presentation.cleanup?.();
  }
}
