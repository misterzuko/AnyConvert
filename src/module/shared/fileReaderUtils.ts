import { ConverterError } from '../types';

/**
 * Safely read a Blob or File as an ArrayBuffer, falling back to FileReader
 * in environments (e.g. jsdom or older browsers) where Blob.prototype.arrayBuffer
 * is unavailable.
 */
export async function readBlobAsArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === 'function') {
    return blob.arrayBuffer();
  }
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(reader.result);
      } else {
        reject(new ConverterError('CONVERSION_FAILED', 'Failed to read file bytes'));
      }
    };
    reader.onerror = () =>
      reject(new ConverterError('CONVERSION_FAILED', 'Failed to read file bytes'));
    reader.readAsArrayBuffer(blob);
  });
}

/**
 * Safely read a Blob or File as UTF-8 text, falling back to FileReader.
 */
export async function readBlobAsText(blob: Blob): Promise<string> {
  if (typeof blob.text === 'function') {
    return blob.text();
  }
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new ConverterError('CONVERSION_FAILED', 'Failed to read text file'));
      }
    };
    reader.onerror = () =>
      reject(new ConverterError('CONVERSION_FAILED', 'Failed to read text file'));
    reader.readAsText(blob, 'utf-8');
  });
}
