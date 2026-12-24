import avifLogoAvif from '../img/optimized/logo_ext/avif-Clay.avif';
import avifLogo from '../img/optimized/logo_ext/avif-Clay.webp';
import bmpLogoAvif from '../img/optimized/logo_ext/bmp-Clay.avif';
import bmpLogo from '../img/optimized/logo_ext/bmp-Clay.webp';
import csvLogoAvif from '../img/optimized/logo_ext/csv-Clay.avif';
import csvLogo from '../img/optimized/logo_ext/csv-Clay.webp';
import docxLogoAvif from '../img/optimized/logo_ext/docx-Clay.avif';
import docxLogo from '../img/optimized/logo_ext/docx-Clay.webp';
import heicLogoAvif from '../img/optimized/logo_ext/heic-Clay.avif';
import heicLogo from '../img/optimized/logo_ext/heic-Clay.webp';
import icoLogoAvif from '../img/optimized/logo_ext/ico-Clay.avif';
import icoLogo from '../img/optimized/logo_ext/ico-Clay.webp';
import tiffLogoAvif from '../img/optimized/logo_ext/tiff-Clay.avif';
import tiffLogo from '../img/optimized/logo_ext/tiff-Clay.webp';
import jpgLogoAvif from '../img/optimized/logo_ext/jpg-Clay.avif';
import jpgLogo from '../img/optimized/logo_ext/jpg-Clay.webp';
import mdLogoAvif from '../img/optimized/logo_ext/md-Clay.avif';
import mdLogo from '../img/optimized/logo_ext/md-Clay.webp';
import mp3LogoAvif from '../img/optimized/logo_ext/mp3-clay.avif';
import mp3Logo from '../img/optimized/logo_ext/mp3-clay.webp';
import mp4LogoAvif from '../img/optimized/logo_ext/mp4-clay.avif';
import mp4Logo from '../img/optimized/logo_ext/mp4-clay.webp';
import pdfLogoAvif from '../img/optimized/logo_ext/pdf-Clay.avif';
import pdfLogo from '../img/optimized/logo_ext/pdf-Clay.webp';
import pngLogoAvif from '../img/optimized/logo_ext/png-Clay.avif';
import pngLogo from '../img/optimized/logo_ext/png-Clay.webp';
import pptxLogoAvif from '../img/optimized/logo_ext/pptx-Clay.avif';
import pptxLogo from '../img/optimized/logo_ext/pptx-Clay.webp';
import rarLogoAvif from '../img/optimized/logo_ext/rar-Clay.avif';
import rarLogo from '../img/optimized/logo_ext/rar-Clay.webp';
import svgLogoAvif from '../img/optimized/logo_ext/svg-Clay.avif';
import svgLogo from '../img/optimized/logo_ext/svg-Clay.webp';
import tarLogoAvif from '../img/optimized/logo_ext/tar-CLay.avif';
import tarLogo from '../img/optimized/logo_ext/tar-CLay.webp';
import txtLogoAvif from '../img/optimized/logo_ext/txt-Clay.avif';
import txtLogo from '../img/optimized/logo_ext/txt-Clay.webp';
import wavLogoAvif from '../img/optimized/logo_ext/wav-Clay.avif';
import wavLogo from '../img/optimized/logo_ext/wav-Clay.webp';
import webpLogoAvif from '../img/optimized/logo_ext/webp-clay.avif';
import webpLogo from '../img/optimized/logo_ext/webp-clay.webp';
import xlsxLogoAvif from '../img/optimized/logo_ext/xlsx-Clay.avif';
import xlsxLogo from '../img/optimized/logo_ext/xlsx-Clay.webp';
import zipLogoAvif from '../img/optimized/logo_ext/zip-Clay.avif';
import zipLogo from '../img/optimized/logo_ext/zip-Clay.webp';
import type {
  ConverterToolId,
  FileFormat,
  SourceCategory,
} from '../i18n/types';

export type ConverterStatus = 'available' | 'coming-soon';

export interface ExtensionAsset {
  src?: string;
  avifSrc?: string;
  label: string;
  fg: string;
  bg: string;
  border: string;
  imageComingSoon?: boolean;
}

