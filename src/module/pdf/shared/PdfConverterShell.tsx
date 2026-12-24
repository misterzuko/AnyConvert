import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileArchive,
  Loader2,
  RefreshCw,
  Upload,
} from 'lucide-preact';
import { EXTENSION_ASSETS } from '../../../data/converters';
import type { FileFormat } from '../../../i18n/types';
import { useI18n } from '../../../i18n/useI18n';
import {
  ConverterError,
  type ConversionResult,
  type ConvertedArtifact,
  type ProgressCallback,
} from '../../types';
import { ConversionProgressPanel } from '../../shared/ConversionProgressPanel';
import { MergeOutputToggle } from '../../shared/MergeOutputToggle';
import {
  SelectedFilesPanel,
  type SelectedFileItem,
} from '../../shared/SelectedFilesPanel';
import { useConversionLifecycle } from '../../shared/useConversionLifecycle';
import { yieldToMain } from '../../shared/yieldToMain';
import {
  createZipFromArtifacts,
  downloadBlob,
  formatFileSize,
} from './downloadUtils';
import { isLikelyPdfFile } from './pdfLoader';

export interface PdfConverterShellProps {
  sourceFormat?: FileFormat;
  targetFormat: FileFormat;
  accept?: string;
  onConvert: (
    file: File,
    onProgress: ProgressCallback,
    signal?: AbortSignal,
  ) => Promise<ConversionResult>;
  multiple?: boolean;
  mergeable?: boolean;
  onConvertMultiple?: (
    files: File[],
    onProgress: ProgressCallback,
    signal?: AbortSignal,
    options?: { merge: boolean },
  ) => Promise<ConversionResult>;
  renderOptions?: (disabled: boolean) => ComponentChildren;
}

