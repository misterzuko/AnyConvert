import { useState } from 'preact/hooks';
import { ScaleSelector } from '../../pdf/shared/ScaleSelector';
import { runSequentialBatch } from '../../shared/batchUtils';
import { ConverterShell } from '../../shared/ConverterShell';
import type { ConverterModuleViewProps } from '../../types';
import { convertSvgToPdf, isLikelySvgFile } from './svgConverter';

export function SvgToPdfView(_props: ConverterModuleViewProps) {
  const [scale, setScale] = useState<number>(2);

  return (
    <ConverterShell
      sourceFormat="svg"
      targetFormat="pdf"
      accept=".svg,image/svg+xml"
      extensionsHint=".svg"
      validateFile={isLikelySvgFile}
      multiple
      onConvert={(file, onProgress, signal) =>
        convertSvgToPdf(file, { scale }, onProgress, signal)
      }
      onConvertMultiple={(files, onProgress, signal) =>
        runSequentialBatch(
          files,
          'pdf',
          (file, prog, sig) => convertSvgToPdf(file, { scale }, prog, sig),
          onProgress,
          signal,
        )
      }
      renderOptions={(disabled) => (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:items-end">
          <ScaleSelector
            value={scale}
            disabled={disabled}
            onChange={setScale}
          />
        </div>
      )}
    />
  );
}
