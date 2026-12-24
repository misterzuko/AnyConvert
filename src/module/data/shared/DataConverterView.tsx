import { useState } from 'preact/hooks';
import { ConverterShell } from '../../shared/ConverterShell';
import type { ConverterModuleViewProps } from '../../types';
import {
  DATA_FORMAT_META,
  type CsvDelimiterOption,
  type DataFormat,
  type JsonIndentOption,
  convertDataFile,
  isLikelyDataFile,
} from './dataConverter';

export function createDataConverterView(sourceFormat: DataFormat, targetFormat: DataFormat) {
  const sourceMeta = DATA_FORMAT_META[sourceFormat];
  const showJsonIndent = targetFormat === 'json';
  const showCsvDelimiter = sourceFormat === 'csv' || targetFormat === 'csv';

  return function DataConverterView(_props: ConverterModuleViewProps) {
    const [jsonIndent, setJsonIndent] = useState<JsonIndentOption>('2');
    const [csvDelimiter, setCsvDelimiter] = useState<CsvDelimiterOption>('auto');

    const renderOptions =
      showJsonIndent || showCsvDelimiter
        ? (disabled: boolean) => (
            <div className="flex flex-wrap gap-3 text-xs font-medium text-slate-700">
              {showJsonIndent && (
                <label className="flex flex-col gap-1">
                  <span>JSON Formatting</span>
                  <select
                    value={jsonIndent}
                    disabled={disabled}
                    onChange={(event) =>
                      setJsonIndent(
                        (event.currentTarget as HTMLSelectElement).value as JsonIndentOption,
                      )
                    }
                    className="clay-recessed clay-focus rounded-xl px-3 py-2 text-xs text-slate-900 disabled:opacity-50"
                  >
                    <option value="2">Pretty (2 spaces)</option>
                    <option value="4">Pretty (4 spaces)</option>
                    <option value="minify">Minified</option>
                  </select>
                </label>
              )}
              {showCsvDelimiter && (
                <label className="flex flex-col gap-1">
                  <span>CSV Delimiter</span>
                  <select
                    value={csvDelimiter}
                    disabled={disabled}
                    onChange={(event) =>
                      setCsvDelimiter(
                        (event.currentTarget as HTMLSelectElement).value as CsvDelimiterOption,
                      )
                    }
                    className="clay-recessed clay-focus rounded-xl px-3 py-2 text-xs text-slate-900 disabled:opacity-50"
                  >
                    <option value="auto">Auto / Comma (,)</option>
                    <option value=",">Comma (,)</option>
                    <option value=";">Semicolon (;)</option>
                    <option value={'\t'}>Tab (\t)</option>
                  </select>
                </label>
              )}
            </div>
          )
        : undefined;

    return (
      <ConverterShell
        sourceFormat={sourceFormat}
        targetFormat={targetFormat}
        accept={sourceMeta.accept}
        extensionsHint={sourceMeta.extensionsHint}
        validateFile={(file) => isLikelyDataFile(file, sourceFormat)}
        onConvert={(file, onProgress, signal) =>
          convertDataFile(
            file,
            sourceFormat,
            targetFormat,
            { jsonIndent, csvDelimiter },
            onProgress,
            signal,
          )
        }
        renderOptions={renderOptions}
      />
    );
  };
}
