import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileArchive,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-preact';
import { EXTENSION_ASSETS } from '../../data/converters';
import type { FileFormat } from '../../i18n/types';
import { useI18n } from '../../i18n/useI18n';
import {
  createZipFromArtifacts,
  downloadBlob,
  formatFileSize,
} from '../pdf/shared/downloadUtils';
import {
  ConverterError,
  type ConversionResult,
  type ConvertedArtifact,
  type ProgressCallback,
} from '../types';
import { ConversionProgressPanel } from './ConversionProgressPanel';
import { useConversionLifecycle } from './useConversionLifecycle';
import { yieldToMain } from './yieldToMain';

export interface ConverterShellProps {
  sourceFormat: FileFormat;
  targetFormat: FileFormat;
  accept: string;
  extensionsHint: string;
  validateFile: (file: File) => boolean;
  onConvert?: (
    file: File,
    onProgress: ProgressCallback,
    signal?: AbortSignal,
  ) => Promise<ConversionResult>;
  multiple?: boolean;
  onConvertMultiple?: (
    files: File[],
    onProgress: ProgressCallback,
    signal?: AbortSignal,
  ) => Promise<ConversionResult>;
  renderOptions?: (disabled: boolean) => ComponentChildren;
  showPageCountBadge?: boolean;
  copyLabel?: string;
}

interface SelectedFileItem {
  id: string;
  file: File;
}

type ErrorState =
  | 'invalidFormat'
  | 'emptyFile'
  | 'passwordProtected'
  | 'fileTooLarge'
  | 'durationTooLong'
  | 'cancelled'
  | 'genericFailed'
  | null;

