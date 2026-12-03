import type { ConverterModule } from '../../types';
import { convertTxtToMd, type TxtToMdOptions } from './convert';
import { TxtToMdView } from './TxtToMdView';

export const txtToMdModule: ConverterModule<TxtToMdOptions> = {
  id: 'txt-to-md',
  modulePath: 'module/txt/to_md',
  sourceFormat: 'txt',
  targetFormat: 'md',
  accept: '.txt,text/plain',
  convert: convertTxtToMd,
  View: TxtToMdView,
};
