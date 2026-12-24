import { createThrottledProgress } from '../shared/bufferUtils';
import type { WorkerOutboundMessage } from '../shared/workerRunner';
import { ConverterError, type ConversionProgress } from '../types';
import {
  type ArchiveProgressResult,
  bundleBuffersToZipBuffer,
  tarBufferToRarBuffer,
  tarBufferToZipBuffer,
  zipBufferToRarBuffer,
  zipBufferToTarBuffer,
} from './shared/archiveCore';
import {
  mergeArchiveBuffers,
  rarBufferToTarBuffer,
  rarBufferToZipBuffer,
} from './shared/rarExtractor';
import {
  sevenzBufferToTarBuffer,
  sevenzBufferToZipBuffer,
} from './shared/sevenzExtractor';

export type ArchiveWorkerRequest =
  | { kind: 'zip-to-tar'; buffer: ArrayBuffer }
  | { kind: 'zip-to-rar'; buffer: ArrayBuffer }
  | { kind: 'tar-to-zip'; buffer: ArrayBuffer; compressionLevel: number }
  | { kind: 'tar-to-rar'; buffer: ArrayBuffer }
  | {
      kind: 'rar-to-zip';
      buffer: ArrayBuffer;
      compressionLevel: number;
      password?: string;
    }
  | { kind: 'rar-to-tar'; buffer: ArrayBuffer; password?: string }
  | { kind: '7z-to-zip'; buffer: ArrayBuffer; compressionLevel: number }
  | { kind: '7z-to-tar'; buffer: ArrayBuffer }
  | {
      kind: 'merge-archives';
      buffers: ArrayBuffer[];
      sourceFormat: 'zip' | 'tar' | 'rar';
      targetFormat: 'zip' | 'tar' | 'rar';
      compressionLevel: number;
      password?: string;
    }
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
  const onProgress = createThrottledProgress((progress: ConversionProgress) => {
    post({ type: 'progress', progress });
  }, 60);

  try {
    if (req.kind === 'zip-to-tar') {
      const res = await zipBufferToTarBuffer(req.buffer, onProgress);
      post({ type: 'result', payload: res }, [res.buffer]);
      return;
    }

    if (req.kind === 'zip-to-rar') {
      const res = await zipBufferToRarBuffer(req.buffer, onProgress);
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

    if (req.kind === 'tar-to-rar') {
      const res = await tarBufferToRarBuffer(req.buffer, onProgress);
      post({ type: 'result', payload: res }, [res.buffer]);
      return;
    }

    if (req.kind === 'rar-to-zip') {
      const res = await rarBufferToZipBuffer(
        req.buffer,
        req.compressionLevel,
        req.password,
        onProgress,
      );
      post({ type: 'result', payload: res }, [res.buffer]);
      return;
    }

    if (req.kind === 'rar-to-tar') {
      const res = await rarBufferToTarBuffer(
        req.buffer,
        req.password,
        onProgress,
      );
      post({ type: 'result', payload: res }, [res.buffer]);
      return;
    }

    if (req.kind === '7z-to-zip') {
      const res = await sevenzBufferToZipBuffer(
        req.buffer,
        req.compressionLevel,
        onProgress,
      );
      post({ type: 'result', payload: res }, [res.buffer]);
      return;
    }

    if (req.kind === '7z-to-tar') {
      const res = await sevenzBufferToTarBuffer(req.buffer, onProgress);
      post({ type: 'result', payload: res }, [res.buffer]);
      return;
    }

    if (req.kind === 'merge-archives') {
      const res = await mergeArchiveBuffers(
        req.buffers,
        req.sourceFormat,
        req.targetFormat,
        req.compressionLevel,
        req.password,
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
