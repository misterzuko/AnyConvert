import { ConverterError } from '../types';

/** Maximum archive size accepted for in-browser conversion (200 MB). */
export const MAX_ARCHIVE_FILE_BYTES = 200 * 1024 * 1024;

/** Maximum media (MP3/MP4) size accepted for in-browser conversion (250 MB). */
export const MAX_MEDIA_FILE_BYTES = 250 * 1024 * 1024;

/** Maximum decoded audio duration accepted for in-browser PCM encoding (30 minutes). */
export const MAX_MEDIA_DURATION_SECONDS = 30 * 60;

/** Maximum document (PDF/DOCX) size accepted for in-browser conversion (100 MB). */
export const MAX_DOCUMENT_FILE_BYTES = 100 * 1024 * 1024;

/** Maximum raster/vector image size accepted for in-browser conversion (50 MB). */
export const MAX_IMAGE_FILE_BYTES = 50 * 1024 * 1024;

/**
 * Validate that a file does not exceed the safe browser memory budget.
 */
export function assertFileSizeLimit(file: File, maxBytes: number): void {
  if (file.size > maxBytes) {
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    throw new ConverterError(
      'FILE_TOO_LARGE',
      `File exceeds the ${maxMb} MB browser processing limit`,
    );
  }
}

/**
 * Validate that decoded media duration does not exceed the safe PCM memory budget.
 */
export function assertMediaDurationLimit(
  durationSeconds: number,
  maxSeconds: number = MAX_MEDIA_DURATION_SECONDS,
): void {
  if (Number.isFinite(durationSeconds) && durationSeconds > maxSeconds) {
    const maxMins = Math.round(maxSeconds / 60);
    throw new ConverterError(
      'DURATION_TOO_LONG',
      `Media exceeds the ${maxMins}-minute browser processing limit`,
    );
  }
}
