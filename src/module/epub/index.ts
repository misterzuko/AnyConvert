import type { ConverterModule } from '../types';
import {
  convertEpubToMd,
  convertEpubToPdf,
  convertEpubToTxt,
  convertMdToEpub,
  convertTxtToEpub,
  isLikelyEpubFile,
} from './shared/epubCodec';
import { createEpubConverterView } from './shared/EpubConverterView';

const isMdFile = (file: File) => /\.(md|markdown)$/i.test(file.name) || file.type === 'text/markdown';
const isTxtFile = (file: File) => /\.txt$/i.test(file.name) || file.type === 'text/plain';

export const epubToPdfModule: ConverterModule = {
  id: 'epub-to-pdf',
  modulePath: 'module/epub/epub_to_pdf',
  sourceFormat: 'epub',
  targetFormat: 'pdf',
  accept: '.epub,application/epub+zip',
  convert: convertEpubToPdf,
  View: createEpubConverterView({
    sourceFormat: 'epub',
    targetFormat: 'pdf',
    accept: '.epub,application/epub+zip',
    extensionsHint: '.epub',
    validateFile: isLikelyEpubFile,
    convert: convertEpubToPdf,
  }),
};

export const epubToTxtModule: ConverterModule = {
  id: 'epub-to-txt',
  modulePath: 'module/epub/epub_to_txt',
  sourceFormat: 'epub',
  targetFormat: 'txt',
  accept: '.epub,application/epub+zip',
  convert: convertEpubToTxt,
  View: createEpubConverterView({
    sourceFormat: 'epub',
    targetFormat: 'txt',
    accept: '.epub,application/epub+zip',
    extensionsHint: '.epub',
    validateFile: isLikelyEpubFile,
    convert: convertEpubToTxt,
  }),
};

export const epubToMdModule: ConverterModule = {
  id: 'epub-to-md',
  modulePath: 'module/epub/epub_to_md',
  sourceFormat: 'epub',
  targetFormat: 'md',
  accept: '.epub,application/epub+zip',
  convert: convertEpubToMd,
  View: createEpubConverterView({
    sourceFormat: 'epub',
    targetFormat: 'md',
    accept: '.epub,application/epub+zip',
    extensionsHint: '.epub',
    validateFile: isLikelyEpubFile,
    convert: convertEpubToMd,
  }),
};

export const mdToEpubModule: ConverterModule = {
  id: 'md-to-epub',
  modulePath: 'module/epub/md_to_epub',
  sourceFormat: 'md',
  targetFormat: 'epub',
  accept: '.md,.markdown,text/markdown',
  convert: convertMdToEpub,
  View: createEpubConverterView({
    sourceFormat: 'md',
    targetFormat: 'epub',
    accept: '.md,.markdown,text/markdown',
    extensionsHint: '.md, .markdown',
    validateFile: isMdFile,
    convert: convertMdToEpub,
  }),
};

export const txtToEpubModule: ConverterModule = {
  id: 'txt-to-epub',
  modulePath: 'module/epub/txt_to_epub',
  sourceFormat: 'txt',
  targetFormat: 'epub',
  accept: '.txt,text/plain',
  convert: convertTxtToEpub,
  View: createEpubConverterView({
    sourceFormat: 'txt',
    targetFormat: 'epub',
    accept: '.txt,text/plain',
    extensionsHint: '.txt',
    validateFile: isTxtFile,
    convert: convertTxtToEpub,
  }),
};
