import type { ConverterModule } from '../types';
import {
  type ArchiveConversionOptions,
  convertTarToZip,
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

export const tarToZipModule: ConverterModule<ArchiveConversionOptions> = {
  id: 'tar-to-zip',
  modulePath: 'module/archive/tar_to_zip',
  sourceFormat: 'tar',
  targetFormat: 'zip',
  accept: getArchiveFormatMeta('tar').accept,
  convert: convertTarToZip,
  View: createArchiveConverterView('tar', 'zip'),
};
