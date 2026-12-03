import type { ConverterModule } from '../../types';
import { convertTxtToDocx, type TxtToDocxOptions } from './convert';
import { TxtToDocxView } from './TxtToDocxView';

export const txtToDocxModule: ConverterModule<TxtToDocxOptions> = {
  id: 'txt-to-docx',
  modulePath: 'module/txt/to_docx',
  sourceFormat: 'txt',
  targetFormat: 'docx',
  accept: '.txt,text/plain',
  convert: convertTxtToDocx,
  View: TxtToDocxView,
};

export { convertTxtToDocx, type TxtToDocxOptions, TxtToDocxView };
