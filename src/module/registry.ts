import type { ConverterToolId } from '../i18n/types';
import { tarToZipModule, zipToTarModule } from './archive';
import { docxToMdModule } from './docx/to_md';
import { docxToPdfModule } from './docx/to_pdf';
import {
  jpgToPngModule,
  jpgToWebpModule,
  pngToJpgModule,
  pngToWebpModule,
  webpToJpgModule,
  webpToPngModule,
} from './image';
import { mdToTxtModule } from './md/to_txt';
import { mp3ToMp4Module } from './mp3/to_mp4';
import { mp4ToMp3Module } from './mp4/to_mp3';
import { pdfToDocsModule } from './pdf/to_docs';
import { pdfToJpgModule } from './pdf/to_jpg';
import { pdfToMdModule } from './pdf/to_md';
import { pdfToPngModule } from './pdf/to_png';
import { svgToJpgModule, svgToPngModule, svgToWebpModule } from './svg';
import { txtToMdModule } from './txt/to_md';
import type { ConverterModule } from './types';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const MODULE_REGISTRY: Partial<Record<ConverterToolId, ConverterModule<any>>> = {
  'pdf-to-jpg': pdfToJpgModule,
  'pdf-to-png': pdfToPngModule,
  'pdf-to-docs': pdfToDocsModule,
  'pdf-to-md': pdfToMdModule,
  'docx-to-pdf': docxToPdfModule,
  'docx-to-md': docxToMdModule,
  'jpg-to-png': jpgToPngModule,
  'jpg-to-webp': jpgToWebpModule,
  'png-to-jpg': pngToJpgModule,
  'png-to-webp': pngToWebpModule,
  'webp-to-jpg': webpToJpgModule,
  'webp-to-png': webpToPngModule,
  'md-to-txt': mdToTxtModule,
  'txt-to-md': txtToMdModule,
  'svg-to-png': svgToPngModule,
  'svg-to-jpg': svgToJpgModule,
  'svg-to-webp': svgToWebpModule,
  'mp4-to-mp3': mp4ToMp3Module,
  'mp3-to-mp4': mp3ToMp4Module,
  'zip-to-tar': zipToTarModule,
  'tar-to-zip': tarToZipModule,
};

export function getConverterModule(
  id: ConverterToolId,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): ConverterModule<any> | null {
  return MODULE_REGISTRY[id] ?? null;
}

export function getRegisteredConverterIds(): ConverterToolId[] {
  return Object.keys(MODULE_REGISTRY) as ConverterToolId[];
}
