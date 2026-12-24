import type { ConverterModule } from '../types';
import {
  DATA_FORMAT_META,
  type DataConversionOptions,
  convertDataFile,
} from './shared/dataConverter';
import { createDataConverterView } from './shared/DataConverterView';

export const jsonToYamlModule: ConverterModule<DataConversionOptions> = {
  id: 'json-to-yaml',
  modulePath: 'module/data/json_to_yaml',
  sourceFormat: 'json',
  targetFormat: 'yaml',
  accept: DATA_FORMAT_META.json.accept,
  convert: (file, options, onProgress, signal) =>
    convertDataFile(file, 'json', 'yaml', options, onProgress, signal),
  View: createDataConverterView('json', 'yaml'),
};

export const jsonToXmlModule: ConverterModule<DataConversionOptions> = {
  id: 'json-to-xml',
  modulePath: 'module/data/json_to_xml',
  sourceFormat: 'json',
  targetFormat: 'xml',
  accept: DATA_FORMAT_META.json.accept,
  convert: (file, options, onProgress, signal) =>
    convertDataFile(file, 'json', 'xml', options, onProgress, signal),
  View: createDataConverterView('json', 'xml'),
};

export const jsonToCsvModule: ConverterModule<DataConversionOptions> = {
  id: 'json-to-csv',
  modulePath: 'module/data/json_to_csv',
  sourceFormat: 'json',
  targetFormat: 'csv',
  accept: DATA_FORMAT_META.json.accept,
  convert: (file, options, onProgress, signal) =>
    convertDataFile(file, 'json', 'csv', options, onProgress, signal),
  View: createDataConverterView('json', 'csv'),
};

export const jsonToXlsxModule: ConverterModule<DataConversionOptions> = {
  id: 'json-to-xlsx',
  modulePath: 'module/data/json_to_xlsx',
  sourceFormat: 'json',
  targetFormat: 'xlsx',
  accept: DATA_FORMAT_META.json.accept,
  convert: (file, options, onProgress, signal) =>
    convertDataFile(file, 'json', 'xlsx', options, onProgress, signal),
  View: createDataConverterView('json', 'xlsx'),
};

export const yamlToJsonModule: ConverterModule<DataConversionOptions> = {
  id: 'yaml-to-json',
  modulePath: 'module/data/yaml_to_json',
  sourceFormat: 'yaml',
  targetFormat: 'json',
  accept: DATA_FORMAT_META.yaml.accept,
  convert: (file, options, onProgress, signal) =>
    convertDataFile(file, 'yaml', 'json', options, onProgress, signal),
  View: createDataConverterView('yaml', 'json'),
};

export const xmlToJsonModule: ConverterModule<DataConversionOptions> = {
  id: 'xml-to-json',
  modulePath: 'module/data/xml_to_json',
  sourceFormat: 'xml',
  targetFormat: 'json',
  accept: DATA_FORMAT_META.xml.accept,
  convert: (file, options, onProgress, signal) =>
    convertDataFile(file, 'xml', 'json', options, onProgress, signal),
  View: createDataConverterView('xml', 'json'),
};

export const csvToJsonModule: ConverterModule<DataConversionOptions> = {
  id: 'csv-to-json',
  modulePath: 'module/data/csv_to_json',
  sourceFormat: 'csv',
  targetFormat: 'json',
  accept: DATA_FORMAT_META.csv.accept,
  convert: (file, options, onProgress, signal) =>
    convertDataFile(file, 'csv', 'json', options, onProgress, signal),
  View: createDataConverterView('csv', 'json'),
};

export const xlsxToJsonModule: ConverterModule<DataConversionOptions> = {
  id: 'xlsx-to-json',
  modulePath: 'module/data/xlsx_to_json',
  sourceFormat: 'xlsx',
  targetFormat: 'json',
  accept: DATA_FORMAT_META.xlsx.accept,
  convert: (file, options, onProgress, signal) =>
    convertDataFile(file, 'xlsx', 'json', options, onProgress, signal),
  View: createDataConverterView('xlsx', 'json'),
};
