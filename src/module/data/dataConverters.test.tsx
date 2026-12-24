import { describe, expect, it } from 'vitest';
import { readBlobAsText } from '../shared/fileReaderUtils';
import { convertDataFile } from './shared/dataConverter';

describe('data converters', () => {
  it('converts JSON to YAML and back to JSON', async () => {
    const jsonFile = new File(
      [JSON.stringify({ name: 'AnyConvert', count: 3, active: true })],
      'config.json',
      { type: 'application/json' },
    );

    const yamlResult = await convertDataFile(jsonFile, 'json', 'yaml');
    expect(yamlResult.artifacts[0].fileName).toBe('config.yaml');
    const yamlText = await readBlobAsText(yamlResult.artifacts[0].blob);
    expect(yamlText).toContain('name: AnyConvert');
    expect(yamlText).toContain('count: 3');

    const yamlFile = new File([yamlText], 'config.yaml', { type: 'application/x-yaml' });
    const roundtrip = await convertDataFile(yamlFile, 'yaml', 'json', { jsonIndent: 'minify' });
    const outJson = await readBlobAsText(roundtrip.artifacts[0].blob);
    expect(JSON.parse(outJson)).toEqual({ name: 'AnyConvert', count: 3, active: true });
    expect(outJson).not.toContain('\n');
  });

  it('converts JSON to XML and XML to JSON', async () => {
    const jsonFile = new File(
      [JSON.stringify({ app: { name: 'AnyConvert', version: 2 } })],
      'settings.json',
      { type: 'application/json' },
    );

    const xmlResult = await convertDataFile(jsonFile, 'json', 'xml');
    expect(xmlResult.artifacts[0].fileName).toBe('settings.xml');
    const xmlText = await readBlobAsText(xmlResult.artifacts[0].blob);
    expect(xmlText).toContain('<name>AnyConvert</name>');

    const xmlFile = new File([xmlText], 'settings.xml', { type: 'application/xml' });
    const back = await convertDataFile(xmlFile, 'xml', 'json', { jsonIndent: '4' });
    const parsed = JSON.parse(await readBlobAsText(back.artifacts[0].blob));
    expect(parsed.app.name).toBe('AnyConvert');
    expect(parsed.app.version).toBe(2);

    const bomXmlFile = new File(
      ['\uFEFF<?xml version="1.0" encoding="UTF-8"?>\n<!-- comment -->\n<item enabled><title>Hello</title></item>'],
      'bom.xml',
      { type: 'application/xml' },
    );
    const bomRes = await convertDataFile(bomXmlFile, 'xml', 'json');
    const bomParsed = JSON.parse(await readBlobAsText(bomRes.artifacts[0].blob));
    expect(bomParsed.item.title).toBe('Hello');

    const legacyDollarXml = new File(
      ['<?xml version="1.0" encoding="UTF-8"?>\n<root><$schema>https://example.com/schema</$schema></root>'],
      'legacy.xml',
      { type: 'application/xml' },
    );
    const legacyRes = await convertDataFile(legacyDollarXml, 'xml', 'json');
    const legacyParsed = JSON.parse(await readBlobAsText(legacyRes.artifacts[0].blob));
    expect(legacyParsed.root.$schema).toBe('https://example.com/schema');

    const schemaJson = new File(
      [JSON.stringify({ $schema: 'https://example.com/s.json', name: 'AnyConvert' })],
      'schema.json',
      { type: 'application/json' },
    );
    const schemaXmlRes = await convertDataFile(schemaJson, 'json', 'xml');
    const schemaXmlText = await readBlobAsText(schemaXmlRes.artifacts[0].blob);
    expect(schemaXmlText).not.toContain('<$schema>');
    const schemaBack = await convertDataFile(
      new File([schemaXmlText], 'schema.xml', { type: 'application/xml' }),
      'xml',
      'json',
    );
    const schemaBackParsed = JSON.parse(await readBlobAsText(schemaBack.artifacts[0].blob));
    expect(schemaBackParsed.root.$schema).toBe('https://example.com/s.json');
  });

  it('converts JSON to CSV and CSV to JSON', async () => {
    const jsonFile = new File(
      [
        JSON.stringify([
          { id: 1, name: 'Alpha' },
          { id: 2, name: 'Beta' },
        ]),
      ],
      'items.json',
      { type: 'application/json' },
    );

    const csvResult = await convertDataFile(jsonFile, 'json', 'csv');
    const csvText = await readBlobAsText(csvResult.artifacts[0].blob);
    expect(csvText).toContain('id,name');
    expect(csvText).toContain('1,Alpha');

    const csvFile = new File([csvText], 'items.csv', { type: 'text/csv' });
    const back = await convertDataFile(csvFile, 'csv', 'json');
    expect(JSON.parse(await readBlobAsText(back.artifacts[0].blob))).toEqual([
      { id: 1, name: 'Alpha' },
      { id: 2, name: 'Beta' },
    ]);
  });

  it('rejects malformed YAML and invalid XML cleanly', async () => {
    const badYaml = new File(['foo: [unclosed'], 'bad.yaml', { type: 'application/x-yaml' });
    await expect(convertDataFile(badYaml, 'yaml', 'json')).rejects.toMatchObject({
      code: 'CONVERSION_FAILED',
    });

    const badXml = new File(['<root><open></root>'], 'bad.xml', { type: 'application/xml' });
    await expect(convertDataFile(badXml, 'xml', 'json')).rejects.toMatchObject({
      code: 'CONVERSION_FAILED',
    });
  });
});
