import type { ConverterToolId } from '../i18n/types';
import type { ConverterModule } from './types';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyConverterModule = ConverterModule<any>;
type ConverterModuleLoader = () => Promise<AnyConverterModule>;

const MODULE_LOADERS: Partial<Record<ConverterToolId, ConverterModuleLoader>> = {
  'pdf-to-jpg': () => import('./pdf/to_jpg').then((m) => m.pdfToJpgModule),
  'pdf-to-png': () => import('./pdf/to_png').then((m) => m.pdfToPngModule),
  'pdf-to-docs': () => import('./pdf/to_docs').then((m) => m.pdfToDocsModule),
  'pdf-to-md': () => import('./pdf/to_md').then((m) => m.pdfToMdModule),
  'docx-to-pdf': () => import('./docx/to_pdf').then((m) => m.docxToPdfModule),
  'docx-to-md': () => import('./docx/to_md').then((m) => m.docxToMdModule),
  'xlsx-to-csv': () => import('./xlsx/to_csv').then((m) => m.xlsxToCsvModule),
  'xlsx-to-pdf': () => import('./xlsx/to_pdf').then((m) => m.xlsxToPdfModule),
  'pptx-to-pdf': () => import('./pptx/to_pdf').then((m) => m.pptxToPdfModule),
  'pptx-to-jpg': () => import('./pptx/to_jpg').then((m) => m.pptxToJpgModule),
  'pptx-to-png': () => import('./pptx/to_png').then((m) => m.pptxToPngModule),
  'jpg-to-pdf': () => import('./image').then((m) => m.jpgToPdfModule),
  'jpg-to-png': () => import('./image').then((m) => m.jpgToPngModule),
  'jpg-to-webp': () => import('./image').then((m) => m.jpgToWebpModule),
  'jpg-to-avif': () => import('./image').then((m) => m.jpgToAvifModule),
  'jpg-to-ico': () => import('./image').then((m) => m.jpgToIcoModule),
  'png-to-pdf': () => import('./image').then((m) => m.pngToPdfModule),
  'png-to-jpg': () => import('./image').then((m) => m.pngToJpgModule),
  'png-to-webp': () => import('./image').then((m) => m.pngToWebpModule),
  'png-to-avif': () => import('./image').then((m) => m.pngToAvifModule),
  'png-to-ico': () => import('./image').then((m) => m.pngToIcoModule),
  'webp-to-pdf': () => import('./image').then((m) => m.webpToPdfModule),
  'webp-to-jpg': () => import('./image').then((m) => m.webpToJpgModule),
  'webp-to-png': () => import('./image').then((m) => m.webpToPngModule),
  'webp-to-avif': () => import('./image').then((m) => m.webpToAvifModule),
  'webp-to-ico': () => import('./image').then((m) => m.webpToIcoModule),
  'avif-to-pdf': () => import('./image').then((m) => m.avifToPdfModule),
  'avif-to-jpg': () => import('./image').then((m) => m.avifToJpgModule),
  'avif-to-png': () => import('./image').then((m) => m.avifToPngModule),
  'avif-to-webp': () => import('./image').then((m) => m.avifToWebpModule),
  'bmp-to-png': () => import('./image').then((m) => m.bmpToPngModule),
  'bmp-to-jpg': () => import('./image').then((m) => m.bmpToJpgModule),
  'bmp-to-webp': () => import('./image').then((m) => m.bmpToWebpModule),
  'bmp-to-pdf': () => import('./image').then((m) => m.bmpToPdfModule),
  'tiff-to-png': () => import('./image').then((m) => m.tiffToPngModule),
  'tiff-to-jpg': () => import('./image').then((m) => m.tiffToJpgModule),
  'tiff-to-webp': () => import('./image').then((m) => m.tiffToWebpModule),
  'tiff-to-pdf': () => import('./image').then((m) => m.tiffToPdfModule),
  'heic-to-jpg': () => import('./image').then((m) => m.heicToJpgModule),
  'heic-to-png': () => import('./image').then((m) => m.heicToPngModule),
  'heic-to-webp': () => import('./image').then((m) => m.heicToWebpModule),
  'heic-to-pdf': () => import('./image').then((m) => m.heicToPdfModule),
  'md-to-txt': () => import('./md/to_txt').then((m) => m.mdToTxtModule),
  'txt-to-md': () => import('./txt/to_md').then((m) => m.txtToMdModule),
  'txt-to-pdf': () => import('./txt/to_pdf').then((m) => m.txtToPdfModule),
  'txt-to-docx': () => import('./txt/to_docx').then((m) => m.txtToDocxModule),
  'csv-to-pdf': () => import('./csv/to_pdf').then((m) => m.csvToPdfModule),
  'csv-to-xlsx': () => import('./csv/to_xlsx').then((m) => m.csvToXlsxModule),
  'svg-to-png': () => import('./svg').then((m) => m.svgToPngModule),
  'svg-to-jpg': () => import('./svg').then((m) => m.svgToJpgModule),
  'svg-to-webp': () => import('./svg').then((m) => m.svgToWebpModule),
  'svg-to-avif': () => import('./svg').then((m) => m.svgToAvifModule),
  'svg-to-pdf': () => import('./svg').then((m) => m.svgToPdfModule),
  'svg-to-ico': () => import('./svg').then((m) => m.svgToIcoModule),
  'mp4-to-mp3': () => import('./mp4/to_mp3').then((m) => m.mp4ToMp3Module),
  'mp4-to-webp': () => import('./mp4/to_webp').then((m) => m.mp4ToWebpModule),
  'mp3-to-mp4': () => import('./mp3/to_mp4').then((m) => m.mp3ToMp4Module),
  'mp3-to-wav': () => import('./mp3/to_wav').then((m) => m.mp3ToWavModule),
  'wav-to-mp3': () => import('./wav/to_mp3').then((m) => m.wavToMp3Module),
  'zip-to-tar': () => import('./archive').then((m) => m.zipToTarModule),
  'zip-to-rar': () => import('./archive').then((m) => m.zipToRarModule),
  'rar-to-zip': () => import('./archive').then((m) => m.rarToZipModule),
  'rar-to-tar': () => import('./archive').then((m) => m.rarToTarModule),
  'tar-to-zip': () => import('./archive').then((m) => m.tarToZipModule),
  'tar-to-rar': () => import('./archive').then((m) => m.tarToRarModule),
  '7z-to-zip': () => import('./archive').then((m) => m.sevenzToZipModule),
  '7z-to-tar': () => import('./archive').then((m) => m.sevenzToTarModule),
  'json-to-yaml': () => import('./data').then((m) => m.jsonToYamlModule),
  'json-to-xml': () => import('./data').then((m) => m.jsonToXmlModule),
  'json-to-csv': () => import('./data').then((m) => m.jsonToCsvModule),
  'json-to-xlsx': () => import('./data').then((m) => m.jsonToXlsxModule),
  'yaml-to-json': () => import('./data').then((m) => m.yamlToJsonModule),
  'xml-to-json': () => import('./data').then((m) => m.xmlToJsonModule),
  'csv-to-json': () => import('./data').then((m) => m.csvToJsonModule),
  'xlsx-to-json': () => import('./data').then((m) => m.xlsxToJsonModule),
  'epub-to-pdf': () => import('./epub').then((m) => m.epubToPdfModule),
  'epub-to-txt': () => import('./epub').then((m) => m.epubToTxtModule),
  'epub-to-md': () => import('./epub').then((m) => m.epubToMdModule),
  'md-to-epub': () => import('./epub').then((m) => m.mdToEpubModule),
  'txt-to-epub': () => import('./epub').then((m) => m.txtToEpubModule),
  'mp4-to-wav': () => import('./audio').then((m) => m.mp4ToWavModule),
  'wav-to-flac': () => import('./audio').then((m) => m.wavToFlacModule),
  'm4a-to-mp3': () => import('./audio').then((m) => m.m4aToMp3Module),
  'm4a-to-wav': () => import('./audio').then((m) => m.m4aToWavModule),
  'flac-to-mp3': () => import('./audio').then((m) => m.flacToMp3Module),
  'flac-to-wav': () => import('./audio').then((m) => m.flacToWavModule),
  'ogg-to-mp3': () => import('./audio').then((m) => m.oggToMp3Module),
  'ogg-to-wav': () => import('./audio').then((m) => m.oggToWavModule),
};