export const EXTENSION_ASSETS: Record<FileFormat, ExtensionAsset> = {
  pdf: {
    src: pdfLogo,
    avifSrc: pdfLogoAvif,
    label: 'PDF',
    fg: 'var(--ext-pdf-fg)',
    bg: 'var(--ext-pdf-bg)',
    border: 'var(--ext-pdf-border)',
  },
  docx: {
    src: docxLogo,
    avifSrc: docxLogoAvif,
    label: 'DOCX',
    fg: 'var(--ext-docx-fg)',
    bg: 'var(--ext-docx-bg)',
    border: 'var(--ext-docx-border)',
  },
  xlsx: {
    src: xlsxLogo,
    avifSrc: xlsxLogoAvif,
    label: 'XLSX',
    fg: 'var(--ext-xlsx-fg)',
    bg: 'var(--ext-xlsx-bg)',
    border: 'var(--ext-xlsx-border)',
  },
  pptx: {
    src: pptxLogo,
    avifSrc: pptxLogoAvif,
    label: 'PPTX',
    fg: 'var(--ext-pptx-fg)',
    bg: 'var(--ext-pptx-bg)',
    border: 'var(--ext-pptx-border)',
  },
  jpg: {
    src: jpgLogo,
    avifSrc: jpgLogoAvif,
    label: 'JPG',
    fg: 'var(--ext-jpg-fg)',
    bg: 'var(--ext-jpg-bg)',
    border: 'var(--ext-jpg-border)',
  },
  png: {
    src: pngLogo,
    avifSrc: pngLogoAvif,
    label: 'PNG',
    fg: 'var(--ext-png-fg)',
    bg: 'var(--ext-png-bg)',
    border: 'var(--ext-png-border)',
  },
  md: {
    src: mdLogo,
    avifSrc: mdLogoAvif,
    label: 'MD',
    fg: 'var(--ext-md-fg)',
    bg: 'var(--ext-md-bg)',
    border: 'var(--ext-md-border)',
  },
  webp: {
    src: webpLogo,
    avifSrc: webpLogoAvif,
    label: 'WEBP',
    fg: 'var(--ext-webp-fg)',
    bg: 'var(--ext-webp-bg)',
    border: 'var(--ext-webp-border)',
  },
  avif: {
    src: avifLogo,
    avifSrc: avifLogoAvif,
    label: 'AVIF',
    fg: 'var(--ext-avif-fg)',
    bg: 'var(--ext-avif-bg)',
    border: 'var(--ext-avif-border)',
  },
  bmp: {
    src: bmpLogo,
    avifSrc: bmpLogoAvif,
    label: 'BMP',
    fg: 'var(--ext-bmp-fg)',
    bg: 'var(--ext-bmp-bg)',
    border: 'var(--ext-bmp-border)',
  },
  tiff: {
    src: tiffLogo,
    avifSrc: tiffLogoAvif,
    label: 'TIFF',
    fg: 'var(--ext-tiff-fg)',
    bg: 'var(--ext-tiff-bg)',
    border: 'var(--ext-tiff-border)',
  },
  heic: {
    src: heicLogo,
    avifSrc: heicLogoAvif,
    label: 'HEIC',
    fg: 'var(--ext-heic-fg)',
    bg: 'var(--ext-heic-bg)',
    border: 'var(--ext-heic-border)',
  },
  ico: {
    src: icoLogo,
    avifSrc: icoLogoAvif,
    label: 'ICO',
    fg: 'var(--ext-ico-fg)',
    bg: 'var(--ext-ico-bg)',
    border: 'var(--ext-ico-border)',
  },
  txt: {
    src: txtLogo,
    avifSrc: txtLogoAvif,
    label: 'TXT',
    fg: 'var(--ext-txt-fg)',
    bg: 'var(--ext-txt-bg)',
    border: 'var(--ext-txt-border)',
  },
  csv: {
    src: csvLogo,
    avifSrc: csvLogoAvif,
    label: 'CSV',
    fg: 'var(--ext-csv-fg)',
    bg: 'var(--ext-csv-bg)',
    border: 'var(--ext-csv-border)',
  },
  svg: {
    src: svgLogo,
    avifSrc: svgLogoAvif,
    label: 'SVG',
    fg: 'var(--ext-svg-fg)',
    bg: 'var(--ext-svg-bg)',
    border: 'var(--ext-svg-border)',
  },
  mp3: {
    src: mp3Logo,
    avifSrc: mp3LogoAvif,
    label: 'MP3',
    fg: 'var(--ext-mp3-fg)',
    bg: 'var(--ext-mp3-bg)',
    border: 'var(--ext-mp3-border)',
  },
  mp4: {
    src: mp4Logo,
    avifSrc: mp4LogoAvif,
    label: 'MP4',
    fg: 'var(--ext-mp4-fg)',
    bg: 'var(--ext-mp4-bg)',
    border: 'var(--ext-mp4-border)',
  },
  wav: {
    src: wavLogo,
    avifSrc: wavLogoAvif,
    label: 'WAV',
    fg: 'var(--ext-wav-fg)',
    bg: 'var(--ext-wav-bg)',
    border: 'var(--ext-wav-border)',
  },
  zip: {
    src: zipLogo,
    avifSrc: zipLogoAvif,
    label: 'ZIP',
    fg: 'var(--ext-zip-fg)',
    bg: 'var(--ext-zip-bg)',
    border: 'var(--ext-zip-border)',
  },
  rar: {
    src: rarLogo,
    avifSrc: rarLogoAvif,
    label: 'RAR',
    fg: 'var(--ext-rar-fg)',
    bg: 'var(--ext-rar-bg)',
    border: 'var(--ext-rar-border)',
  },
  tar: {
    src: tarLogo,
    avifSrc: tarLogoAvif,
    label: 'TAR',
    fg: 'var(--ext-tar-fg)',
    bg: 'var(--ext-tar-bg)',
    border: 'var(--ext-tar-border)',
  },
};

