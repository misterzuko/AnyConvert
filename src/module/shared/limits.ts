import { ConverterError } from '../types';

/** Maximum archive size accepted for desktop in-browser conversion (200 MB). */
export const MAX_ARCHIVE_FILE_BYTES = 200 * 1024 * 1024;

/** Maximum media (MP3/MP4) size accepted for desktop in-browser conversion (250 MB). */
export const MAX_MEDIA_FILE_BYTES = 250 * 1024 * 1024;

/** Maximum decoded audio duration accepted for in-browser PCM encoding (30 minutes). */
export const MAX_MEDIA_DURATION_SECONDS = 30 * 60;

/** Maximum document (PDF/DOCX) size accepted for desktop in-browser conversion (100 MB). */
export const MAX_DOCUMENT_FILE_BYTES = 100 * 1024 * 1024;

/** Maximum raster/vector image size accepted for desktop in-browser conversion (50 MB). */
export const MAX_IMAGE_FILE_BYTES = 50 * 1024 * 1024;

/** Safer file-size budgets for memory-constrained mobile devices. */
export const MOBILE_MAX_ARCHIVE_FILE_BYTES = 80 * 1024 * 1024;
export const MOBILE_MAX_MEDIA_FILE_BYTES = 100 * 1024 * 1024;
export const MOBILE_MAX_DOCUMENT_FILE_BYTES = 40 * 1024 * 1024;
export const MOBILE_MAX_IMAGE_FILE_BYTES = 25 * 1024 * 1024;

export const MAX_PREVIEW_THUMBNAILS_MOBILE = 12;
export const MAX_PREVIEW_THUMBNAILS_DESKTOP = 24;

export type FileSizeLimitCategory = 'archive' | 'media' | 'document' | 'image';

/**
 * Detect memory-constrained mobile devices using Device Memory API or
 * coarse-pointer / small-screen heuristics.
 */
export function isConstrainedMobileDevice(): boolean {
  if (typeof navigator !== 'undefined') {
    const deviceMemory = (navigator as Navigator & { deviceMemory?: number })
      .deviceMemory;
    if (typeof deviceMemory === 'number' && deviceMemory > 0 && deviceMemory <= 4) {
      return true;
    }
  }

  if (typeof window !== 'undefined') {
    const isSmallViewport =
      typeof window.innerWidth === 'number' && window.innerWidth > 0 && window.innerWidth < 768;
    const isCoarsePointer =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches;
    if (isSmallViewport && isCoarsePointer) {
      return true;
    }
  }

  return false;
}

/**
 * Return the safe file-size limit for a given format category, scaling down on
 * constrained mobile devices to reduce Android browser tab OOM kills.
 */
export function getEffectiveFileSizeLimit(
  category: FileSizeLimitCategory,
): number {
  const constrained = isConstrainedMobileDevice();
  switch (category) {
    case 'archive':
      return constrained ? MOBILE_MAX_ARCHIVE_FILE_BYTES : MAX_ARCHIVE_FILE_BYTES;
    case 'media':
      return constrained ? MOBILE_MAX_MEDIA_FILE_BYTES : MAX_MEDIA_FILE_BYTES;
    case 'document':
      return constrained ? MOBILE_MAX_DOCUMENT_FILE_BYTES : MAX_DOCUMENT_FILE_BYTES;
    case 'image':
      return constrained ? MOBILE_MAX_IMAGE_FILE_BYTES : MAX_IMAGE_FILE_BYTES;
  }
}

/**
 * Return maximum number of simultaneous image object-URL previews allowed.
 */
export function getMaxPreviewThumbnails(): number {
  if (isConstrainedMobileDevice()) {
    return MAX_PREVIEW_THUMBNAILS_MOBILE;
  }
  if (
    typeof window !== 'undefined' &&
    typeof window.innerWidth === 'number' &&
    window.innerWidth > 0 &&
    window.innerWidth < 640
  ) {
    return MAX_PREVIEW_THUMBNAILS_MOBILE;
  }
  return MAX_PREVIEW_THUMBNAILS_DESKTOP;
}

function resolveAdaptiveLimit(maxBytes: number): number {
  if (!isConstrainedMobileDevice()) return maxBytes;
  if (maxBytes === MAX_IMAGE_FILE_BYTES) return MOBILE_MAX_IMAGE_FILE_BYTES;
  if (maxBytes === MAX_DOCUMENT_FILE_BYTES) return MOBILE_MAX_DOCUMENT_FILE_BYTES;
  if (maxBytes === MAX_ARCHIVE_FILE_BYTES) return MOBILE_MAX_ARCHIVE_FILE_BYTES;
  if (maxBytes === MAX_MEDIA_FILE_BYTES) return MOBILE_MAX_MEDIA_FILE_BYTES;
  return maxBytes;
}

/**
 * Validate that a file does not exceed the safe browser memory budget.
 */
export function assertFileSizeLimit(file: File, maxBytes: number): void {
  const effectiveMaxBytes = resolveAdaptiveLimit(maxBytes);
  if (file.size > effectiveMaxBytes) {
    const maxMb = Math.round(effectiveMaxBytes / (1024 * 1024));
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
