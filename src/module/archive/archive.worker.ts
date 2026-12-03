import type { WorkerOutboundMessage } from '../shared/workerRunner';
import { ConverterError, type ConversionProgress } from '../types';
import {
  type ArchiveProgressResult,
  bundleBuffersToZipBuffer,
  tarBufferToZipBuffer,
  zipBufferToTarBuffer,
} from './shared/archiveCore';

export type ArchiveWorkerRequest =
  | { kind: 'zip-to-tar'; buffer: ArrayBuffer }
  | { kind: 'tar-to-zip'; buffer: ArrayBuffer; compressionLevel: number }
  | {
      kind: 'bundle-zip';
      items: { fileName: string; buffer: ArrayBuffer }[];
    };

function post(
  msg: WorkerOutboundMessage<ArchiveProgressResult | ArrayBuffer>,
  transfer?: Transferable[],
): void {
  if (transfer && transfer.length > 0) {
    self.postMessage(msg, { transfer });
  } else {
    self.postMessage(msg);
  }
}

self.onmessage = async (event: MessageEvent<ArchiveWorkerRequest>) => {
  const req = event.data;
  const onProgress = (progress: ConversionProgress) => {
    post({ type: 'progress', progress });
  };

  try {
    if (req.kind === 'zip-to-tar') {
      const res = await zipBufferToTarBuffer(req.buffer, onProgress);
      post({ type: 'result', payload: res }, [res.buffer]);
      return;
    }

    if (req.kind === 'tar-to-zip') {
      const res = await tarBufferToZipBuffer(
        req.buffer,
        req.compressionLevel,
        onProgress,
      );
      post({ type: 'result', payload: res }, [res.buffer]);
      return;
    }

    if (req.kind === 'bundle-zip') {
      const zipBuffer = await bundleBuffersToZipBuffer(req.items);
      post({ type: 'result', payload: zipBuffer }, [zipBuffer]);
    }
  } catch (error) {
    if (error instanceof ConverterError) {
      post({ type: 'error', code: error.code, message: error.message });
    } else {
      post({
        type: 'error',
        code: 'CONVERSION_FAILED',
        message: error instanceof Error ? error.message : 'Archive worker failed',
      });
    }
  }
};
