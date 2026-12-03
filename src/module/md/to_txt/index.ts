import type { ConverterModule } from '../../types';
import { convertMdToTxt, type MdToTxtOptions } from './convert';
import { MdToTxtView } from './MdToTxtView';

export const mdToTxtModule: ConverterModule<MdToTxtOptions> = {
  id: 'md-to-txt',
  modulePath: 'module/md/to_txt',
  sourceFormat: 'md',
  targetFormat: 'txt',
  accept: '.md,.markdown,text/markdown',
  convert: convertMdToTxt,
  View: MdToTxtView,
};
