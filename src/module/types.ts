import type { ComponentType } from 'preact';
import type { ConverterToolId, FileFormat } from '../i18n/types';

export type ConversionPhase = 'loading' | 'processing' | 'finalizing';

export interface ConversionProgress {
  phase: ConversionPhase;
  current: number;
  total: number;
  percent: number;
}

export type ProgressCallback = (progress: ConversionProgress) => void;

export interface ConvertedArtifact {
  fileName: string;
  mimeType: string;
  blob: Blob;
  pageNumber?: number;
  width?: number;
  height?: number;
  durationSeconds?: number;
}

export interface ConversionResult {
  artifacts: ConvertedArtifact[];
  pageCount: number;
  previewText?: string;
  wordCount?: number;
  blockCount?: number;
  hasText?: boolean;
  zipFileName?: string;
}

export type ConverterErrorCode =
  | 'INVALID_FILE_TYPE'
  | 'EMPTY_PDF'
  | 'EMPTY_FILE'
  | 'PASSWORD_PROTECTED'
  | 'FILE_TOO_LARGE'
  | 'DURATION_TOO_LONG'
  | 'CANCELLED'
  | 'CONVERSION_FAILED';

export class ConverterError extends Error {
  readonly code: ConverterErrorCode;

  constructor(code: ConverterErrorCode, message?: string) {
    super(message ?? code);
    this.name = 'ConverterError';
    this.code = code;
  }
}

export interface ImageToPdfPreset {
  colorMode?: 'normal' | 'bw-scanner';
  pageSize?: 'auto' | 'a4' | 'letter';
  /** Optional list of accepted raster formats (e.g. ['jpg', 'png'] for document scanner). */
  acceptFormats?: readonly ('jpg' | 'png' | 'avif')[];
  /** Distinguishes preset variants when keying Modal View instances. */
  presetKey?: string;
  /** Optional custom title shown in the ConverterModal header. */
  titleOverride?: string;
}

export interface ConverterModuleViewProps {
  onClose?: () => void;
  preset?: ImageToPdfPreset;
}

export interface ConverterModule<TOptions = Record<string, unknown>> {
  id: ConverterToolId;
  modulePath: string;
  sourceFormat: FileFormat;
  targetFormat: FileFormat;
  accept: string;
  convert: (
    file: File,
    options?: TOptions,
    onProgress?: ProgressCallback,
    signal?: AbortSignal,
  ) => Promise<ConversionResult>;
  View: ComponentType<ConverterModuleViewProps>;
}
