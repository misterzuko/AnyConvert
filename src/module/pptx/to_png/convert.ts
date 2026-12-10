import { getBaseFileName } from '../../pdf/shared/downloadUtils';
import { throwIfAborted } from '../../shared/yieldToMain';
import type { ConversionResult, ProgressCallback } from '../../types';
import { parsePptxFile } from '../shared/pptxParser';
import { renderPptxSlidesToImages } from '../shared/pptxRenderer';

export interface PptxToPngOptions {
  /** Render resolution multiplier (1 = 96 DPI, 1.5 = 144 DPI, 2 = 192 DPI, 3 = 288 DPI). */
  scale?: number;
  /** Keep transparent canvas background when slide has no explicit fill. */
  transparentBackground?: boolean;
}

export async function convertPptxToPng(
  file: File,
  options: PptxToPngOptions = {},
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
        mimeType: 'image/png',
        extension: 'png',
        scale: options.scale ?? 2,
        transparentBackground: options.transparentBackground ?? false,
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
      zipFileName: `${getBaseFileName(file.name)}_png.zip`,
    };
  } finally {
    presentation.cleanup?.();
  }
}
