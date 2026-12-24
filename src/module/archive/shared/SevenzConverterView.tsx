import { ConverterShell } from '../../shared/ConverterShell';
import type { ConverterModuleViewProps } from '../../types';
import { convert7zArchive, isLikely7zFile } from './sevenzExtractor';

export function createSevenzConverterView(targetFormat: 'zip' | 'tar') {
  return function SevenzConverterView(_props: ConverterModuleViewProps) {
    return (
      <ConverterShell
        sourceFormat="7z"
        targetFormat={targetFormat}
        accept=".7z,application/x-7z-compressed"
        extensionsHint=".7z"
        validateFile={isLikely7zFile}
        onConvert={(file, onProgress, signal) =>
          convert7zArchive(file, targetFormat, onProgress, signal)
        }
      />
    );
  };
}
