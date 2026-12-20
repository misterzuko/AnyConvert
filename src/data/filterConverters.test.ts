import { describe, it, expect } from 'vitest';
import { CONVERTERS } from './converters';
import { filterConverters } from './filterConverters';

describe('filterConverters', () => {
  it('returns empty array initially when no file type is selected and query is blank', () => {
    const result = filterConverters(CONVERTERS, {
      category: null,
      query: '   ',
    });

    expect(result).toEqual([]);
  });

  it('reveals matching converters when a source file type is clicked', () => {
    expect(
      filterConverters(CONVERTERS, { category: 'pdf', query: '' }).map((t) => t.id),
    ).toEqual(['pdf-to-jpg', 'pdf-to-png', 'pdf-to-docs', 'pdf-to-md']);

    expect(
      filterConverters(CONVERTERS, { category: 'docx', query: '' }).map((t) => t.id),
    ).toEqual(['docx-to-pdf', 'docx-to-md']);

    expect(
      filterConverters(CONVERTERS, { category: 'jpg', query: '' }).map((t) => t.id),
    ).toEqual([
      'jpg-to-pdf',
      'jpg-to-png',
      'jpg-to-webp',
      'jpg-to-avif',
      'jpg-to-ico',
    ]);

    expect(
      filterConverters(CONVERTERS, { category: 'png', query: '' }).map((t) => t.id),
    ).toEqual([
      'png-to-pdf',
      'png-to-jpg',
      'png-to-webp',
      'png-to-avif',
      'png-to-ico',
    ]);
  });

  it('searches across all converters when query is entered without selected file type', () => {
    const mdResults = filterConverters(CONVERTERS, {
      category: null,
      query: '.MD',
    });

    expect(mdResults.map((t) => t.id)).toEqual([
      'pdf-to-md',
      'docx-to-md',
      'md-to-txt',
      'txt-to-md',
    ]);
  });

  it('combines active file type with keyword search', () => {
    const combined = filterConverters(CONVERTERS, {
      category: 'pdf',
      query: 'docs',
    });

    expect(combined.map((t) => t.id)).toEqual(['pdf-to-docs']);
  });

  it('filters mp3, mp4, wav, and xlsx converters by category and search query', () => {
    expect(
      filterConverters(CONVERTERS, { category: 'mp3', query: '' }).map((t) => t.id),
    ).toEqual(['mp3-to-mp4', 'mp3-to-wav']);

    expect(
      filterConverters(CONVERTERS, { category: 'mp4', query: '' }).map((t) => t.id),
    ).toEqual(['mp4-to-mp3', 'mp4-to-webp']);

    expect(
      filterConverters(CONVERTERS, { category: 'wav', query: '' }).map((t) => t.id),
    ).toEqual(['wav-to-mp3']);

    expect(
      filterConverters(CONVERTERS, { category: 'xlsx', query: '' }).map((t) => t.id),
    ).toEqual(['xlsx-to-csv', 'xlsx-to-pdf']);

    expect(
      filterConverters(CONVERTERS, { category: 'pptx', query: '' }).map((t) => t.id),
    ).toEqual(['pptx-to-pdf', 'pptx-to-jpg', 'pptx-to-png']);

    expect(
      filterConverters(CONVERTERS, { category: null, query: 'powerpoint' }).map(
        (t) => t.id,
      ),
    ).toEqual(['pptx-to-pdf', 'pptx-to-jpg', 'pptx-to-png']);

    expect(
      filterConverters(CONVERTERS, { category: null, query: 'audio' }).map(
        (t) => t.id,
      ),
    ).toEqual(['mp3-to-mp4', 'mp3-to-wav', 'mp4-to-mp3', 'wav-to-mp3']);
  });

  it('returns empty array when search matches zero converters', () => {
    const empty = filterConverters(CONVERTERS, {
      category: 'png',
      query: 'docx',
    });

    expect(empty).toEqual([]);
  });
});
