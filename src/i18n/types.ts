export type Locale = 'en' | 'id';

export type SourceCategory =
  | 'pdf'
  | 'docx'
  | 'xlsx'
  | 'pptx'
  | 'jpg'
  | 'png'
  | 'webp'
  | 'avif'
  | 'md'
  | 'txt'
  | 'csv'
  | 'svg'
  | 'mp3'
  | 'mp4'
  | 'wav'
  | 'zip'
  | 'rar'
  | 'tar';

export type FileFormat = SourceCategory;

export type ConverterToolId =
  | 'pdf-to-jpg'
  | 'pdf-to-png'
  | 'pdf-to-docs'
  | 'pdf-to-md'
  | 'docx-to-pdf'
  | 'docx-to-md'
  | 'xlsx-to-csv'
  | 'xlsx-to-pdf'
  | 'pptx-to-pdf'
  | 'pptx-to-jpg'
  | 'pptx-to-png'
  | 'jpg-to-pdf'
  | 'jpg-to-png'
  | 'jpg-to-webp'
  | 'jpg-to-avif'
  | 'png-to-pdf'
  | 'png-to-jpg'
  | 'png-to-webp'
  | 'png-to-avif'
  | 'webp-to-png'
  | 'webp-to-jpg'
  | 'avif-to-pdf'
  | 'avif-to-jpg'
  | 'avif-to-png'
  | 'avif-to-webp'
  | 'md-to-txt'
  | 'txt-to-md'
  | 'txt-to-pdf'
  | 'txt-to-docx'
  | 'csv-to-pdf'
  | 'csv-to-xlsx'
  | 'svg-to-png'
  | 'svg-to-jpg'
  | 'svg-to-webp'
  | 'mp3-to-mp4'
  | 'mp3-to-wav'
  | 'mp4-to-mp3'
  | 'mp4-to-webp'
  | 'wav-to-mp3'
  | 'zip-to-rar'
  | 'zip-to-tar'
  | 'rar-to-zip'
  | 'rar-to-tar'
  | 'tar-to-zip'
  | 'tar-to-rar';

export type FrequentShortcutId =
  | 'scanner-pdf'
  | 'pdf-to-docs'
  | 'docx-to-pdf'
  | 'xlsx-to-pdf'
  | 'pdf-to-jpg'
  | 'pptx-to-pdf'
  | 'mp4-to-mp3'
  | 'png-to-jpg'
  | 'webp-to-png'
  | 'rar-to-zip';

export interface FrequentShortcutCopy {
  title: string;
}