export function PdfConverterShell({
  sourceFormat = 'pdf',
  targetFormat,
  accept = '.pdf,application/pdf',
  onConvert,
  multiple = false,
  mergeable = false,
  onConvertMultiple,
  renderOptions,
}: PdfConverterShellProps) {
  const { t } = useI18n();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const appendOnPickRef = useRef(false);
  const itemSeqRef = useRef(0);

  const [selectedItems, setSelectedItems] = useState<SelectedFileItem[]>([]);
  const [mergeOutput, setMergeOutput] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  const [isZipping, setIsZipping] = useState(false);
  const [result, setResult] = useState<ConversionResult | null>(null);
  const [errorKey, setErrorKey] = useState<
    | 'invalidFileType'
    | 'emptyPdf'
    | 'passwordProtected'
    | 'fileTooLarge'
    | 'cancelled'
    | 'conversionFailed'
    | null
  >(null);
  const [copied, setCopied] = useState(false);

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

  const imagePreviewUrls = useMemo(() => {
    if (!result) return new Map<string, string>();
    const map = new Map<string, string>();
    for (const artifact of result.artifacts) {
      if (artifact.mimeType.startsWith('image/')) {
        map.set(artifact.fileName, URL.createObjectURL(artifact.blob));
      }
    }
    return map;
  }, [result]);

  useEffect(() => {
    return () => {
      if (typeof URL.revokeObjectURL !== 'function') return;
      for (const url of imagePreviewUrls.values()) {
        URL.revokeObjectURL(url);
      }
    };
  }, [imagePreviewUrls]);

  const nextItemId = () => {
    itemSeqRef.current += 1;
    return `pdf-file-${itemSeqRef.current}`;
  };

  const handleFilesSelection = (files: File[], append: boolean) => {
    if (files.length === 0) return;
    setResult(null);
    resetProgress();
    setCopied(false);

    if (!multiple) {
      const file = files[0];
      if (!isLikelyPdfFile(file)) {
        setSelectedItems([]);
        setErrorKey('invalidFileType');
        return;
      }
      setErrorKey(null);
      setSelectedItems([{ id: nextItemId(), file }]);
      return;
    }

    if (files.some((file) => !isLikelyPdfFile(file))) {
      if (!append) {
        setSelectedItems([]);
      }
      setErrorKey('invalidFileType');
      return;
    }

    const newItems = files.map((file) => ({ id: nextItemId(), file }));
    setErrorKey(null);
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
    setErrorKey(null);
  };

  const handleRemoveItem = (id: string) => {
    setSelectedItems((prev) => prev.filter((item) => item.id !== id));
    setResult(null);
    resetProgress();
    setErrorKey(null);
    setCopied(false);
  };

  const handleReset = () => {
    setSelectedItems([]);
    setResult(null);
    resetProgress();
    setErrorKey(null);
    setCopied(false);
  };

  const handleStartConvert = async () => {
    if (!hasFiles || isConverting) return;

    setErrorKey(null);
    setResult(null);
    setCopied(false);

    await startConversion({
      initialProgress: {
        phase: 'loading',
        current: 0,
        total: selectedItems.length,
        percent: 5,
      },
      run: async (signal, reportProgress) => {
        const output =
          multiple && onConvertMultiple
            ? await onConvertMultiple(
                selectedItems.map((item) => item.file),
                reportProgress,
                signal,
                { merge: mergeOutput },
              )
            : await onConvert(selectedItems[0].file, reportProgress, signal);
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
        setErrorKey('cancelled');
      },
      onError: (error) => {
        console.error(
          `[AnyConvert] Conversion failed (pdf -> ${targetFormat}):`,
          error instanceof ConverterError
            ? { code: error.code, message: error.message, error }
            : error,
        );
        if (error instanceof ConverterError) {
          switch (error.code) {
            case 'INVALID_FILE_TYPE':
              setErrorKey('invalidFileType');
              break;
            case 'EMPTY_PDF':
            case 'EMPTY_FILE':
              setErrorKey('emptyPdf');
              break;
            case 'PASSWORD_PROTECTED':
              setErrorKey('passwordProtected');
              break;
            case 'FILE_TOO_LARGE':
              setErrorKey('fileTooLarge');
              break;
            default:
              setErrorKey('conversionFailed');
              break;
          }
        } else {
          setErrorKey('conversionFailed');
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

  const handleCopyMarkdown = async () => {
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

  const progressText = useMemo(() => {
    if (!progress) return t.converter.converting;
    if (progress.phase === 'loading') return t.converter.loadingDocument;
    if (progress.phase === 'finalizing') return t.converter.finalizing;
    return t.converter.processingPage
      .replace('{current}', String(progress.current))
      .replace('{total}', String(progress.total));
  }, [progress, t]);

  const isImageResult =
    result !== null &&
    result.artifacts.length > 0 &&
    result.artifacts.every((a) => a.mimeType.startsWith('image/'));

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
              {multiple
                ? t.converter.dropzoneTitleMultipleFormat.replace(
                    '{format}',
                    sourceAsset.label,
                  )
                : t.converter.dropzoneTitle}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {multiple
                ? t.converter.dropzoneHintMultipleFormat.replace(
                    '{extensions}',
                    '.pdf',
                  )
                : t.converter.dropzoneHint}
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
      ) : (
        <SelectedFilesPanel
          items={selectedItems}
          sourceAsset={sourceAsset}
          multiple={multiple}
          isConverting={isConverting}
          isDragging={isDragging}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onOpenFilePicker={handleOpenFilePicker}
          onAddMoreFiles={handleAddMoreFiles}
          onMoveItem={handleMoveItem}
          onRemoveItem={handleRemoveItem}
          onReset={handleReset}
        />
      )}

      {hasFiles &&
      !result &&
      (renderOptions || (multiple && mergeable && selectedItems.length > 1)) ? (
        <div className="clay-recessed space-y-3 px-4 py-3.5">
          <p className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
            {t.converter.optionsTitle}
          </p>
          {renderOptions ? renderOptions(isConverting) : null}
          {multiple && mergeable && selectedItems.length > 1 ? (
            <MergeOutputToggle
              merge={mergeOutput}
              disabled={isConverting}
              onChange={setMergeOutput}
            />
          ) : null}
        </div>
      ) : null}

      {errorKey ? (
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
          <span>{t.converter.errors[errorKey]}</span>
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

          {result.hasText === false ? (
            <div
              role="status"
              className="clay-tile flex items-start gap-2 border-amber-200 bg-amber-50/90 px-3 py-2.5 text-xs font-medium text-amber-800"
            >
              <AlertCircle
                className="mt-0.5 h-3.5 w-3.5 shrink-0"
                aria-hidden="true"
              />
              <span>{t.converter.noTextWarning}</span>
            </div>
          ) : null}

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

              <div className="grid max-h-72 grid-cols-1 gap-3 overflow-y-auto pr-1 sm:grid-cols-2">
                {result.artifacts.map((artifact) => {
                  const previewUrl = imagePreviewUrls.get(artifact.fileName);
                  return (
                    <div
                      key={artifact.fileName}
                      className="clay-tile flex flex-col justify-between gap-2.5 p-2.5"
                    >
                      {previewUrl ? (
                        <div className="flex h-32 items-center justify-center overflow-hidden rounded-xl bg-slate-100/80">
                          <img
                            src={previewUrl}
                            alt={artifact.fileName}
                            loading="lazy"
                            decoding="async"
                            className="max-h-full max-w-full object-contain"
                          />
                        </div>
                      ) : null}

                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-slate-900">
                            {selectedItems.length === 1 && artifact.pageNumber
                              ? `${t.converter.pageLabel} ${artifact.pageNumber}`
                              : artifact.fileName}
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
                          className="clay-pill clay-pill-active clay-focus inline-flex shrink-0 cursor-pointer items-center gap-1 px-2.5 py-1.5 text-xs font-semibold"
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
                      onClick={handleCopyMarkdown}
                      data-testid="copy-markdown-button"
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
                          <span>{t.converter.copyMarkdown}</span>
                        </>
                      )}
                    </button>
                  </div>
                  <pre
                    data-testid="markdown-preview"
                    className="clay-tile max-h-52 overflow-auto p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap text-slate-800"
                  >
                    {result.previewText}
                  </pre>
                </div>
              ) : null}

              {result.artifacts.map((artifact) => (
                <div
                  key={artifact.fileName}
                  className="clay-tile flex flex-wrap items-center justify-between gap-3 p-3"
                >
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
              ))}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
