import type { ConverterModule } from '../../types';
import { convertTxtToPdf, type TxtToPdfOptions } from './convert';
import { TxtToPdfView } from './TxtToPdfView';

export const txtToPdfModule: ConverterModule<TxtToPdfOptions> = {
  id: 'txt-to-pdf',
  modulePath: 'module/txt/to_pdf',
  sourceFormat: 'txt',
  targetFormat: 'pdf',
  accept: '.txt,text/plain',
  convert: convertTxtToPdf,
  View: TxtToPdfView,
};

export { convertTxtToPdf, type TxtToPdfOptions, TxtToPdfView };
