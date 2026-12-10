import { toOwnedArrayBuffer } from '../../shared/bufferUtils';
import type { WorkerOutboundMessage } from '../../shared/workerRunner';
import { ConverterError } from '../../types';
import type { DocxBlock } from '../shared/docxParser';
import {
  type DocxFallbackPdfOptions,
  renderDocxBlocksToPdfBytesCore,
} from './docxFallbackPdfCore';

export interface DocxFallbackPdfWorkerRequest {
  blocks: DocxBlock[];
  options: DocxFallbackPdfOptions;
}

export interface DocxFallbackPdfWorkerResult {
  buffer: ArrayBuffer;
  pageCount: number;
}

function post(
  msg: WorkerOutboundMessage<DocxFallbackPdfWorkerResult>,
  transfer?: Transferable[],
): void {
  if (transfer && transfer.length > 0) {
    self.postMessage(msg, { transfer });
  } else {
    self.postMessage(msg);
  }
}

self.onmessage = async (event: MessageEvent<DocxFallbackPdfWorkerRequest>) => {
  const { blocks, options } = event.data;
  try {
    const { pdfBytes, pageCount } = await renderDocxBlocksToPdfBytesCore(
      blocks,
      options,
    );
    const outBuffer = toOwnedArrayBuffer(pdfBytes);
    post(
      { type: 'result', payload: { buffer: outBuffer, pageCount } },
      [outBuffer],
    );
  } catch (error) {
    if (error instanceof ConverterError) {
      post({ type: 'error', code: error.code, message: error.message });
    } else {
      post({
        type: 'error',
        code: 'CONVERSION_FAILED',
        message:
          error instanceof Error ? error.message : 'DOCX PDF worker failed',
      });
    }
  }
};
