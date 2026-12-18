import type {
  ConverterToolId,
  FileFormat,
  FrequentShortcutId,
} from '../i18n/types';
import type { ImageToPdfPreset } from '../module/types';

export interface FrequentShortcut {
  id: FrequentShortcutId;
  converterId: ConverterToolId;
  sourceFormats: readonly FileFormat[];
  targetFormat: FileFormat;
  isScanner?: boolean;
  desktopOnly?: boolean;
  preset?: ImageToPdfPreset;
}

/**
 * Curated list of the most frequently searched conversion workflows,
 * grounded in industry usage patterns (iLovePDF, Smallpdf, Convertio)
 * and mapped directly to AnyConvert's local converter modules.
 *
 * - Mobile (< 640px): 6 balanced shortcuts (3 rows × 2 columns)
 * - Desktop (>= 640px): 10 balanced shortcuts (5 rows × 2 columns)
 */
export const FREQUENT_SHORTCUTS: readonly FrequentShortcut[] = [
  {
    id: 'scanner-pdf',
    converterId: 'jpg-to-pdf',
    sourceFormats: ['jpg', 'png'],
    targetFormat: 'pdf',
    isScanner: true,
    preset: {
      colorMode: 'bw-scanner',
      pageSize: 'a4',
      acceptFormats: ['jpg', 'png'],
      presetKey: 'scanner',
    },
  },
  {
    id: 'pdf-to-docs',
    converterId: 'pdf-to-docs',
    sourceFormats: ['pdf'],
    targetFormat: 'docx',
  },
  {
    id: 'docx-to-pdf',
    converterId: 'docx-to-pdf',
    sourceFormats: ['docx'],
    targetFormat: 'pdf',
  },
  {
    id: 'xlsx-to-pdf',
    converterId: 'xlsx-to-pdf',
    sourceFormats: ['xlsx'],
    targetFormat: 'pdf',
  },
  {
    id: 'pdf-to-jpg',
    converterId: 'pdf-to-jpg',
    sourceFormats: ['pdf'],
    targetFormat: 'jpg',
  },
  {
    id: 'pptx-to-pdf',
    converterId: 'pptx-to-pdf',
    sourceFormats: ['pptx'],
    targetFormat: 'pdf',
  },
  {
    id: 'mp4-to-mp3',
    converterId: 'mp4-to-mp3',
    sourceFormats: ['mp4'],
    targetFormat: 'mp3',
    desktopOnly: true,
  },
  {
    id: 'png-to-jpg',
    converterId: 'png-to-jpg',
    sourceFormats: ['png'],
    targetFormat: 'jpg',
    desktopOnly: true,
  },
  {
    id: 'webp-to-png',
    converterId: 'webp-to-png',
    sourceFormats: ['webp'],
    targetFormat: 'png',
    desktopOnly: true,
  },
  {
    id: 'rar-to-zip',
    converterId: 'rar-to-zip',
    sourceFormats: ['rar'],
    targetFormat: 'zip',
    desktopOnly: true,
  },
];
