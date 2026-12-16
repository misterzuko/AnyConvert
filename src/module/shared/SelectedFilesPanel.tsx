import { ChevronDown, ChevronUp, Plus, Trash2, Upload, X } from 'lucide-preact';
import type { ExtensionAsset } from '../../data/converters';
import { useI18n } from '../../i18n/useI18n';
import { formatFileSize } from '../pdf/shared/downloadUtils';

export interface SelectedFileItem {
  id: string;
  file: File;
}

export interface SelectedFilesPanelProps {
  items: readonly SelectedFileItem[];
  sourceAsset: ExtensionAsset;
  multiple: boolean;
  isConverting: boolean;
  isDragging: boolean;
  filePreviewUrls?: ReadonlyMap<string, string>;
  onDragOver: (event: DragEvent) => void;
  onDragLeave: (event: DragEvent) => void;
  onDrop: (event: DragEvent) => void;
  onOpenFilePicker: () => void;
  onAddMoreFiles: () => void;
  onMoveItem: (index: number, delta: -1 | 1) => void;
  onRemoveItem: (id: string) => void;
  onReset: () => void;
}

/**
 * Shared selected-file(s) view supporting single-file cards (with optional
 * "Add more" when multi-file is enabled) and reorderable multi-file lists.
 */
export function SelectedFilesPanel({
  items,
  sourceAsset,
  multiple,
  isConverting,
  isDragging,
  filePreviewUrls,
  onDragOver,
  onDragLeave,
  onDrop,
  onOpenFilePicker,
  onAddMoreFiles,
  onMoveItem,
  onRemoveItem,
  onReset,
}: SelectedFilesPanelProps) {
  const { t } = useI18n();

  if (multiple && items.length > 1) {
    return (
      <div
        data-testid="selected-files-list"
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        className={`clay-recessed space-y-2.5 p-3.5 transition-colors ${
          isDragging ? 'ring-2 ring-blue-500/60' : ''
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-700">
            {t.converter.filesSelectedCount.replace(
              '{count}',
              String(items.length),
            ) +
              ` · ${formatFileSize(
                items.reduce((sum, item) => sum + item.file.size, 0),
              )}`}
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isConverting}
              onClick={onAddMoreFiles}
              data-testid="add-files-button"
              className="clay-pill clay-focus inline-flex cursor-pointer items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.converter.addMoreFiles}</span>
            </button>
            <button
              type="button"
              disabled={isConverting}
              onClick={onReset}
              aria-label={t.converter.clearAllFiles}
              className="clay-pill clay-focus inline-flex cursor-pointer items-center justify-center p-1.5 text-slate-500 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <ul
          data-testid="selected-files-ul"
          className="space-y-2 sm:max-h-64 sm:overflow-y-auto sm:pr-1"
        >
          {items.map((item, idx) => {
            const thumbUrl = filePreviewUrls?.get(item.id) ?? sourceAsset.src;
            const isThumb = Boolean(filePreviewUrls?.has(item.id));
            return (
              <li
                key={item.id}
                data-testid="selected-file-item"
                className="clay-tile flex items-center justify-between gap-2.5 px-3 py-2"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-200/80 text-[11px] font-bold text-slate-700">
                    {idx + 1}
                  </span>
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-100">
                    <img
                      src={thumbUrl}
                      alt=""
                      aria-hidden="true"
                      className={
                        isThumb
                          ? 'h-full w-full object-cover'
                          : 'h-6 w-6 object-contain'
                      }
                      loading="lazy"
                      decoding="async"
                    />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-slate-900">
                      {item.file.name}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {formatFileSize(item.file.size)}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    disabled={isConverting || idx === 0}
                    onClick={() => onMoveItem(idx, -1)}
                    aria-label={t.converter.moveUpAriaLabel.replace(
                      '{index}',
                      String(idx + 1),
                    )}
                    className="clay-pill clay-focus inline-flex h-7 w-7 cursor-pointer items-center justify-center text-slate-600 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={isConverting || idx === items.length - 1}
                    onClick={() => onMoveItem(idx, 1)}
                    aria-label={t.converter.moveDownAriaLabel.replace(
                      '{index}',
                      String(idx + 1),
                    )}
                    className="clay-pill clay-focus inline-flex h-7 w-7 cursor-pointer items-center justify-center text-slate-600 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={isConverting}
                    onClick={() => onRemoveItem(item.id)}
                    aria-label={t.converter.removeFileAriaLabel.replace(
                      '{name}',
                      item.file.name,
                    )}
                    className="clay-pill clay-focus inline-flex h-7 w-7 cursor-pointer items-center justify-center text-slate-500 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    );
  }

  const singleFile = items[0].file;

  return (
    <div
      data-testid="selected-file-card"
      onDragOver={multiple ? onDragOver : undefined}
      onDragLeave={multiple ? onDragLeave : undefined}
      onDrop={multiple ? onDrop : undefined}
      className={`clay-recessed flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition-colors ${
        multiple && isDragging ? 'ring-2 ring-blue-500/60' : ''
      }`}
    >
      <div className="flex min-w-0 items-center gap-3">
        <span className="clay-tile flex h-10 w-10 shrink-0 items-center justify-center p-1.5">
          <img
            src={sourceAsset.src}
            alt=""
            aria-hidden="true"
            className="h-7 w-7 object-contain"
            decoding="async"
          />
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-slate-900">
            {singleFile.name}
          </p>
          <p className="text-xs text-slate-500">
            {formatFileSize(singleFile.size)}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {multiple ? (
          <button
            type="button"
            disabled={isConverting}
            onClick={onAddMoreFiles}
            data-testid="add-files-button"
            className="clay-pill clay-focus inline-flex cursor-pointer items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.converter.addMoreFiles}</span>
          </button>
        ) : null}
        <button
          type="button"
          disabled={isConverting}
          onClick={onOpenFilePicker}
          className="clay-pill clay-focus inline-flex cursor-pointer items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Upload className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t.converter.changeFile}</span>
        </button>
        <button
          type="button"
          disabled={isConverting}
          onClick={onReset}
          aria-label={t.converter.removeFile}
          className="clay-pill clay-focus inline-flex cursor-pointer items-center justify-center p-2 text-slate-500 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
