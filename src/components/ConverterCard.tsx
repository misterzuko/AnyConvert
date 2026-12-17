import { ArrowRight } from 'lucide-preact';
import type { ConverterItem } from '../data/converters';
import { ExtensionIcon } from './ExtensionIcon';

export interface ConverterCardProps {
  item: ConverterItem;
  onSelect: (item: ConverterItem, triggerEl: HTMLButtonElement | null) => void;
}

export function ConverterCard({ item, onSelect }: ConverterCardProps) {
  return (
    <button
      type="button"
      data-category={item.category}
      data-tool-id={item.id}
      data-status={item.status}
      onClick={(event) => onSelect(item, event.currentTarget)}
      className="clay-card clay-focus group flex h-full w-full cursor-pointer flex-col items-center justify-center gap-3 px-3 py-4 text-center sm:gap-4 sm:px-5 sm:py-6"
    >
      <div className="flex items-center justify-center gap-2 sm:gap-3">
        <ExtensionIcon
          format={item.sourceFormat}
          size="responsive"
          className="md:transition-transform md:duration-200 md:group-hover:scale-105"
        />

        <ArrowRight
          className="h-3.5 w-3.5 shrink-0 text-slate-400 sm:h-4 sm:w-4 md:transition-transform md:duration-200 md:group-hover:translate-x-0.5 md:group-hover:text-blue-600"
          aria-hidden="true"
        />

        <ExtensionIcon
          format={item.targetFormat}
          size="responsive"
          className="md:transition-transform md:duration-200 md:group-hover:scale-105"
        />
      </div>

      <h2 className="text-sm font-bold tracking-tight text-slate-900 sm:text-base">
        {item.label}
      </h2>
    </button>
  );
}
