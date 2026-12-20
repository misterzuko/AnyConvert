import { EXTENSION_ASSETS } from '../data/converters';
import type { FileFormat } from '../i18n/types';

export interface ExtensionIconProps {
  format: FileFormat;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'responsive';
  decorative?: boolean;
  className?: string;
}

const TILE_SIZE_CLASSES: Record<NonNullable<ExtensionIconProps['size']>, string> = {
  xs: 'h-9 w-9 p-1.5',
  sm: 'h-10 w-10 p-1.5',
  md: 'h-12 w-12 p-2',
  lg: 'h-16 w-16 p-2.5',
  responsive: 'h-10 w-10 p-1.5 sm:h-14 sm:w-14 sm:p-2',
};

const IMG_SIZE_CLASSES: Record<NonNullable<ExtensionIconProps['size']>, string> = {
  xs: 'h-6 w-6',
  sm: 'h-7 w-7',
  md: 'h-9 w-9',
  lg: 'h-11 w-11',
  responsive: 'h-7 w-7 sm:h-10 sm:w-10',
};

const IMG_PIXEL_SIZES: Record<NonNullable<ExtensionIconProps['size']>, number> = {
  xs: 24,
  sm: 28,
  md: 36,
  lg: 44,
  responsive: 40,
};

const PLACEHOLDER_TEXT_CLASSES: Record<
  NonNullable<ExtensionIconProps['size']>,
  string
> = {
  xs: 'text-[8px]',
  sm: 'text-[9px]',
  md: 'text-[10px]',
  lg: 'text-xs',
  responsive: 'text-[9px] sm:text-[11px]',
};

/**
 * Renders a clay-styled extension icon tile, falling back to a tactile
 * semantic placeholder badge when the extension's artwork is coming soon.
 */
export function ExtensionIcon({
  format,
  size = 'md',
  decorative = false,
  className = '',
}: ExtensionIconProps) {
  const asset = EXTENSION_ASSETS[format];
  const tileClasses = TILE_SIZE_CLASSES[size];
  const imgClasses = IMG_SIZE_CLASSES[size];
  const imgPx = IMG_PIXEL_SIZES[size];
  const placeholderTextClasses = PLACEHOLDER_TEXT_CLASSES[size];

  return (
    <span
      className={`clay-tile flex shrink-0 items-center justify-center ${tileClasses} ${className}`}
    >
      {asset.src ? (
        <picture className="contents">
          {asset.avifSrc && <source srcSet={asset.avifSrc} type="image/avif" />}
          <img
            src={asset.src}
            alt={decorative ? '' : asset.label}
            aria-hidden={decorative ? true : undefined}
            width={imgPx}
            height={imgPx}
            loading="lazy"
            className={`${imgClasses} object-contain`}
            decoding="async"
          />
        </picture>
      ) : (
        <span
          aria-hidden={decorative ? true : undefined}
          aria-label={decorative ? undefined : asset.label}
          className={`flex h-full w-full items-center justify-center rounded-xl border border-dashed font-mono font-extrabold tracking-tight uppercase ${placeholderTextClasses}`}
          style={{
            color: asset.fg,
            backgroundColor: asset.bg,
            borderColor: asset.border,
          }}
        >
          {asset.label}
        </span>
      )}
    </span>
  );
}
