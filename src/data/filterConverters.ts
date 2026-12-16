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

  const queryTokens = normalizedQuery
    .split(/\s+/)
    .map((token) => (token.startsWith('.') ? token.slice(1) : token))
    .filter(Boolean);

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
    ].map((value) => value.toLowerCase());

    if (
      searchableTexts.some(
        (lower) =>
          lower.includes(normalizedQuery) ||
          (extensionNeedle.length > 0 && lower.includes(extensionNeedle)),
      )
    ) {
      return true;
    }

    return (
      queryTokens.length > 1 &&
      queryTokens.every((token) =>
        searchableTexts.some((lower) => lower.includes(token)),
      )
    );
  });
}
