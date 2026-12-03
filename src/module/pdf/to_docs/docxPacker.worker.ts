import { Packer } from 'docx';
import type { WorkerOutboundMessage } from '../../shared/workerRunner';
import { ConverterError } from '../../types';
import type { ExtractedPdfDocument } from '../shared/pdfTextExtractor';
import { buildDocxDocument, type PdfToDocsOptions } from './docxBuilderCore';

export interface DocxPackerWorkerRequest {
  extracted: ExtractedPdfDocument;
  options: PdfToDocsOptions;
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

self.onmessage = async (event: MessageEvent<DocxPackerWorkerRequest>) => {
  const { extracted, options } = event.data;
  try {
    const doc = buildDocxDocument(extracted, options);
    const buffer = await Packer.toArrayBuffer(doc);
    post({ type: 'result', payload: buffer }, [buffer]);
  } catch (error) {
    if (error instanceof ConverterError) {
      post({ type: 'error', code: error.code, message: error.message });
    } else {
      post({
        type: 'error',
        code: 'CONVERSION_FAILED',
        message:
          error instanceof Error ? error.message : 'DOCX packer worker failed',
      });
    }
  }
};
