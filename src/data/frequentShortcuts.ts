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
  preset?: ImageToPdfPreset;
}

/**
 * Curated list of the most frequently searched conversion workflows,
 * grounded in industry usage patterns (iLovePDF, Smallpdf, Convertio)
 * and mapped directly to AnyConvert's local converter modules.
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
];
