import { ConverterError } from '../../types';

interface LibFlacInstance {
  ready: boolean;
  onready?: () => void;
  create_libflac_encoder: (
    sampleRate: number,
    channels: number,
    bps: number,
    compressionLevel: number,
    totalSamples?: number,
    verify?: boolean,
  ) => number;
  init_encoder_stream: (
    encoderId: number,
    writeCallback: (buffer: Uint8Array, bytes: number) => void,
    metadataCallback?: () => void,
  ) => number;
  FLAC__stream_encoder_process_interleaved: (
    encoderId: number,
    buffer: Int32Array,
    samples: number,
  ) => boolean;
  FLAC__stream_encoder_finish: (encoderId: number) => boolean;
  FLAC__stream_encoder_delete: (encoderId: number) => void;
}

async function loadLibFlac(): Promise<LibFlacInstance> {
  const mod = await import('libflacjs');
  const flac = (mod.default ?? mod) as unknown as LibFlacInstance;
  if (!flac.ready) {
    await new Promise<void>((resolve, reject) => {
      const prev = flac.onready;
      const timer = setTimeout(() => reject(new Error('FLAC encoder initialization timed out')), 10000);
      flac.onready = () => {
        clearTimeout(timer);
        prev?.();
        resolve();
      };
    });
  }
  return flac;
}

export async function encodePcmToFlacBytes(
  channels: Float32Array[],
  sampleRate: number,
  compressionLevel = 5,
): Promise<Uint8Array> {
  if (channels.length === 0 || channels[0].length === 0) {
    throw new ConverterError('EMPTY_FILE', 'No PCM samples to encode to FLAC');
  }

  const flac = await loadLibFlac();
  const numChannels = Math.min(2, channels.length);
  const sampleCount = channels[0].length;
  const bps = 16;

  const encoderId = flac.create_libflac_encoder(
    sampleRate,
    numChannels,
    bps,
    Math.min(8, Math.max(0, compressionLevel)),
    sampleCount,
    false,
  );
  if (!encoderId) {
    throw new ConverterError('CONVERSION_FAILED', 'Failed to initialize FLAC encoder');
  }

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    const initStatus = flac.init_encoder_stream(
      encoderId,
      (buffer: Uint8Array, bytes: number) => {
        const copy = new Uint8Array(bytes);
        copy.set(buffer.subarray(0, bytes));
        chunks.push(copy);
        totalBytes += bytes;
      },
    );
    if (initStatus !== 0) {
      throw new ConverterError('CONVERSION_FAILED', `FLAC encoder init failed (${initStatus})`);
    }

    const interleaved = new Int32Array(sampleCount * numChannels);
    for (let i = 0; i < sampleCount; i++) {
      for (let ch = 0; ch < numChannels; ch++) {
        const s = Math.max(-1, Math.min(1, channels[ch][i] ?? 0));
        interleaved[i * numChannels + ch] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
      }
    }

    const blockSize = 4096;
    for (let offset = 0; offset < sampleCount; offset += blockSize) {
      const frames = Math.min(blockSize, sampleCount - offset);
      const slice = interleaved.subarray(
        offset * numChannels,
        (offset + frames) * numChannels,
      );
      const ok = flac.FLAC__stream_encoder_process_interleaved(encoderId, slice, frames);
      if (!ok) {
        throw new ConverterError('CONVERSION_FAILED', 'FLAC encoder failed while processing samples');
      }
    }

    const finished = flac.FLAC__stream_encoder_finish(encoderId);
    if (!finished) {
      throw new ConverterError('CONVERSION_FAILED', 'FLAC encoder failed while finalizing stream');
    }
  } finally {
    flac.FLAC__stream_encoder_delete(encoderId);
  }

  const output = new Uint8Array(totalBytes);
  let pos = 0;
  for (const chunk of chunks) {
    output.set(chunk, pos);
    pos += chunk.length;
  }
  return output;
}
