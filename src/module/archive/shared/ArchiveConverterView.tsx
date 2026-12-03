import { ConverterShell } from '../../shared/ConverterShell';
import type { ConverterModuleViewProps } from '../../types';
import {
  type ArchiveFormat,
  convertTarToZip,
  convertZipToTar,
  getArchiveFormatMeta,
  isLikelyTarFile,
  isLikelyZipFile,
} from './archiveConverter';

export function createArchiveConverterView(
  sourceFormat: ArchiveFormat,
  targetFormat: ArchiveFormat,
) {
  const sourceMeta = getArchiveFormatMeta(sourceFormat);

  return function ArchiveConverterView(_props: ConverterModuleViewProps) {
    return (
      <ConverterShell
        sourceFormat={sourceFormat}
        targetFormat={targetFormat}
        accept={sourceMeta.accept}
        extensionsHint={sourceMeta.extensionsHint}
        validateFile={sourceFormat === 'zip' ? isLikelyZipFile : isLikelyTarFile}
        onConvert={(file, onProgress, signal) =>
          sourceFormat === 'zip'
            ? convertZipToTar(file, {}, onProgress, signal)
            : convertTarToZip(file, {}, onProgress, signal)
        }
      />
    );
  };
}
