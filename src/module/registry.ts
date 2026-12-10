import type { ConverterToolId } from '../i18n/types';
import {
  rarToTarModule,
  rarToZipModule,
  tarToRarModule,
  tarToZipModule,
  zipToRarModule,
  zipToTarModule,
} from './archive';
import { csvToPdfModule } from './csv/to_pdf';
import { csvToXlsxModule } from './csv/to_xlsx';
import { docxToMdModule } from './docx/to_md';
import { docxToPdfModule } from './docx/to_pdf';
import {
  avifToJpgModule,
  avifToPdfModule,
  avifToPngModule,
  avifToWebpModule,
  jpgToAvifModule,
  jpgToPdfModule,
  jpgToPngModule,
  jpgToWebpModule,
  pngToAvifModule,
  pngToJpgModule,
  pngToPdfModule,
  pngToWebpModule,
  webpToJpgModule,
  webpToPngModule,
} from './image';
import { mdToTxtModule } from './md/to_txt';
import { mp3ToMp4Module } from './mp3/to_mp4';
import { mp3ToWavModule } from './mp3/to_wav';
import { mp4ToMp3Module } from './mp4/to_mp3';
import { mp4ToWebpModule } from './mp4/to_webp';
import { pdfToDocsModule } from './pdf/to_docs';
import { pdfToJpgModule } from './pdf/to_jpg';
import { pdfToMdModule } from './pdf/to_md';
import { pdfToPngModule } from './pdf/to_png';
import { pptxToJpgModule } from './pptx/to_jpg';
import { pptxToPdfModule } from './pptx/to_pdf';
import { pptxToPngModule } from './pptx/to_png';
import { svgToJpgModule, svgToPngModule, svgToWebpModule } from './svg';
import { txtToDocxModule } from './txt/to_docx';
import { txtToMdModule } from './txt/to_md';
import { txtToPdfModule } from './txt/to_pdf';
import type { ConverterModule } from './types';
import { wavToMp3Module } from './wav/to_mp3';
import { xlsxToCsvModule } from './xlsx/to_csv';
import { xlsxToPdfModule } from './xlsx/to_pdf';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const MODULE_REGISTRY: Partial<Record<ConverterToolId, ConverterModule<any>>> = {
  'pdf-to-jpg': pdfToJpgModule,
  'pdf-to-png': pdfToPngModule,
  'pdf-to-docs': pdfToDocsModule,
  'pdf-to-md': pdfToMdModule,
  'docx-to-pdf': docxToPdfModule,
  'docx-to-md': docxToMdModule,
  'xlsx-to-csv': xlsxToCsvModule,
  'xlsx-to-pdf': xlsxToPdfModule,
  'pptx-to-pdf': pptxToPdfModule,
  'pptx-to-jpg': pptxToJpgModule,
  'pptx-to-png': pptxToPngModule,
  'jpg-to-pdf': jpgToPdfModule,
  'jpg-to-png': jpgToPngModule,
  'jpg-to-webp': jpgToWebpModule,
  'jpg-to-avif': jpgToAvifModule,
  'png-to-pdf': pngToPdfModule,
  'png-to-jpg': pngToJpgModule,
  'png-to-webp': pngToWebpModule,
  'png-to-avif': pngToAvifModule,
  'webp-to-jpg': webpToJpgModule,
  'webp-to-png': webpToPngModule,
  'avif-to-pdf': avifToPdfModule,
  'avif-to-jpg': avifToJpgModule,
  'avif-to-png': avifToPngModule,
  'avif-to-webp': avifToWebpModule,
  'md-to-txt': mdToTxtModule,
  'txt-to-md': txtToMdModule,
  'txt-to-pdf': txtToPdfModule,
  'txt-to-docx': txtToDocxModule,
  'csv-to-pdf': csvToPdfModule,
  'csv-to-xlsx': csvToXlsxModule,
  'svg-to-png': svgToPngModule,
  'svg-to-jpg': svgToJpgModule,
  'svg-to-webp': svgToWebpModule,
  'mp4-to-mp3': mp4ToMp3Module,
  'mp4-to-webp': mp4ToWebpModule,
  'mp3-to-mp4': mp3ToMp4Module,
  'mp3-to-wav': mp3ToWavModule,
  'wav-to-mp3': wavToMp3Module,
  'zip-to-tar': zipToTarModule,
  'zip-to-rar': zipToRarModule,
  'rar-to-zip': rarToZipModule,
  'rar-to-tar': rarToTarModule,
  'tar-to-zip': tarToZipModule,
  'tar-to-rar': tarToRarModule,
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
