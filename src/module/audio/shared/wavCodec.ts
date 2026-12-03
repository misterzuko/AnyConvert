export interface DecodedWavPcm {
  channels: Float32Array[];
  sampleRate: number;
  duration: number;
}

export interface WavEncodeOptions {
  /** Downmix multi-channel audio to mono (default false). */
  mono?: boolean;
  /** Output sample depth: 16-bit signed PCM (default) or 32-bit IEEE float. */
  bitDepth?: 16 | 32;
}

function readFourCc(view: DataView, offset: number): string {
  return String.fromCharCode(
    view.getUint8(offset),
    view.getUint8(offset + 1),
    view.getUint8(offset + 2),
    view.getUint8(offset + 3),
  );
}

function writeFourCc(view: DataView, offset: number, code: string): void {
  for (let i = 0; i < 4; i++) {
    view.setUint8(offset + i, code.charCodeAt(i));
  }
}

/**
 * Pure-JS RIFF/WAVE parser supporting PCM (8/16/24/32-bit) and IEEE Float (32/64-bit).
 * Returns `null` if the buffer is not a standard PCM/Float WAV so callers can fall back to Web Audio.
 */
export function parseWavPcm(buffer: ArrayBuffer): DecodedWavPcm | null {
  if (buffer.byteLength < 44) return null;
  const view = new DataView(buffer);
  if (readFourCc(view, 0) !== 'RIFF' || readFourCc(view, 8) !== 'WAVE') {
    return null;
  }

  let audioFormat = 0;
  let numChannels = 0;
  let sampleRate = 0;
  let bitsPerSample = 0;
  let dataOffset = -1;
  let dataSize = 0;

  let offset = 12;
  while (offset + 8 <= buffer.byteLength) {
    const chunkId = readFourCc(view, offset);
    const chunkSize = view.getUint32(offset + 4, true);
    const chunkPayloadOffset = offset + 8;

    if (chunkId === 'fmt ' && chunkSize >= 16 && chunkPayloadOffset + chunkSize <= buffer.byteLength) {
      audioFormat = view.getUint16(chunkPayloadOffset, true);
      numChannels = view.getUint16(chunkPayloadOffset + 2, true);
      sampleRate = view.getUint32(chunkPayloadOffset + 4, true);
      bitsPerSample = view.getUint16(chunkPayloadOffset + 14, true);

      // WAVE_FORMAT_EXTENSIBLE (0xFFFE): read SubFormat first 2 bytes at payload + 24
      if (audioFormat === 0xfffe && chunkSize >= 40) {
        audioFormat = view.getUint16(chunkPayloadOffset + 24, true);
      }
    } else if (chunkId === 'data') {
      dataOffset = chunkPayloadOffset;
      dataSize = Math.min(chunkSize, buffer.byteLength - chunkPayloadOffset);
      break;
    }

    const paddedSize = chunkSize + (chunkSize % 2);
    offset = chunkPayloadOffset + paddedSize;
  }

  if (
    dataOffset < 0 ||
    dataSize <= 0 ||
    numChannels <= 0 ||
    sampleRate <= 0 ||
    (audioFormat !== 1 && audioFormat !== 3)
  ) {
    return null;
  }

  const bytesPerSample = bitsPerSample / 8;
  if (
    (audioFormat === 1 && ![1, 2, 3, 4].includes(bytesPerSample)) ||
    (audioFormat === 3 && ![4, 8].includes(bytesPerSample))
  ) {
    return null;
  }

  const frameStride = numChannels * bytesPerSample;
  const frameCount = Math.floor(dataSize / frameStride);
  if (frameCount <= 0) return null;

  const channels = Array.from(
    { length: numChannels },
    () => new Float32Array(frameCount),
  );

  for (let frame = 0; frame < frameCount; frame++) {
    const frameBase = dataOffset + frame * frameStride;
    for (let ch = 0; ch < numChannels; ch++) {
      const samplePos = frameBase + ch * bytesPerSample;
      let sample = 0;
      if (audioFormat === 1) {
        if (bytesPerSample === 1) {
          sample = (view.getUint8(samplePos) - 128) / 128;
        } else if (bytesPerSample === 2) {
          sample = view.getInt16(samplePos, true) / 32768;
        } else if (bytesPerSample === 3) {
          const b0 = view.getUint8(samplePos);
          const b1 = view.getUint8(samplePos + 1);
          const b2 = view.getUint8(samplePos + 2);
          let val = b0 | (b1 << 8) | (b2 << 16);
          if (val & 0x800000) val |= ~0xffffff;
          sample = val / 8388608;
        } else if (bytesPerSample === 4) {
          sample = view.getInt32(samplePos, true) / 2147483648;
        }
      } else if (audioFormat === 3) {
        sample =
          bytesPerSample === 4
            ? view.getFloat32(samplePos, true)
            : view.getFloat64(samplePos, true);
      }
      channels[ch][frame] = Math.max(-1, Math.min(1, sample));
    }
  }

  return {
    channels,
    sampleRate,
    duration: frameCount / sampleRate,
  };
}

/**
 * Encode planar Float32 PCM channels into a RIFF/WAVE file byte buffer.
 */
export function encodePcmToWavBytes(
  channels: readonly Float32Array[],
  sampleRate: number,
  options: WavEncodeOptions = {},
): Uint8Array {
  const bitDepth = options.bitDepth ?? 16;
  const downmixMono = options.mono ?? false;

  let outputChannels: Float32Array[];
  if (downmixMono && channels.length > 1) {
    const len = channels[0].length;
    const mono = new Float32Array(len);
    const inv = 1 / channels.length;
    for (let i = 0; i < len; i++) {
      let sum = 0;
      for (let ch = 0; ch < channels.length; ch++) {
        sum += channels[ch][i] ?? 0;
      }
      mono[i] = Math.max(-1, Math.min(1, sum * inv));
    }
    outputChannels = [mono];
  } else {
    outputChannels = [...channels];
  }

  const numChannels = Math.max(1, outputChannels.length);
  const frameCount = outputChannels[0]?.length ?? 0;
  const bytesPerSample = bitDepth === 32 ? 4 : 2;
  const audioFormat = bitDepth === 32 ? 3 : 1;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataByteLength = frameCount * blockAlign;

  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  writeFourCc(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeFourCc(view, 8, 'WAVE');
  writeFourCc(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM/Float fmt chunk size
  view.setUint16(20, audioFormat, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);
  writeFourCc(view, 36, 'data');
  view.setUint32(40, dataByteLength, true);

  let writeOffset = 44;
  if (bitDepth === 32) {
    for (let frame = 0; frame < frameCount; frame++) {
      for (let ch = 0; ch < numChannels; ch++) {
        const sample = Math.max(-1, Math.min(1, outputChannels[ch][frame] ?? 0));
        view.setFloat32(writeOffset, sample, true);
        writeOffset += 4;
      }
    }
  } else {
    for (let frame = 0; frame < frameCount; frame++) {
      for (let ch = 0; ch < numChannels; ch++) {
        const sample = Math.max(-1, Math.min(1, outputChannels[ch][frame] ?? 0));
        const int16 = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
        view.setInt16(writeOffset, Math.round(int16), true);
        writeOffset += 2;
      }
    }
  }

  return new Uint8Array(buffer);
}
