import type { FileFormat } from '../../../i18n/types';
import { ConverterShell } from '../../shared/ConverterShell';
import type { ConverterModuleViewProps, ConversionResult, ProgressCallback } from '../../types';

export interface EpubViewConfig {
  sourceFormat: FileFormat;
  targetFormat: FileFormat;
  accept: string;
  extensionsHint: string;
  validateFile: (file: File) => boolean;
  convert: (
    file: File,
    options?: Record<string, unknown>,
    onProgress?: ProgressCallback,
    signal?: AbortSignal,
  ) => Promise<ConversionResult>;
}

export function createEpubConverterView(config: EpubViewConfig) {
  return function EpubConverterView(_props: ConverterModuleViewProps) {
    return (
      <ConverterShell
        sourceFormat={config.sourceFormat}
        targetFormat={config.targetFormat}
        accept={config.accept}
        extensionsHint={config.extensionsHint}
        validateFile={config.validateFile}
        onConvert={(file, onProgress, signal) =>
          config.convert(file, {}, onProgress, signal)
        }
      />
    );
  };
}
