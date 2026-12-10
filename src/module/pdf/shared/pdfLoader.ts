import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import pdfjsWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import type { PDFDocumentProxy } from 'pdfjs-dist/types/src/display/api';
import { ConverterError } from '../../types';

let workerConfigured = false;

function ensurePromiseWithResolvers(): void {
  const PromiseCtor = Promise as PromiseConstructor & {
    withResolvers?: <T>() => {
      promise: Promise<T>;
      resolve: (value: T | PromiseLike<T>) => void;
      reject: (reason?: unknown) => void;
    };
  };
  if (typeof PromiseCtor.withResolvers !== 'function') {
    PromiseCtor.withResolvers = function <T>() {
      let resolve!: (value: T | PromiseLike<T>) => void;
      let reject!: (reason?: unknown) => void;
      const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    };
  }
}

function ensureArrayBufferTransfer(): void {
  const proto = ArrayBuffer.prototype as ArrayBuffer & {
    transferToFixedLength?: (newByteLength?: number) => ArrayBuffer;
  };
  if (typeof proto.transferToFixedLength !== 'function') {
    Object.defineProperty(ArrayBuffer.prototype, 'transferToFixedLength', {
      configurable: true,
      writable: true,
      value: function transferToFixedLength(
        this: ArrayBuffer,
        newByteLength?: number,
      ): ArrayBuffer {
        const len = newByteLength ?? this.byteLength;
        const copy = new ArrayBuffer(len);
        new Uint8Array(copy).set(
          new Uint8Array(this, 0, Math.min(len, this.byteLength)),
        );
        return copy;
      },
    });
  }
}

export function ensurePdfWorkerConfigured(): void {
  ensurePromiseWithResolvers();
  ensureArrayBufferTransfer();
  if (workerConfigured) return;
  if (typeof Worker !== 'undefined' && pdfjsWorkerUrl) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorkerUrl;
  }
  workerConfigured = true;
}

/**
 * Quick validation on file name/MIME before reading file bytes.
 */
export function isLikelyPdfFile(file: File): boolean {
  const lowerName = file.name.toLowerCase();
  const mime = file.type.toLowerCase();
  return lowerName.endsWith('.pdf') || mime === 'application/pdf';
}

/**
 * Verify PDF magic header (%PDF-) within the first 1024 bytes.
 */
function hasPdfSignature(bytes: Uint8Array): boolean {
  if (bytes.length < 5) return false;
  const searchLimit = Math.min(bytes.length - 4, 1024);
  for (let i = 0; i <= searchLimit; i++) {
    if (
      bytes[i] === 0x25 && // %
      bytes[i + 1] === 0x50 && // P
      bytes[i + 2] === 0x44 && // D
      bytes[i + 3] === 0x46 && // F
      bytes[i + 4] === 0x2d // -
    ) {
      return true;
    }
  }
  return false;
}

async function readFileBytes(file: File): Promise<Uint8Array> {
  if (typeof file.arrayBuffer === 'function') {
    return new Uint8Array(await file.arrayBuffer());
  }
  // Fallback for environments where File.prototype.arrayBuffer is unavailable
  return new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(new Uint8Array(reader.result));
      } else {
        reject(new ConverterError('INVALID_FILE_TYPE'));
      }
    };
    reader.onerror = () => reject(new ConverterError('CONVERSION_FAILED'));
    reader.readAsArrayBuffer(file);
  });
}

export interface LoadedPdfHandle {
  pdfDoc: PDFDocumentProxy;
  destroy: () => Promise<void>;
}

/**
 * Load a PDF File into a PDFDocumentProxy along with a safe cleanup handle.
 * Caller is responsible for calling `await handle.destroy()` in a finally block.
 */
export async function loadPdfDocument(file: File): Promise<LoadedPdfHandle> {
  if (!isLikelyPdfFile(file)) {
    throw new ConverterError('INVALID_FILE_TYPE', 'Expected a .pdf file.');
  }

  const bytes = await readFileBytes(file);
  if (!hasPdfSignature(bytes)) {
    throw new ConverterError(
      'INVALID_FILE_TYPE',
      'File does not contain a valid PDF header.',
    );
  }

  ensurePdfWorkerConfigured();

  const loadingTask = pdfjsLib.getDocument({
    data: bytes,
    useSystemFonts: true,
  });

  try {
    const pdfDoc = await loadingTask.promise;

    if (pdfDoc.numPages <= 0) {
      await loadingTask.destroy();
      throw new ConverterError('EMPTY_PDF', 'PDF has 0 pages.');
    }

    return {
      pdfDoc,
      destroy: async () => {
        try {
          await pdfDoc.cleanup();
        } finally {
          await loadingTask.destroy();
        }
      },
    };
  } catch (error) {
    if (error instanceof ConverterError) {
      throw error;
    }

    const name =
      error && typeof error === 'object' && 'name' in error
        ? String((error as { name: unknown }).name)
        : '';

    if (name === 'PasswordException') {
      throw new ConverterError(
        'PASSWORD_PROTECTED',
        'Password-protected PDFs are not supported.',
      );
    }

    throw new ConverterError(
      'CONVERSION_FAILED',
      error instanceof Error ? error.message : 'Failed to parse PDF document.',
    );
  }
}
