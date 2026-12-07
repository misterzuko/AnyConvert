export type Locale = 'en' | 'id';

export type SourceCategory =
  | 'pdf'
  | 'docx'
  | 'xlsx'
  | 'pptx'
  | 'jpg'
  | 'png'
  | 'webp'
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
  | 'png-to-pdf'
  | 'png-to-jpg'
  | 'png-to-webp'
  | 'webp-to-png'
  | 'webp-to-jpg'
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
    changeFile: string;
    removeFile: string;
    convertButton: string;
    converting: string;
    loadingDocument: string;
    loadingFile: string;
    processingPage: string;
    processingFile: string;
    finalizing: string;
    successTitle: string;
    downloadFile: string;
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
  };
  footer: {
    privacyNote: string;
  };
}