export interface TranslationDictionary {
  brand: {
    name: string;
    logoAlt: string;
  };
  hero: {
    tagline: string;
  };
  controls: {
    searchLabel: string;
    searchPlaceholder: string;
    searchAction: string;
    clearSearchLabel: string;
    fileTypeGroupLabel: string;
    moreFormats: string;
    lookMore: string;
    selectFileTypeHint: string;
    convertersRegionLabel: string;
    languageSwitcherLabel: string;
  };
  frequentSearch: {
    title: string;
    closeLabel: string;
    scannerModalTitle: string;
    items: Record<FrequentShortcutId, FrequentShortcutCopy>;
  };
  categories: Record<SourceCategory, string>;
  status: {
    comingSoon: string;
    available: string;
  };
  emptyState: {
    title: string;
    resetAction: string;
  };
  modal: {
    comingSoonNote: string;
    closeAriaLabel: string;
    dismissButton: string;
    loadingConverter: string;
    loadFailedTitle: string;
    loadFailedOffline: string;
    retryButton: string;
  };
  lookMoreModal: {
    title: string;
    subtitle: string;
    selectionCount: string;
    replaceHint: string;
    selectMoreHint: string;
    imageSoonBadge: string;
    doneButton: string;
  };
  converter: {
    uploadButton: string;
    dropzoneTitle: string;
    dropzoneHint: string;
    dropzoneTitleFormat: string;
    dropzoneHintFormat: string;
    dropzoneTitleMultipleFormat: string;
    dropzoneHintMultipleFormat: string;
    changeFile: string;
    addMoreFiles: string;
    removeFile: string;
    clearAllFiles: string;
    filesSelectedCount: string;
    fileSelectedSingle: string;
    moveUpAriaLabel: string;
    moveDownAriaLabel: string;
    removeFileAriaLabel: string;
    convertButton: string;
    converting: string;
    loadingDocument: string;
    loadingFile: string;
    processingPage: string;
    processingFile: string;
    finalizing: string;
    successTitle: string;
    downloadFile: string;
    shareFile: string;
    downloadAllZip: string;
    copyMarkdown: string;
    copyText: string;
    copied: string;
    convertAnother: string;
    pagesLabel: string;
    pageLabel: string;
    wordsLabel: string;
    blocksLabel: string;
    previewLabel: string;
    optionsTitle: string;
    scaleLabel: string;
    qualityLabel: string;
    imageQualityLabel: string;
    backgroundColorLabel: string;
    transparentBgLabel: string;
    pageBreaksLabel: string;
    pageDividersLabel: string;
    pageSizeLabel: string;
    pageSizeAuto: string;
    pageSizeMatchSlide: string;
    pageSizeMatchImage: string;
    scanModeLabel: string;
    scanModeNormal: string;
    scanModeBwScanner: string;
    scanModeNormalHint: string;
    scanModeBwScannerHint: string;
    renderQualityLabel: string;
    qualityStandard: string;
    qualityHigh: string;
    qualityLossless: string;
    outputModeLabel: string;
    outputModeVector: string;
    outputModeVisual: string;
    outputModeVectorHint: string;
    outputModeVisualHint: string;
    bitrateLabel: string;
    resolutionLabel: string;
    keepLinksLabel: string;
    detectHeadingsLabel: string;
    detectListsLabel: string;
    autoLinkUrlsLabel: string;
    delimiterLabel: string;
    delimiterAuto: string;
    delimiterComma: string;
    delimiterSemicolon: string;
    delimiterTab: string;
    sheetExportLabel: string;
    sheetFirstOnly: string;
    sheetAllZip: string;
    boldHeaderLabel: string;
    autoDetectTypesLabel: string;
    orientationLabel: string;
    orientationAuto: string;
    orientationPortrait: string;
    orientationLandscape: string;
    gridlinesLabel: string;
    sheetTitlesLabel: string;
    fontSizeLabel: string;
    fontFamilyLabel: string;
    fontSans: string;
    fontMono: string;
    preserveLineBreaksLabel: string;
    fpsLabel: string;
    maxWidthLabel: string;
    webpModeLabel: string;
    webpModeAnimated: string;
    webpModePoster: string;
    channelsLabel: string;
    channelsOriginal: string;
    channelsMono: string;
    sampleFormatLabel: string;
    sample16Bit: string;
    sample32Float: string;
    passwordOptionalLabel: string;
    passwordPlaceholder: string;
    rarStoreNotice: string;
    mergeOutputLabel: string;
    mergeOutputMerged: string;
    mergeOutputSeparate: string;
    mergeOutputMergedHint: string;
    mergeOutputSeparateHint: string;
    noTextWarning: string;
    cancelButton: string;
    cancelConfirmTitle: string;
    cancelConfirmBody: string;
    cancelConfirmYes: string;
    cancelConfirmNo: string;
    errors: {
      invalidFileType: string;
      invalidFormat: string;
      emptyPdf: string;
      emptyFile: string;
      passwordProtected: string;
      fileTooLarge: string;
      durationTooLong: string;
      cancelled: string;
      conversionFailed: string;
      genericFailed: string;
    };
  };
  pwa: {
    offlineTitle: string;
    offlineSubtitle: string;
    updateAvailableTitle: string;
    updateAvailableSubtitle: string;
    updateNowButton: string;
    updatingButton: string;
    installTitle: string;
    installSubtitle: string;
    installSubtitleCaching: string;
    installSubtitleReady: string;
    installIosSubtitle: string;
    installButton: string;
    installingButton: string;
    installNavbarLabel: string;
    offlineReadyTitle: string;
    offlineReadySubtitle: string;
  };
  footer: {
    privacyNote: string;
  };
}
