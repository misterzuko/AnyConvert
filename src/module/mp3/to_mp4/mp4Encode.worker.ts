import type { WorkerOutboundMessage } from '../../shared/workerRunner';
import { ConverterError, type ConversionProgress } from '../../types';
import { encodeMediaWithWebCodecsCore } from './mp4EncodeCore';
import { muxMp3IntoIsoBmff } from './mp4FallbackMuxer';

export type Mp4EncodeWorkerRequest =
  | {
      kind: 'webcodecs';
      coverBitmap: ImageBitmap;
      channels: ArrayBuffer[];
      sampleRate: number;
      durationSeconds: number;
      width: number;
      height: number;
    }
  | {
      kind: 'fallback-mux';
      mp3Buffer: ArrayBuffer;
    };

export interface Mp4EncodeWorkerResult {
  buffer: ArrayBuffer;
  durationSeconds: number;
  width?: number;
  height?: number;
  usedFallback?: boolean;
}

function post(
  msg: WorkerOutboundMessage<Mp4EncodeWorkerResult>,
  transfer?: Transferable[],
): void {
  if (transfer && transfer.length > 0) {
    self.postMessage(msg, { transfer });
  } else {
    self.postMessage(msg);
  }
}

self.onmessage = async (event: MessageEvent<Mp4EncodeWorkerRequest>) => {
  const req = event.data;
  const onProgress = (progress: ConversionProgress) =>
    post({ type: 'progress', progress });

  try {
    if (req.kind === 'webcodecs') {
      try {
        const channels = req.channels.map((buf) => new Float32Array(buf));
        const mp4Bytes = await encodeMediaWithWebCodecsCore({
          coverSource: req.coverBitmap,
          channels,
          sampleRate: req.sampleRate,
          durationSeconds: req.durationSeconds,
          width: req.width,
          height: req.height,
          onProgress,
        });
        if (!mp4Bytes) {
          post({
            type: 'result',
            payload: {
              buffer: new ArrayBuffer(0),
              durationSeconds: req.durationSeconds,
              usedFallback: true,
            },
          });
          return;
        }
        const copy = new Uint8Array(mp4Bytes.byteLength);
        copy.set(mp4Bytes);
        post(
          {
            type: 'result',
            payload: {
              buffer: copy.buffer,
              durationSeconds: req.durationSeconds,
              width: req.width,
              height: req.height,
            },
          },
          [copy.buffer],
        );
      } finally {
        req.coverBitmap.close();
      }
      return;
    }

    if (req.kind === 'fallback-mux') {
      const { mp4Bytes, durationSeconds } = muxMp3IntoIsoBmff(
        new Uint8Array(req.mp3Buffer),
      );
      const copy = new Uint8Array(mp4Bytes.byteLength);
      copy.set(mp4Bytes);
      post(
        {
          type: 'result',
          payload: {
            buffer: copy.buffer,
            durationSeconds,
          },
        },
        [copy.buffer],
      );
    }
  } catch (error) {
    if (error instanceof ConverterError) {
      post({ type: 'error', code: error.code, message: error.message });
    } else {
      post({
        type: 'error',
        code: 'CONVERSION_FAILED',
        message:
          error instanceof Error ? error.message : 'MP4 worker encoding failed',
      });
    }
  }
};
