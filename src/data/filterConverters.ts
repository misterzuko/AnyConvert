import type { SourceCategory } from '../i18n/types';
import type { ConverterItem } from './converters';

export interface FilterConvertersOptions {
  category: SourceCategory | null;
  query: string;
}

export function filterConverters(
  items: readonly ConverterItem[],
  { category, query }: FilterConvertersOptions,
): ConverterItem[] {
  const normalizedQuery = query.trim().toLowerCase();
  const extensionNeedle = normalizedQuery.startsWith('.')
    ? normalizedQuery.slice(1)
    : normalizedQuery;

  if (category === null && !normalizedQuery) {
    return [];
  }

  return items.filter((item) => {
    if (category !== null && item.category !== category) {
      return false;
    }

    if (!normalizedQuery) {
      return true;
    }

    const searchableTexts = [
      item.label,
      item.sourceFormat,
      item.targetFormat,
      ...(item.searchKeywords ?? []),
    ];

    return searchableTexts.some((value) => {
      const lower = value.toLowerCase();
      return (
        lower.includes(normalizedQuery) ||
        (extensionNeedle.length > 0 && lower.includes(extensionNeedle))
      );
    });
  });
}