export interface ConverterItem {
  id: ConverterToolId;
  category: SourceCategory;
  sourceFormat: FileFormat;
  targetFormat: FileFormat;
  label: string;
  status: ConverterStatus;
  searchKeywords?: readonly string[];
  engineModule?: string;
}

export const MAX_VISIBLE_FILE_TYPES = 4;

export type SourceCategoryGroupId =
  | 'documents'
  | 'images'
  | 'media'
  | 'archives';

export interface SourceCategoryGroup {
  id: SourceCategoryGroupId;
  formats: readonly SourceCategory[];
}

export const SOURCE_FILE_TYPE_GROUPS: readonly SourceCategoryGroup[] = [
  {
    id: 'documents',
    formats: ['pdf', 'docx', 'xlsx', 'pptx', 'md', 'txt', 'csv'],
  },
  {
    id: 'images',
    formats: ['jpg', 'png', 'webp', 'avif', 'bmp', 'tiff', 'heic', 'svg'],
  },
  {
    id: 'media',
    formats: ['mp3', 'mp4', 'wav'],
  },
  {
    id: 'archives',
    formats: ['zip', 'rar', 'tar'],
  },
];

export const ALL_SOURCE_FILE_TYPES: readonly SourceCategory[] = [
  'pdf',
  'docx',
  'xlsx',
  'pptx',
  'jpg',
  'png',
  'webp',
  'avif',
  'bmp',
  'tiff',
  'heic',
  'md',
  'txt',
  'csv',
  'svg',
  'mp3',
  'mp4',
  'wav',
  'zip',
  'rar',
  'tar',
];

export const SOURCE_FILE_TYPES: readonly SourceCategory[] = [
  'pdf',
  'docx',
  'jpg',
  'png',
];

/**
 * Toggles an extension inside the checklist while enforcing at most `maxCount`
 * displayed extensions. Checking a new extension when already at capacity
 * replaces the oldest selected one (FIFO).
 */
export function toggleVisibleCategory(
  current: readonly SourceCategory[],
  target: SourceCategory,
  maxCount = MAX_VISIBLE_FILE_TYPES,
): SourceCategory[] {
  if (current.includes(target)) {
    if (current.length <= 1) {
      return [...current];
    }
    return current.filter((item) => item !== target);
  }

  if (current.length < maxCount) {
    return [...current, target];
  }

  return [...current.slice(current.length - maxCount + 1), target];
}

