import type { ConverterModule } from '../types';
import {
  type ArchiveConversionOptions,
  convertRarToTar,
  convertRarToZip,
  convertTarToRar,
  convertTarToZip,
  convertZipToRar,
  convertZipToTar,
  getArchiveFormatMeta,
} from './shared/archiveConverter';
import { createArchiveConverterView } from './shared/ArchiveConverterView';

export const zipToTarModule: ConverterModule<ArchiveConversionOptions> = {
  id: 'zip-to-tar',
  modulePath: 'module/archive/zip_to_tar',
  sourceFormat: 'zip',
  targetFormat: 'tar',
  accept: getArchiveFormatMeta('zip').accept,
  convert: convertZipToTar,
  View: createArchiveConverterView('zip', 'tar'),
};

export const zipToRarModule: ConverterModule<ArchiveConversionOptions> = {
  id: 'zip-to-rar',
  modulePath: 'module/archive/zip_to_rar',
  sourceFormat: 'zip',
  targetFormat: 'rar',
  accept: getArchiveFormatMeta('zip').accept,
  convert: convertZipToRar,
  View: createArchiveConverterView('zip', 'rar'),
};

export const tarToZipModule: ConverterModule<ArchiveConversionOptions> = {
  id: 'tar-to-zip',
  modulePath: 'module/archive/tar_to_zip',
  sourceFormat: 'tar',
  targetFormat: 'zip',
  accept: getArchiveFormatMeta('tar').accept,
  convert: convertTarToZip,
  View: createArchiveConverterView('tar', 'zip'),
};

export const tarToRarModule: ConverterModule<ArchiveConversionOptions> = {
  id: 'tar-to-rar',
  modulePath: 'module/archive/tar_to_rar',
  sourceFormat: 'tar',
  targetFormat: 'rar',
  accept: getArchiveFormatMeta('tar').accept,
  convert: convertTarToRar,
  View: createArchiveConverterView('tar', 'rar'),
};

export const rarToZipModule: ConverterModule<ArchiveConversionOptions> = {
  id: 'rar-to-zip',
  modulePath: 'module/archive/rar_to_zip',
  sourceFormat: 'rar',
  targetFormat: 'zip',
  accept: getArchiveFormatMeta('rar').accept,
  convert: convertRarToZip,
  View: createArchiveConverterView('rar', 'zip'),
};

export const rarToTarModule: ConverterModule<ArchiveConversionOptions> = {
  id: 'rar-to-tar',
  modulePath: 'module/archive/rar_to_tar',
  sourceFormat: 'rar',
  targetFormat: 'tar',
  accept: getArchiveFormatMeta('rar').accept,
  convert: convertRarToTar,
  View: createArchiveConverterView('rar', 'tar'),
};
