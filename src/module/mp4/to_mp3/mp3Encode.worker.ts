import { toOwnedArrayBuffer } from '../../shared/bufferUtils';
import type { WorkerOutboundMessage } from '../../shared/workerRunner';
import { ConverterError, type ConversionProgress } from '../../types';
import { encodePcmToMp3Bytes, type Mp3Bitrate } from './mp3EncodeCore';

export interface Mp3EncodeWorkerRequest {
  channels: ArrayBuffer[];
  sampleRate: number;
  bitrate: Mp3Bitrate;
}

function post(
  msg: WorkerOutboundMessage<ArrayBuffer>,
  transfer?: Transferable[],
): void {
  if (transfer && transfer.length > 0) {
    self.postMessage(msg, { transfer });
  } else {
    self.postMessage(msg);
  }
}

self.onmessage = async (event: MessageEvent<Mp3EncodeWorkerRequest>) => {
  const { channels: channelBuffers, sampleRate, bitrate } = event.data;
  try {
    const channels = channelBuffers.map((buf) => new Float32Array(buf));
    const mp3Bytes = await encodePcmToMp3Bytes(
      channels,
      sampleRate,
      bitrate,
      (progress: ConversionProgress) => post({ type: 'progress', progress }),
    );
    const outBuffer = toOwnedArrayBuffer(mp3Bytes);
    post({ type: 'result', payload: outBuffer }, [outBuffer]);
  } catch (error) {
    if (error instanceof ConverterError) {
      post({ type: 'error', code: error.code, message: error.message });
    } else {
      post({
        type: 'error',
        code: 'CONVERSION_FAILED',
        message:
          error instanceof Error ? error.message : 'MP3 worker encoding failed',
      });
    }
  }
};