function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function ConverterShell({
  sourceFormat,
  targetFormat,
  accept,
  extensionsHint,
  validateFile,
  onConvert,
  multiple = false,
  onConvertMultiple,
  renderOptions,
  showPageCountBadge = false,
  copyLabel,
}: ConverterShellProps) {
  const { t } = useI18n();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const appendOnPickRef = useRef(false);
  const itemSeqRef = useRef(0);

  const [selectedItems, setSelectedItems] = useState<SelectedFileItem[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isZipping, setIsZipping] = useState(false);
  const [result, setResult] = useState<ConversionResult | null>(null);
  const [errorState, setErrorState] = useState<ErrorState>(null);
  const [copied, setCopied] = useState(false);

  const selectedFile = selectedItems[0]?.file ?? null;
  const hasFiles = selectedItems.length > 0;

  const {
    isConverting,
    progress,
    setProgress,
    cancelConfirmMode,
    startConversion,
    requestCancel,
    dismissCancelConfirm,
    confirmCancel,
    resetProgress,
  } = useConversionLifecycle();

  const sourceAsset = EXTENSION_ASSETS[sourceFormat];
  const targetAsset = EXTENSION_ASSETS[targetFormat];

  const filePreviewUrls = useMemo(() => {
    const map = new Map<string, string>();
    if (!multiple || typeof URL.createObjectURL !== 'function') {
      return map;
    }
    for (const item of selectedItems) {
      if (
        item.file.type.startsWith('image/') ||
        /\.(avif|webp|png|jpe?g|gif|svg)$/i.test(item.file.name)
      ) {
        map.set(item.id, URL.createObjectURL(item.file));
      }
    }
    return map;
  }, [multiple, selectedItems]);

  useEffect(() => {
    return () => {
      if (typeof URL.revokeObjectURL !== 'function') return;
      for (const url of filePreviewUrls.values()) {
        URL.revokeObjectURL(url);
      }
    };
  }, [filePreviewUrls]);

  const previewUrls = useMemo(() => {
    if (!result || typeof URL.createObjectURL !== 'function') {
      return new Map<string, string>();
    }
    const map = new Map<string, string>();
    for (const artifact of result.artifacts) {
      if (
        artifact.mimeType.startsWith('image/') ||
        artifact.mimeType.startsWith('audio/') ||
        artifact.mimeType.startsWith('video/')
      ) {
        map.set(artifact.fileName, URL.createObjectURL(artifact.blob));
      }
    }
    return map;
  }, [result]);

  useEffect(() => {
    return () => {
      if (typeof URL.revokeObjectURL !== 'function') return;
      for (const url of previewUrls.values()) {
        URL.revokeObjectURL(url);
      }
    };
  }, [previewUrls]);

  const nextItemId = () => {
    itemSeqRef.current += 1;
    return `file-${itemSeqRef.current}`;
  };

  const handleFilesSelection = (files: File[], append: boolean) => {
    if (files.length === 0) return;
    setResult(null);
    resetProgress();
    setCopied(false);

    if (!multiple) {
      const file = files[0];
      if (!validateFile(file)) {
        setSelectedItems([]);
        setErrorState('invalidFormat');
        return;
      }
      setErrorState(null);
      setSelectedItems([{ id: nextItemId(), file }]);
      return;
    }

    if (files.some((file) => !validateFile(file))) {
      if (!append) {
        setSelectedItems([]);
      }
      setErrorState('invalidFormat');
      return;
    }

    const newItems = files.map((file) => ({ id: nextItemId(), file }));
    setErrorState(null);
    setSelectedItems((prev) => (append ? [...prev, ...newItems] : newItems));
  };

  const handleInputChange = (event: Event) => {
    const input = event.currentTarget as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    const shouldAppend = appendOnPickRef.current;
    appendOnPickRef.current = false;
    handleFilesSelection(files, shouldAppend);
    input.value = '';
  };

  const handleOpenFilePicker = () => {
    appendOnPickRef.current = false;
    fileInputRef.current?.click();
  };

  const handleAddMoreFiles = () => {
    appendOnPickRef.current = true;
    fileInputRef.current?.click();
  };

  const handleDragOver = (event: DragEvent) => {
    event.preventDefault();
    if (!isConverting) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (event: DragEvent) => {
    event.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (event: DragEvent) => {
    event.preventDefault();
    setIsDragging(false);
    if (isConverting) return;
    const files = Array.from(event.dataTransfer?.files ?? []);
    handleFilesSelection(files, multiple && selectedItems.length > 0);
  };

  const handleMoveItem = (index: number, delta: -1 | 1) => {
    const targetIndex = index + delta;
    setSelectedItems((prev) => {
      if (targetIndex < 0 || targetIndex >= prev.length) return prev;
      const next = [...prev];
      const temp = next[index];
      next[index] = next[targetIndex];
      next[targetIndex] = temp;
      return next;
    });
    setResult(null);
    setErrorState(null);
  };

  const handleRemoveItem = (id: string) => {
    setSelectedItems((prev) => prev.filter((item) => item.id !== id));
    setResult(null);
    resetProgress();
    setErrorState(null);
    setCopied(false);
  };

  const handleReset = () => {
    setSelectedItems([]);
    setResult(null);
    resetProgress();
    setErrorState(null);
    setCopied(false);
  };

  const handleStartConvert = async () => {
    if (!hasFiles || isConverting) return;

    setErrorState(null);
    setResult(null);
    setCopied(false);

    await startConversion({
      initialProgress: {
        phase: 'loading',
        current: 0,
        total: selectedItems.length,
        percent: 8,
      },
      run: async (signal, reportProgress) => {
        const output =
          multiple && onConvertMultiple
            ? await onConvertMultiple(
                selectedItems.map((item) => item.file),
                reportProgress,
                signal,
              )
            : await onConvert!(selectedItems[0].file, reportProgress, signal);
        if (signal.aborted) return;
        setResult(output);
        setProgress({
          phase: 'finalizing',
          current: output.pageCount,
          total: output.pageCount,
          percent: 100,
        });
      },
      onCancelled: () => {
        setResult(null);
        setErrorState('cancelled');
      },
      onError: (error) => {
        if (error instanceof ConverterError) {
          switch (error.code) {
            case 'INVALID_FILE_TYPE':
              setErrorState('invalidFormat');
              break;
            case 'EMPTY_FILE':
            case 'EMPTY_PDF':
              setErrorState('emptyFile');
              break;
            case 'PASSWORD_PROTECTED':
              setErrorState('passwordProtected');
              break;
            case 'FILE_TOO_LARGE':
              setErrorState('fileTooLarge');
              break;
            case 'DURATION_TOO_LONG':
              setErrorState('durationTooLong');
              break;
            default:
              setErrorState('genericFailed');
              break;
          }
        } else {
          setErrorState('genericFailed');
        }
      },
    });
  };

  const handleDownloadArtifact = (artifact: ConvertedArtifact) => {
    downloadBlob(artifact.blob, artifact.fileName);
  };

  const handleDownloadAllZip = async () => {
    if (!result || result.artifacts.length === 0 || isZipping) return;
    setIsZipping(true);
    try {
      await yieldToMain();
      const zipBlob = await createZipFromArtifacts(result.artifacts);
      downloadBlob(zipBlob, result.zipFileName ?? 'converted_files.zip');
    } finally {
      setIsZipping(false);
    }
  };

  const handleCopyPreview = async () => {
    if (!result?.previewText) return;
    try {
      await navigator.clipboard.writeText(result.previewText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = result.previewText;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  const errorMessage = useMemo(() => {
    if (!errorState) return null;
    if (errorState === 'invalidFormat') {
      return t.converter.errors.invalidFormat
        .replace('{format}', sourceAsset.label)
        .replace('{extensions}', extensionsHint);
    }
    if (errorState === 'emptyFile') return t.converter.errors.emptyFile;
    if (errorState === 'passwordProtected')
      return t.converter.errors.passwordProtected;
    if (errorState === 'fileTooLarge') return t.converter.errors.fileTooLarge;
    if (errorState === 'durationTooLong')
      return t.converter.errors.durationTooLong;
    if (errorState === 'cancelled') return t.converter.errors.cancelled;
    return t.converter.errors.genericFailed;
  }, [errorState, extensionsHint, sourceAsset.label, t]);

  const progressText = useMemo(() => {
    if (!progress) return t.converter.converting;
    if (progress.phase === 'loading') {
      return t.converter.loadingFile.replace('{format}', sourceAsset.label);
    }
    if (progress.phase === 'finalizing') return t.converter.finalizing;
    if (progress.total > 1) {
      return t.converter.processingPage
        .replace('{current}', String(progress.current))
        .replace('{total}', String(progress.total));
    }
    return t.converter.processingFile.replace('{format}', sourceAsset.label);
  }, [progress, sourceAsset.label, t]);

  const isImageResult =
    result !== null &&
    result.artifacts.length > 0 &&
    result.artifacts.every((a) => a.mimeType.startsWith('image/'));

  const resolvedCopyLabel =
    copyLabel ??
    (targetFormat === 'md' ? t.converter.copyMarkdown : t.converter.copyText);

  return (
    <div className="space-y-4 text-left">
      <input
        ref={fileInputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        tabIndex={-1}
        onChange={handleInputChange}
        data-testid="converter-file-input"
        className="sr-only"
        aria-label={t.converter.uploadButton}
      />

      {!hasFiles ? (
        <div
          data-testid="converter-dropzone"
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className="clay-recessed p-2.5 transition-colors"
        >
          <div
            className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-5 py-7 text-center transition-colors ${
              isDragging
                ? 'border-blue-500 bg-white/75'
                : 'border-slate-300/80 bg-white/30'
            }`}
          >
            <span className="clay-tile mb-3 flex h-12 w-12 items-center justify-center p-2">
              <img
                src={sourceAsset.src}
                alt=""
                aria-hidden="true"
                className="h-8 w-8 object-contain"
                decoding="async"
              />
            </span>
            <p className="text-sm font-semibold text-slate-900">
              {(multiple
                ? t.converter.dropzoneTitleMultipleFormat
                : t.converter.dropzoneTitleFormat
              ).replace('{format}', sourceAsset.label)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {(multiple
                ? t.converter.dropzoneHintMultipleFormat
                : t.converter.dropzoneHintFormat
              ).replace('{extensions}', extensionsHint)}
            </p>
            <button
              type="button"
              onClick={handleOpenFilePicker}
              data-testid="upload-file-button"
              className="clay-pill clay-pill-active clay-focus mt-4 inline-flex cursor-pointer items-center gap-2 px-5 py-2.5 text-sm font-semibold"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>{t.converter.uploadButton}</span>
            </button>
          </div>
        </div>
      ) : multiple ? (
        <div
          data-testid="selected-files-list"
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`clay-recessed space-y-2.5 p-3.5 transition-colors ${
            isDragging ? 'ring-2 ring-blue-500/60' : ''
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-700">
              {(selectedItems.length === 1
                ? t.converter.fileSelectedSingle
                : t.converter.filesSelectedCount.replace(
                    '{count}',
                    String(selectedItems.length),
                  )) +
                ` · ${formatFileSize(
                  selectedItems.reduce((sum, item) => sum + item.file.size, 0),
                )}`}
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isConverting}
                onClick={handleAddMoreFiles}
                data-testid="add-files-button"
                className="clay-pill clay-focus inline-flex cursor-pointer items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.converter.addMoreFiles}</span>
              </button>
              <button
                type="button"
                disabled={isConverting}
                onClick={handleReset}
                aria-label={t.converter.clearAllFiles}
                className="clay-pill clay-focus inline-flex cursor-pointer items-center justify-center p-1.5 text-slate-500 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <ul className="max-h-56 space-y-2 overflow-y-auto pr-1">
            {selectedItems.map((item, idx) => {
              const thumbUrl = filePreviewUrls.get(item.id) ?? sourceAsset.src;
              const isThumb = filePreviewUrls.has(item.id);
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
                    {selectedItems.length > 1 ? (
                      <>
                        <button
                          type="button"
                          disabled={isConverting || idx === 0}
                          onClick={() => handleMoveItem(idx, -1)}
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
                          disabled={
                            isConverting || idx === selectedItems.length - 1
                          }
                          onClick={() => handleMoveItem(idx, 1)}
                          aria-label={t.converter.moveDownAriaLabel.replace(
                            '{index}',
                            String(idx + 1),
                          )}
                          className="clay-pill clay-focus inline-flex h-7 w-7 cursor-pointer items-center justify-center text-slate-600 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <ChevronDown
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                        </button>
                      </>
                    ) : null}
                    <button
                      type="button"
                      disabled={isConverting}
                      onClick={() => handleRemoveItem(item.id)}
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
      ) : (
        <div
          data-testid="selected-file-card"
          className="clay-recessed flex flex-wrap items-center justify-between gap-3 px-4 py-3"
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
                {selectedFile!.name}
              </p>
              <p className="text-xs text-slate-500">
                {formatFileSize(selectedFile!.size)}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              disabled={isConverting}
              onClick={handleOpenFilePicker}
              className="clay-pill clay-focus inline-flex cursor-pointer items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.converter.changeFile}</span>
            </button>
            <button
              type="button"
              disabled={isConverting}
              onClick={handleReset}
              aria-label={t.converter.removeFile}
              className="clay-pill clay-focus inline-flex cursor-pointer items-center justify-center p-2 text-slate-500 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {hasFiles && !result && renderOptions ? (
        <div className="clay-recessed px-4 py-3.5">
          <p className="mb-2.5 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
            {t.converter.optionsTitle}
          </p>
          {renderOptions(isConverting)}
        </div>
      ) : null}

      {errorMessage ? (
        <div
          role="alert"
          data-testid="converter-error"
          className="clay-tile flex items-start gap-2.5 border-red-200 px-4 py-3 text-xs font-medium text-red-700"
          style={{
            borderColor: 'var(--ext-pdf-border)',
            backgroundColor: 'var(--ext-pdf-bg)',
            color: 'var(--ext-pdf-fg)',
          }}
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      ) : null}

      {isConverting && progress ? (
        <ConversionProgressPanel
          progress={progress}
          progressText={progressText}
          cancelConfirmMode={cancelConfirmMode}
          onRequestCancel={requestCancel}
          onConfirmCancel={confirmCancel}
          onDismissCancel={dismissCancelConfirm}
        />
      ) : null}

      {hasFiles && !result ? (
        <button
          type="button"
          disabled={isConverting}
          onClick={handleStartConvert}
          data-testid="convert-action-button"
          className="clay-pill clay-pill-active clay-focus flex w-full cursor-pointer items-center justify-center gap-2 px-5 py-3 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isConverting ? (
            <>
              <Loader2
                className="h-4 w-4 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
              <span>{t.converter.converting}</span>
            </>
          ) : (
            <span>
              {t.converter.convertButton.replace('{target}', targetAsset.label)}
            </span>
          )}
        </button>
      ) : null}

      {result ? (
        <div
          data-testid="converter-result"
          className="clay-recessed space-y-3.5 p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-slate-900">
              <CheckCircle2
                className="h-4 w-4 shrink-0 text-emerald-600"
                aria-hidden="true"
              />
              <span className="text-sm font-bold">
                {t.converter.successTitle}
              </span>
              {showPageCountBadge ? (
                <span
                  className="rounded-full border px-2.5 py-0.5 text-[11px] font-bold"
                  style={{
                    color: targetAsset.fg,
                    backgroundColor: targetAsset.bg,
                    borderColor: targetAsset.border,
                  }}
                >
                  {result.pageCount} {t.converter.pagesLabel}
                </span>
              ) : (
                <span
                  className="rounded-full border px-2.5 py-0.5 text-[11px] font-bold"
                  style={{
                    color: targetAsset.fg,
                    backgroundColor: targetAsset.bg,
                    borderColor: targetAsset.border,
                  }}
                >
                  {targetAsset.label}
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={handleReset}
              className="clay-pill clay-focus inline-flex cursor-pointer items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.converter.convertAnother}</span>
            </button>
          </div>

          {isImageResult ? (
            <>
              {result.artifacts.length > 1 ? (
                <button
                  type="button"
                  disabled={isZipping}
                  onClick={handleDownloadAllZip}
                  data-testid="download-all-zip-button"
                  className="clay-pill clay-pill-active clay-focus flex w-full cursor-pointer items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold disabled:opacity-60"
                >
                  {isZipping ? (
                    <Loader2
                      className="h-4 w-4 animate-spin motion-reduce:animate-none"
                      aria-hidden="true"
                    />
                  ) : (
                    <FileArchive className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>
                    {t.converter.downloadAllZip} ({result.artifacts.length})
                  </span>
                </button>
              ) : null}

              <div
                className={`grid max-h-72 gap-3 overflow-y-auto pr-1 ${
                  result.artifacts.length === 1
                    ? 'grid-cols-1'
                    : 'grid-cols-1 sm:grid-cols-2'
                }`}
              >
                {result.artifacts.map((artifact) => {
                  const previewUrl = previewUrls.get(artifact.fileName);
                  return (
                    <div
                      key={artifact.fileName}
                      className="clay-tile flex flex-col justify-between gap-2.5 p-2.5"
                    >
                      {previewUrl ? (
                        <div className="flex h-40 items-center justify-center overflow-hidden rounded-xl bg-slate-100/80">
                          <img
                            src={previewUrl}
                            alt={artifact.fileName}
                            className="max-h-full max-w-full object-contain"
                          />
                        </div>
                      ) : null}

                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-slate-900">
                            {artifact.fileName}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {formatFileSize(artifact.blob.size)}
                            {artifact.width && artifact.height
                              ? ` · ${artifact.width}×${artifact.height}`
                              : ''}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleDownloadArtifact(artifact)}
                          data-testid="download-result-button"
                          className="clay-pill clay-pill-active clay-focus inline-flex shrink-0 cursor-pointer items-center gap-1 px-3 py-1.5 text-xs font-semibold"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t.converter.downloadFile}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="space-y-3">
              {result.artifacts.length > 1 ? (
                <button
                  type="button"
                  disabled={isZipping}
                  onClick={handleDownloadAllZip}
                  data-testid="download-all-zip-button"
                  className="clay-pill clay-pill-active clay-focus flex w-full cursor-pointer items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold disabled:opacity-60"
                >
                  {isZipping ? (
                    <Loader2
                      className="h-4 w-4 animate-spin motion-reduce:animate-none"
                      aria-hidden="true"
                    />
                  ) : (
                    <FileArchive className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>
                    {t.converter.downloadAllZip} ({result.artifacts.length})
                  </span>
                </button>
              ) : null}

              {typeof result.previewText === 'string' ? (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-600">
                      {t.converter.previewLabel}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyPreview}
                      data-testid="copy-preview-button"
                      className="clay-pill clay-focus inline-flex cursor-pointer items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-slate-700"
                    >
                      {copied ? (
                        <>
                          <Check
                            className="h-3.5 w-3.5 text-emerald-600"
                            aria-hidden="true"
                          />
                          <span className="text-emerald-700">
                            {t.converter.copied}
                          </span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{resolvedCopyLabel}</span>
                        </>
                      )}
                    </button>
                  </div>
                  <pre
                    data-testid="text-preview"
                    className="clay-tile max-h-52 overflow-auto p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap text-slate-800"
                  >
                    {result.previewText}
                  </pre>
                </div>
              ) : null}

              {result.artifacts.map((artifact) => {
                const mediaUrl = previewUrls.get(artifact.fileName);
                const isAudio = artifact.mimeType.startsWith('audio/');
                const isVideo = artifact.mimeType.startsWith('video/');

                return (
                  <div
                    key={artifact.fileName}
                    className="clay-tile space-y-3 p-3"
                  >
                    {isAudio && mediaUrl ? (
                      <audio
                        controls
                        src={mediaUrl}
                        data-testid="audio-preview"
                        className="w-full"
                      />
                    ) : null}

                    {isVideo && mediaUrl ? (
                      <video
                        controls
                        src={mediaUrl}
                        data-testid="video-preview"
                        className="max-h-48 w-full rounded-xl bg-slate-900"
                      />
                    ) : null}

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="clay-tile flex h-10 w-10 shrink-0 items-center justify-center p-1.5">
                          <img
                            src={targetAsset.src}
                            alt=""
                            aria-hidden="true"
                            className="h-7 w-7 object-contain"
                            decoding="async"
                          />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900">
                            {artifact.fileName}
                          </p>
                          <p className="text-xs text-slate-500">
                            {formatFileSize(artifact.blob.size)}
                            {typeof artifact.durationSeconds === 'number'
                              ? ` · ${formatDuration(artifact.durationSeconds)}`
                              : ''}
                            {typeof result.wordCount === 'number'
                              ? ` · ${result.wordCount} ${t.converter.wordsLabel}`
                              : ''}
                            {typeof result.blockCount === 'number'
                              ? ` · ${result.blockCount} ${t.converter.blocksLabel}`
                              : ''}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleDownloadArtifact(artifact)}
                        data-testid="download-result-button"
                        className="clay-pill clay-pill-active clay-focus inline-flex shrink-0 cursor-pointer items-center gap-1.5 px-4 py-2 text-xs font-bold"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t.converter.downloadFile}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