const resolvedModules = new Map<ConverterToolId, AnyConverterModule>();
const inflightLoads = new Map<ConverterToolId, Promise<AnyConverterModule | null>>();

export function hasConverterModule(id: ConverterToolId): boolean {
  return Boolean(MODULE_LOADERS[id]);
}

export function getCachedConverterModule(
  id: ConverterToolId,
): AnyConverterModule | null {
  return resolvedModules.get(id) ?? null;
}

export function loadConverterModule(
  id: ConverterToolId,
): Promise<AnyConverterModule | null> {
  const cached = resolvedModules.get(id);
  if (cached) {
    return Promise.resolve(cached);
  }

  const inflight = inflightLoads.get(id);
  if (inflight) {
    return inflight;
  }

  const loader = MODULE_LOADERS[id];
  if (!loader) {
    return Promise.resolve(null);
  }

  const promise = loader()
    .then((mod) => {
      resolvedModules.set(id, mod);
      inflightLoads.delete(id);
      return mod;
    })
    .catch((err) => {
      inflightLoads.delete(id);
      throw err;
    });

  inflightLoads.set(id, promise);
  return promise;
}

export function getRegisteredConverterIds(): ConverterToolId[] {
  return Object.keys(MODULE_LOADERS) as ConverterToolId[];
}

export function clearConverterModuleCache(): void {
  resolvedModules.clear();
  inflightLoads.clear();
}