export const CONVERTERS: readonly ConverterItem[] = [
  {
    id: 'pdf-to-jpg',
    category: 'pdf',
    sourceFormat: 'pdf',
    targetFormat: 'jpg',
    label: 'PDF to JPG',
    status: 'available',
    searchKeywords: ['jpeg', 'image'],
    engineModule: 'module/pdf/to_jpg',
  },
  {
    id: 'pdf-to-png',
    category: 'pdf',
    sourceFormat: 'pdf',
    targetFormat: 'png',
    label: 'PDF to PNG',
    status: 'available',
    searchKeywords: ['image'],
    engineModule: 'module/pdf/to_png',
  },
  {
    id: 'pdf-to-docs',
    category: 'pdf',
    sourceFormat: 'pdf',
    targetFormat: 'docx',
    label: 'PDF to DOCX',
    status: 'available',
    searchKeywords: ['docx', 'docs', 'word'],
    engineModule: 'module/pdf/to_docs',
  },
  {
    id: 'pdf-to-md',
    category: 'pdf',
    sourceFormat: 'pdf',
    targetFormat: 'md',
    label: 'PDF to MD',
    status: 'available',
    searchKeywords: ['markdown'],
    engineModule: 'module/pdf/to_md',
  },
  {
    id: 'docx-to-pdf',
    category: 'docx',
    sourceFormat: 'docx',
    targetFormat: 'pdf',
    label: 'DOCX to PDF',
    status: 'available',
    searchKeywords: ['docs', 'word'],
    engineModule: 'module/docx/to_pdf',
  },
  {
    id: 'docx-to-md',
    category: 'docx',
    sourceFormat: 'docx',
    targetFormat: 'md',
    label: 'DOCX to MD',
    status: 'available',
    searchKeywords: ['docs', 'markdown'],
    engineModule: 'module/docx/to_md',
  },
  {
    id: 'xlsx-to-csv',
    category: 'xlsx',
    sourceFormat: 'xlsx',
    targetFormat: 'csv',
    label: 'XLSX to CSV',
    status: 'available',
    searchKeywords: ['excel', 'spreadsheet', 'table', 'data'],
    engineModule: 'module/xlsx/to_csv',
  },
  {
    id: 'xlsx-to-pdf',
    category: 'xlsx',
    sourceFormat: 'xlsx',
    targetFormat: 'pdf',
    label: 'XLSX to PDF',
    status: 'available',
    searchKeywords: ['excel', 'spreadsheet', 'table', 'document', 'documented', 'dokumen', 'laporan'],
    engineModule: 'module/xlsx/to_pdf',
  },
  {
    id: 'pptx-to-pdf',
    category: 'pptx',
    sourceFormat: 'pptx',
    targetFormat: 'pdf',
    label: 'PPTX to PDF',
    status: 'available',
    searchKeywords: ['powerpoint', 'presentation', 'slides', 'ppt', 'document'],
    engineModule: 'module/pptx/to_pdf',
  },
  {
    id: 'pptx-to-jpg',
    category: 'pptx',
    sourceFormat: 'pptx',
    targetFormat: 'jpg',
    label: 'PPTX to JPG',
    status: 'available',
    searchKeywords: ['powerpoint', 'presentation', 'slides', 'ppt', 'jpeg', 'image'],
    engineModule: 'module/pptx/to_jpg',
  },
  {
    id: 'pptx-to-png',
    category: 'pptx',
    sourceFormat: 'pptx',
    targetFormat: 'png',
    label: 'PPTX to PNG',
    status: 'available',
    searchKeywords: ['powerpoint', 'presentation', 'slides', 'ppt', 'image'],
    engineModule: 'module/pptx/to_png',
  },
  {
    id: 'jpg-to-pdf',
    category: 'jpg',
    sourceFormat: 'jpg',
    targetFormat: 'pdf',
    label: 'JPG to PDF',
    status: 'available',
    searchKeywords: ['jpeg', 'image', 'document', 'dokumen', 'scan', 'scanner', 'foto', 'photo'],
    engineModule: 'module/image/jpg_to_pdf',
  },
  {
    id: 'jpg-to-png',
    category: 'jpg',
    sourceFormat: 'jpg',
    targetFormat: 'png',
    label: 'JPG to PNG',
    status: 'available',
    searchKeywords: ['jpeg', 'image'],
    engineModule: 'module/image/jpg_to_png',
  },
  {
    id: 'jpg-to-webp',
    category: 'jpg',
    sourceFormat: 'jpg',
    targetFormat: 'webp',
    label: 'JPG to WEBP',
    status: 'available',
    searchKeywords: ['jpeg', 'image', 'webp'],
    engineModule: 'module/image/jpg_to_webp',
  },
  {
    id: 'jpg-to-avif',
    category: 'jpg',
    sourceFormat: 'jpg',
    targetFormat: 'avif',
    label: 'JPG to AVIF',
    status: 'available',
    searchKeywords: ['jpeg', 'image', 'avif'],
    engineModule: 'module/image/jpg_to_avif',
  },
  {
    id: 'jpg-to-ico',
    category: 'jpg',
    sourceFormat: 'jpg',
    targetFormat: 'ico',
    label: 'JPG to ICO',
    status: 'available',
    searchKeywords: ['jpeg', 'image', 'favicon', 'icon'],
    engineModule: 'module/image/jpg_to_ico',
  },
  {
    id: 'png-to-pdf',
    category: 'png',
    sourceFormat: 'png',
    targetFormat: 'pdf',
    label: 'PNG to PDF',
    status: 'available',
    searchKeywords: ['image', 'document', 'dokumen', 'scan', 'scanner', 'foto', 'photo'],
    engineModule: 'module/image/png_to_pdf',
  },
  {
    id: 'png-to-jpg',
    category: 'png',
    sourceFormat: 'png',
    targetFormat: 'jpg',
    label: 'PNG to JPG',
    status: 'available',
    searchKeywords: ['jpeg', 'image'],
    engineModule: 'module/image/png_to_jpg',
  },
  {
    id: 'png-to-webp',
    category: 'png',
    sourceFormat: 'png',
    targetFormat: 'webp',
    label: 'PNG to WEBP',
    status: 'available',
    searchKeywords: ['image', 'webp'],
    engineModule: 'module/image/png_to_webp',
  },
  {
    id: 'png-to-avif',
    category: 'png',
    sourceFormat: 'png',
    targetFormat: 'avif',
    label: 'PNG to AVIF',
    status: 'available',
    searchKeywords: ['image', 'avif'],
    engineModule: 'module/image/png_to_avif',
  },
  {
    id: 'png-to-ico',
    category: 'png',
    sourceFormat: 'png',
    targetFormat: 'ico',
    label: 'PNG to ICO',
    status: 'available',
    searchKeywords: ['image', 'favicon', 'icon'],
    engineModule: 'module/image/png_to_ico',
  },
  {
    id: 'webp-to-pdf',
    category: 'webp',
    sourceFormat: 'webp',
    targetFormat: 'pdf',
    label: 'WEBP to PDF',
    status: 'available',
    searchKeywords: ['image', 'document', 'scan', 'scanner'],
    engineModule: 'module/image/webp_to_pdf',
  },
  {
    id: 'webp-to-png',
    category: 'webp',
    sourceFormat: 'webp',
    targetFormat: 'png',
    label: 'WEBP to PNG',
    status: 'available',
    searchKeywords: ['image'],
    engineModule: 'module/image/webp_to_png',
  },
  {
    id: 'webp-to-jpg',
    category: 'webp',
    sourceFormat: 'webp',
    targetFormat: 'jpg',
    label: 'WEBP to JPG',
    status: 'available',
    searchKeywords: ['jpeg', 'image'],
    engineModule: 'module/image/webp_to_jpg',
  },
  {
    id: 'webp-to-avif',
    category: 'webp',
    sourceFormat: 'webp',
    targetFormat: 'avif',
    label: 'WEBP to AVIF',
    status: 'available',
    searchKeywords: ['image', 'avif'],
    engineModule: 'module/image/webp_to_avif',
  },
  {
    id: 'webp-to-ico',
    category: 'webp',
    sourceFormat: 'webp',
    targetFormat: 'ico',
    label: 'WEBP to ICO',
    status: 'available',
    searchKeywords: ['image', 'favicon', 'icon'],
    engineModule: 'module/image/webp_to_ico',
  },
  {
    id: 'avif-to-pdf',
    category: 'avif',
    sourceFormat: 'avif',
    targetFormat: 'pdf',
    label: 'AVIF to PDF',
    status: 'available',
    searchKeywords: ['image', 'document', 'scan', 'scanner'],
    engineModule: 'module/image/avif_to_pdf',
  },
  {
    id: 'avif-to-jpg',
    category: 'avif',
    sourceFormat: 'avif',
    targetFormat: 'jpg',
    label: 'AVIF to JPG',
    status: 'available',
    searchKeywords: ['jpeg', 'image'],
    engineModule: 'module/image/avif_to_jpg',
  },
  {
    id: 'avif-to-png',
    category: 'avif',
    sourceFormat: 'avif',
    targetFormat: 'png',
    label: 'AVIF to PNG',
    status: 'available',
    searchKeywords: ['image'],
    engineModule: 'module/image/avif_to_png',
  },
  {
    id: 'avif-to-webp',
    category: 'avif',
    sourceFormat: 'avif',
    targetFormat: 'webp',
    label: 'AVIF to WEBP',
    status: 'available',
    searchKeywords: ['image', 'webp'],
    engineModule: 'module/image/avif_to_webp',
  },
  {
    id: 'bmp-to-png',
    category: 'bmp',
    sourceFormat: 'bmp',
    targetFormat: 'png',
    label: 'BMP to PNG',
    status: 'available',
    searchKeywords: ['bitmap', 'image'],
    engineModule: 'module/image/bmp_to_png',
  },
  {
    id: 'bmp-to-jpg',
    category: 'bmp',
    sourceFormat: 'bmp',
    targetFormat: 'jpg',
    label: 'BMP to JPG',
    status: 'available',
    searchKeywords: ['bitmap', 'jpeg', 'image'],
    engineModule: 'module/image/bmp_to_jpg',
  },
  {
    id: 'bmp-to-webp',
    category: 'bmp',
    sourceFormat: 'bmp',
    targetFormat: 'webp',
    label: 'BMP to WEBP',
    status: 'available',
    searchKeywords: ['bitmap', 'image', 'webp'],
    engineModule: 'module/image/bmp_to_webp',
  },
  {
    id: 'bmp-to-pdf',
    category: 'bmp',
    sourceFormat: 'bmp',
    targetFormat: 'pdf',
    label: 'BMP to PDF',
    status: 'available',
    searchKeywords: ['bitmap', 'image', 'document'],
    engineModule: 'module/image/bmp_to_pdf',
  },
  {
    id: 'tiff-to-png',
    category: 'tiff',
    sourceFormat: 'tiff',
    targetFormat: 'png',
    label: 'TIFF to PNG',
    status: 'available',
    searchKeywords: ['tif', 'image'],
    engineModule: 'module/image/tiff_to_png',
  },
  {
    id: 'tiff-to-jpg',
    category: 'tiff',
    sourceFormat: 'tiff',
    targetFormat: 'jpg',
    label: 'TIFF to JPG',
    status: 'available',
    searchKeywords: ['tif', 'jpeg', 'image'],
    engineModule: 'module/image/tiff_to_jpg',
  },
  {
    id: 'tiff-to-webp',
    category: 'tiff',
    sourceFormat: 'tiff',
    targetFormat: 'webp',
    label: 'TIFF to WEBP',
    status: 'available',
    searchKeywords: ['tif', 'image', 'webp'],
    engineModule: 'module/image/tiff_to_webp',
  },
  {
    id: 'tiff-to-pdf',
    category: 'tiff',
    sourceFormat: 'tiff',
    targetFormat: 'pdf',
    label: 'TIFF to PDF',
    status: 'available',
    searchKeywords: ['tif', 'image', 'document'],
    engineModule: 'module/image/tiff_to_pdf',
  },
  {
    id: 'heic-to-jpg',
    category: 'heic',
    sourceFormat: 'heic',
    targetFormat: 'jpg',
    label: 'HEIC to JPG',
    status: 'available',
    searchKeywords: ['heif', 'iphone', 'apple', 'jpeg', 'image', 'photo'],
    engineModule: 'module/image/heic_to_jpg',
  },
  {
    id: 'heic-to-png',
    category: 'heic',
    sourceFormat: 'heic',
    targetFormat: 'png',
    label: 'HEIC to PNG',
    status: 'available',
    searchKeywords: ['heif', 'iphone', 'apple', 'image', 'photo'],
    engineModule: 'module/image/heic_to_png',
  },
  {
    id: 'heic-to-webp',
    category: 'heic',
    sourceFormat: 'heic',
    targetFormat: 'webp',
    label: 'HEIC to WEBP',
    status: 'available',
    searchKeywords: ['heif', 'iphone', 'apple', 'image', 'webp'],
    engineModule: 'module/image/heic_to_webp',
  },
  {
    id: 'heic-to-pdf',
    category: 'heic',
    sourceFormat: 'heic',
    targetFormat: 'pdf',
    label: 'HEIC to PDF',
    status: 'available',
    searchKeywords: ['heif', 'iphone', 'apple', 'image', 'document'],
    engineModule: 'module/image/heic_to_pdf',
  },
  {
    id: 'md-to-txt',
    category: 'md',
    sourceFormat: 'md',
    targetFormat: 'txt',
    label: 'MD to TXT',
    status: 'available',
    searchKeywords: ['markdown', 'text', 'plain'],
    engineModule: 'module/md/to_txt',
  },
  {
    id: 'txt-to-md',
    category: 'txt',
    sourceFormat: 'txt',
    targetFormat: 'md',
    label: 'TXT to MD',
    status: 'available',
    searchKeywords: ['text', 'markdown'],
    engineModule: 'module/txt/to_md',
  },
  {
    id: 'txt-to-pdf',
    category: 'txt',
    sourceFormat: 'txt',
    targetFormat: 'pdf',
    label: 'TXT to PDF',
    status: 'available',
    searchKeywords: ['text', 'document'],
    engineModule: 'module/txt/to_pdf',
  },
  {
    id: 'txt-to-docx',
    category: 'txt',
    sourceFormat: 'txt',
    targetFormat: 'docx',
    label: 'TXT to DOCS',
    status: 'available',
    searchKeywords: ['text', 'word', 'docx'],
    engineModule: 'module/txt/to_docx',
  },
  {
    id: 'csv-to-xlsx',
    category: 'csv',
    sourceFormat: 'csv',
    targetFormat: 'xlsx',
    label: 'CSV to XLSX',
    status: 'available',
    searchKeywords: ['excel', 'spreadsheet', 'table', 'data'],
    engineModule: 'module/csv/to_xlsx',
  },
  {
    id: 'csv-to-pdf',
    category: 'csv',
    sourceFormat: 'csv',
    targetFormat: 'pdf',
    label: 'CSV to PDF',
    status: 'available',
    searchKeywords: ['table', 'data', 'spreadsheet'],
    engineModule: 'module/csv/to_pdf',
  },
  {
    id: 'svg-to-png',
    category: 'svg',
    sourceFormat: 'svg',
    targetFormat: 'png',
    label: 'SVG to PNG',
    status: 'available',
    searchKeywords: ['vector', 'image'],
    engineModule: 'module/svg/to_png',
  },
  {
    id: 'svg-to-jpg',
    category: 'svg',
    sourceFormat: 'svg',
    targetFormat: 'jpg',
    label: 'SVG to JPG',
    status: 'available',
    searchKeywords: ['vector', 'jpeg', 'image'],
    engineModule: 'module/svg/to_jpg',
  },
  {
    id: 'svg-to-webp',
    category: 'svg',
    sourceFormat: 'svg',
    targetFormat: 'webp',
    label: 'SVG to WEBP',
    status: 'available',
    searchKeywords: ['vector', 'image', 'webp'],
    engineModule: 'module/svg/to_webp',
  },
  {
    id: 'svg-to-avif',
    category: 'svg',
    sourceFormat: 'svg',
    targetFormat: 'avif',
    label: 'SVG to AVIF',
    status: 'available',
    searchKeywords: ['vector', 'image', 'avif'],
    engineModule: 'module/svg/to_avif',
  },
  {
    id: 'svg-to-pdf',
    category: 'svg',
    sourceFormat: 'svg',
    targetFormat: 'pdf',
    label: 'SVG to PDF',
    status: 'available',
    searchKeywords: ['vector', 'document'],
    engineModule: 'module/svg/to_pdf',
  },
  {
    id: 'svg-to-ico',
    category: 'svg',
    sourceFormat: 'svg',
    targetFormat: 'ico',
    label: 'SVG to ICO',
    status: 'available',
    searchKeywords: ['vector', 'favicon', 'icon'],
    engineModule: 'module/svg/to_ico',
  },
  {
    id: 'mp3-to-mp4',
    category: 'mp3',
    sourceFormat: 'mp3',
    targetFormat: 'mp4',
    label: 'MP3 to MP4',
    status: 'available',
    searchKeywords: ['audio', 'video'],
    engineModule: 'module/mp3/to_mp4',
  },
  {
    id: 'mp3-to-wav',
    category: 'mp3',
    sourceFormat: 'mp3',
    targetFormat: 'wav',
    label: 'MP3 to WAV',
    status: 'available',
    searchKeywords: ['audio', 'sound', 'pcm'],
    engineModule: 'module/mp3/to_wav',
  },
  {
    id: 'mp4-to-mp3',
    category: 'mp4',
    sourceFormat: 'mp4',
    targetFormat: 'mp3',
    label: 'MP4 to MP3',
    status: 'available',
    searchKeywords: ['video', 'audio', 'extract'],
    engineModule: 'module/mp4/to_mp3',
  },
  {
    id: 'mp4-to-webp',
    category: 'mp4',
    sourceFormat: 'mp4',
    targetFormat: 'webp',
    label: 'MP4 to WEBP',
    status: 'available',
    searchKeywords: ['video', 'animated', 'image'],
    engineModule: 'module/mp4/to_webp',
  },
  {
    id: 'wav-to-mp3',
    category: 'wav',
    sourceFormat: 'wav',
    targetFormat: 'mp3',
    label: 'WAV to MP3',
    status: 'available',
    searchKeywords: ['audio', 'sound', 'compress'],
    engineModule: 'module/wav/to_mp3',
  },
  {
    id: 'zip-to-tar',
    category: 'zip',
    sourceFormat: 'zip',
    targetFormat: 'tar',
    label: 'ZIP to TAR',
    status: 'available',
    searchKeywords: ['archive', 'compress', 'tarball'],
    engineModule: 'module/archive/zip_to_tar',
  },
  {
    id: 'zip-to-rar',
    category: 'zip',
    sourceFormat: 'zip',
    targetFormat: 'rar',
    label: 'ZIP to RAR',
    status: 'available',
    searchKeywords: ['archive', 'compress'],
    engineModule: 'module/archive/zip_to_rar',
  },
  {
    id: 'rar-to-zip',
    category: 'rar',
    sourceFormat: 'rar',
    targetFormat: 'zip',
    label: 'RAR to ZIP',
    status: 'available',
    searchKeywords: ['archive', 'compress', 'extract'],
    engineModule: 'module/archive/rar_to_zip',
  },
  {
    id: 'rar-to-tar',
    category: 'rar',
    sourceFormat: 'rar',
    targetFormat: 'tar',
    label: 'RAR to TAR',
    status: 'available',
    searchKeywords: ['archive', 'compress', 'tarball'],
    engineModule: 'module/archive/rar_to_tar',
  },
  {
    id: 'tar-to-zip',
    category: 'tar',
    sourceFormat: 'tar',
    targetFormat: 'zip',
    label: 'TAR to ZIP',
    status: 'available',
    searchKeywords: ['archive', 'compress', 'tarball'],
    engineModule: 'module/archive/tar_to_zip',
  },
  {
    id: 'tar-to-rar',
    category: 'tar',
    sourceFormat: 'tar',
    targetFormat: 'rar',
    label: 'TAR to RAR',
    status: 'available',
    searchKeywords: ['archive', 'compress', 'tarball'],
    engineModule: 'module/archive/tar_to_rar',
  },
];
