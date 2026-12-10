import { useState } from 'preact/hooks';
import { useI18n } from '../../../i18n/useI18n';
import type { Mp3Bitrate } from '../../mp4/to_mp3/convert';
import {
  assertTotalBatchSizeLimit,
  runSequentialBatch,
} from '../../shared/batchUtils';
import { ConverterShell } from '../../shared/ConverterShell';
import { MAX_MEDIA_FILE_BYTES } from '../../shared/limits';
import type { ConverterModuleViewProps } from '../../types';
import { convertWavToMp3, isLikelyWavFile } from './convert';

const BITRATES: readonly Mp3Bitrate[] = [128, 192, 256, 320];

export function WavToMp3View(_props: ConverterModuleViewProps) {
  const { t } = useI18n();
  const [bitrate, setBitrate] = useState<Mp3Bitrate>(192);

  return (
    <ConverterShell
      sourceFormat="wav"
      targetFormat="mp3"
      accept=".wav,audio/wav,audio/wave,audio/x-wav"
      extensionsHint=".wav"
      validateFile={isLikelyWavFile}
      multiple
      onConvert={(file, onProgress, signal) =>
        convertWavToMp3(file, { bitrate }, onProgress, signal)
      }
      onConvertMultiple={(files, onProgress, signal) => {
        assertTotalBatchSizeLimit(files, MAX_MEDIA_FILE_BYTES);
        return runSequentialBatch(
          files,
          'mp3',
          (file, prog, sig) =>
            convertWavToMp3(file, { bitrate }, prog, sig),
          onProgress,
          signal,
        );
      }}
      renderOptions={(disabled) => (
        <div className="flex flex-col gap-1.5 text-xs font-medium text-slate-700">
          <span>{t.converter.bitrateLabel}</span>
          <div className="grid grid-cols-4 gap-2">
            {BITRATES.map((rate) => {
              const active = bitrate === rate;
              return (
                <button
                  key={rate}
                  type="button"
                  disabled={disabled}
                  aria-pressed={active}
                  onClick={() => setBitrate(rate)}
                  className={`clay-pill clay-focus h-[38px] cursor-pointer px-2 text-xs font-semibold disabled:opacity-50 ${
                    active ? 'clay-pill-active' : 'text-slate-700'
                  }`}
                >
                  {rate}k
                </button>
              );
            })}
          </div>
        </div>
      )}
    />
  );
}
