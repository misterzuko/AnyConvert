import type { Locale } from '../i18n/types';

export const SITE_URL = 'https://www.anyconvert.my.id';
export const OG_IMAGE_URL = `${SITE_URL}/og-image.png`;
export const SUPPORTED_FORMATS_SUMMARY =
  'PDF · DOCX · XLSX · PPTX · JPG · PNG · WEBP · AVIF · HEIC · BMP · TIFF · SVG · ICO · MD · TXT · CSV · EPUB · MP3 · MP4 · WAV · M4A · FLAC · OGG · ZIP · RAR · TAR · 7Z · JSON · YAML · XML';

export const SEO_LOCALES: readonly Locale[] = [
  'en',
  'id',
  'de',
  'ja',
  'ru',
  'hi',
  'fil',
  'zh',
];

export interface SeoFaqItem {
  question: string;
  answer: string;
}

export interface LocaleSeoMeta {
  locale: Locale;
  /** Value for <html lang="..."> */
  htmlLang: string;
  /** Value for <link rel="alternate" hreflang="..."> */
  hreflang: string;
  /** URL pathname with trailing slash for consistency with canonicals & sitemap */
  path: string;
  /** Open Graph locale identifier */
  ogLocale: string;
  /** Short visible language code for compact footer switcher */
  shortLabel: string;
  /** Native language display name */
  nativeName: string;
  /** SEO <title> */
  title: string;
  /** SEO <meta name="description"> */
  description: string;
  /** Keywords meta tag (primarily helpful for non-Google engines like Yandex/Baidu) */
  keywords: string;
  /** Clean hero/fallback H1 for static non-JS crawlers (app keeps brand tagline) */
  staticHeadline: string;
  /** Concise JSON-LD WebApplication description */
  schemaDescription: string;
  /** Footer FAQ section heading */
  faqHeading: string;
  /** Footer supported formats label */
  formatsLabel: string;
  /** Footer language links aria-label */
  languagesLabel: string;
  /** Localized FAQs rendered cleanly in footer & FAQPage JSON-LD */
  faq: readonly SeoFaqItem[];
}

export const LOCALE_SEO_META: Record<Locale, LocaleSeoMeta> = {
  en: {
    locale: 'en',
    htmlLang: 'en',
    hreflang: 'en',
    path: '/',
    ogLocale: 'en_US',
    shortLabel: 'EN',
    nativeName: 'English',
    title: 'AnyConvert — Free Offline File Converter (No Upload)',
    description:
      'Convert 88+ file pairs 100% locally in your browser with zero file uploads. Free offline converter for PDF, DOCX, XLSX, PPTX, HEIC, JPG, PNG, WEBP, MP4, MP3, ZIP, RAR, 7Z, JSON, and EPUB.',
    keywords:
      'free file converter, no upload file converter, offline file converter, client-side file converter, private pdf converter, pdf to word no upload, heic to png offline, jpg to pdf, mp4 to mp3 browser, rar to zip, json to yaml',
    staticHeadline: 'AnyConvert — Free Offline File Converter With Zero Uploads',
    schemaDescription:
      'Free 100% client-side file converter running locally in your browser with zero file uploads. Supports 88 conversions across documents (PDF, DOCX, XLSX, PPTX, MD, TXT, CSV, EPUB), images (JPG, PNG, WEBP, AVIF, HEIC, BMP, TIFF, SVG, ICO), audio & video (MP3, MP4, WAV, M4A, FLAC, OGG), archives (ZIP, RAR, TAR, 7Z), and data (JSON, YAML, XML).',
    faqHeading: 'FAQ',
    formatsLabel: 'Formats',
    languagesLabel: 'Languages',
    faq: [
      {
        question: 'Are my files uploaded to a server?',
        answer:
          'No. Every conversion runs 100% locally inside your browser using Web APIs and WebAssembly. Your files never leave your device, so sensitive documents and private photos stay completely private.',
      },
      {
        question: 'Can I use AnyConvert offline without installing software?',
        answer:
          'Yes. Open it straight in your browser with no signup or software installation required. If you install AnyConvert as a PWA, all 88 converters are cached for full offline use.',
      },
      {
        question: 'Which file formats are supported for free?',
        answer:
          'AnyConvert supports 30 formats and 88 conversions for free: PDF, DOCX, XLSX, PPTX, MD, TXT, CSV, EPUB, JPG, PNG, WEBP, AVIF, HEIC, BMP, TIFF, SVG, ICO, MP3, MP4, WAV, M4A, FLAC, OGG, ZIP, RAR, TAR, 7Z, JSON, YAML, and XML.',
      },
    ],
  },
  id: {
    locale: 'id',
    htmlLang: 'id',
    hreflang: 'id',
    path: '/id/',
    ogLocale: 'id_ID',
    shortLabel: 'ID',
    nativeName: 'Bahasa Indonesia',
    title: 'AnyConvert — Konverter File Gratis Tanpa Upload & Offline',
    description:
      'Ubah file 100% lokal di browser tanpa upload ke server. Konverter gratis & offline untuk PDF ke Word, JPG ke PDF, HEIC ke PNG, XLSX, PPTX, MP4 ke MP3, ZIP, RAR, 7Z, JSON, dan EPUB.',
    keywords:
      'konverter file gratis, konverter file tanpa upload, konverter file offline, ubah pdf ke word tanpa upload, jpg ke pdf gratis, heic ke png, ubah foto jadi pdf tanpa aplikasi, mp4 ke mp3, rar ke zip gratis',
    staticHeadline: 'AnyConvert — Konverter File Gratis, Lokal & Tanpa Upload',
    schemaDescription:
      'Konverter file 100% sisi klien yang berjalan lokal di browser tanpa upload ke server. Mendukung 88 konversi dokumen (PDF, DOCX, XLSX, PPTX, MD, TXT, CSV, EPUB), gambar (JPG, PNG, WEBP, AVIF, HEIC, BMP, TIFF, SVG, ICO), audio/video (MP3, MP4, WAV, M4A, FLAC, OGG), arsip (ZIP, RAR, TAR, 7Z), dan data (JSON, YAML, XML).',
    faqHeading: 'FAQ',
    formatsLabel: 'Format',
    languagesLabel: 'Bahasa',
    faq: [
      {
        question: 'Apakah file saya di-upload ke server saat konversi?',
        answer:
          'Tidak. Semua proses berjalan 100% lokal di browser Anda memakai Web API dan WebAssembly. Dokumen sensitif seperti KTP, kontrak, atau foto pribadi tidak pernah keluar dari perangkat Anda.',
      },
      {
        question: 'Apakah bisa dipakai offline dan tanpa install aplikasi?',
        answer:
          'Bisa. Langsung buka di browser tanpa daftar atau instalasi tambahan. Jika dipasang sebagai PWA, seluruh 88 konverter dapat dipakai secara offline tanpa koneksi internet.',
      },
      {
        question: 'Format file apa saja yang didukung secara gratis?',
        answer:
          'Tersedia 88 konversi gratis meliputi PDF ke Word/JPG/PNG, JPG ke PDF, HEIC ke JPG/PNG, XLSX, PPTX, MD, TXT, CSV, EPUB, WEBP, AVIF, SVG, ICO, MP3, MP4, WAV, FLAC, M4A, OGG, ZIP, RAR, TAR, 7Z, JSON, YAML, dan XML.',
      },
    ],
  },
  de: {
    locale: 'de',
    htmlLang: 'de',
    hreflang: 'de',
    path: '/de/',
    ogLocale: 'de_DE',
    shortLabel: 'DE',
    nativeName: 'Deutsch',
    title: 'AnyConvert — Datei-Konverter ohne Upload & Offline (Kostenlos)',
    description:
      'Dateien 100% lokal im Browser konvertieren – ohne Server-Upload & DSGVO-freundlich. Kostenloser Offline-Konverter für PDF, Word, HEIC, JPG, PNG, WEBP, MP4, MP3, ZIP, RAR, 7Z, JSON & EPUB.',
    keywords:
      'datei konverter ohne upload, pdf konverter dsgvo konform, bild konverter offline, pdf in word umwandeln ohne upload, heic in jpg lokal, kostenloser datei konverter, mp4 in mp3 ohne installation, rar in zip',
    staticHeadline: 'AnyConvert — Kostenloser Datei-Konverter ohne Upload',
    schemaDescription:
      'Kostenloser, 100% clientseitiger Datei-Konverter lokal im Browser – ohne Datei-Upload und datenschutzfreundlich (DSGVO-konformes Prinzip). 88 Konvertierungen für PDF, Office, Bilder, HEIC, Audio, Video, Archive (ZIP, RAR, 7Z), EPUB und JSON/YAML/XML.',
    faqHeading: 'FAQ',
    formatsLabel: 'Formate',
    languagesLabel: 'Sprachen',
    faq: [
      {
        question: 'Werden meine Dateien auf einen Server hochgeladen?',
        answer:
          'Nein. Alle Konvertierungen laufen zu 100% lokal in Ihrem Browser über Web-APIs und WebAssembly. Vertrauliche Verträge, Ausweise oder private Fotos verlassen Ihr Gerät niemals – ideal für hohe Datenschutz- und DSGVO-Anforderungen.',
      },
      {
        question: 'Funktioniert AnyConvert offline ohne Installation?',
        answer:
          'Ja. Keine Registrierung und keine Software-Installation nötig. Wenn Sie AnyConvert als PWA installieren, stehen alle 88 Konverter auch komplett offline zur Verfügung.',
      },
      {
        question: 'Welche Dateiformate werden kostenlos unterstützt?',
        answer:
          'Unterstützt werden 30 Formate und 88 Umwandlungen: PDF, DOCX, XLSX, PPTX, MD, TXT, CSV, EPUB, JPG, PNG, WEBP, AVIF, HEIC, BMP, TIFF, SVG, ICO, MP3, MP4, WAV, M4A, FLAC, OGG, ZIP, RAR, TAR, 7Z, JSON, YAML und XML.',
      },
    ],
  },
  ja: {
    locale: 'ja',
    htmlLang: 'ja',
    hreflang: 'ja',
    path: '/ja/',
    ogLocale: 'ja_JP',
    shortLabel: 'JA',
    nativeName: '日本語',
    title: 'AnyConvert — 無料ファイル変換（インストール不要・安全・オフライン）',
    description:
      'サーバー送信なし・ブラウザ内で100%ローカル処理する安全な無料ファイル変換ツール。PDF・Word・HEIC・JPG・PNG・WEBP・MP4・MP3・ZIP・RAR・7Z・JSON・EPUBなど88種類に対応。',
    keywords:
      'ファイル変換 無料, ファイル変換 インストール不要 安全, ファイル変換 オフライン, サーバーに保存されない ファイル変換, pdf word 変換 安全, heic jpg 変換 オフライン, webp png 変換, mp4 mp3 変換, rar zip 変換',
    staticHeadline: 'AnyConvert — サーバー送信なしの安全な無料ファイル変換',
    schemaDescription:
      'サーバーへのアップロード不要、ブラウザ内で100%ローカル処理する無料ファイル変換アプリ。PDF・Office文書・画像（HEIC/WEBP/AVIF/SVG）・音声動画（MP3/MP4/WAV/FLAC）・アーカイブ（ZIP/RAR/7Z）・EPUB・JSON/YAML/XMLの88変換に対応。',
    faqHeading: 'よくある質問',
    formatsLabel: '対応形式',
    languagesLabel: '言語',
    faq: [
      {
        question: 'ファイルはサーバーにアップロードされますか？',
        answer:
          'いいえ。すべての変換処理はブラウザ内（Web API・WebAssembly）で100%ローカル実行されます。社外秘の書類や個人情報が外部サーバーに送信・保存されることはありません。',
      },
      {
        question: 'インストール不要・オフラインで使えますか？',
        answer:
          'はい。ソフトのインストールや会員登録なしで、ブラウザを開くだけですぐに使えます。PWAとしてインストールすると、オフライン環境でも全88ツールを利用できます。',
      },
      {
        question: '無料で変換できるファイル形式は？',
        answer:
          'PDF、DOCX、XLSX、PPTX、MD、TXT、CSV、EPUB、JPG、PNG、WEBP、AVIF、HEIC、BMP、TIFF、SVG、ICO、MP3、MP4、WAV、M4A、FLAC、OGG、ZIP、RAR、TAR、7Z、JSON、YAML、XMLの計30形式（88変換）に無料対応しています。',
      },
    ],
  },
  ru: {
    locale: 'ru',
    htmlLang: 'ru',
    hreflang: 'ru',
    path: '/ru/',
    ogLocale: 'ru_RU',
    shortLabel: 'RU',
    nativeName: 'Русский',
    title: 'AnyConvert — Конвертер файлов бесплатно, без загрузки на сервер',
    description:
      'Конвертируйте файлы на 100% локально в браузере без регистрации и загрузки на сервер. Бесплатный офлайн-конвертер для PDF, Word, HEIC, JPG, PNG, WEBP, MP4, MP3, ZIP, RAR, 7Z, JSON и EPUB.',
    keywords:
      'конвертер файлов онлайн бесплатно, конвертер файлов без регистрации, конвертер без загрузки на сервер, офлайн конвертер файлов, pdf в word бесплатно, heic в jpg, png в jpg, mp4 в mp3, rar в zip',
    staticHeadline: 'AnyConvert — Безопасный конвертер файлов без загрузки на сервер',
    schemaDescription:
      'Бесплатный клиентский конвертер файлов, работающий локально в браузере без загрузки на сервер. 88 направлений конвертации: PDF, DOCX, XLSX, PPTX, MD, TXT, CSV, EPUB, JPG, PNG, WEBP, AVIF, HEIC, BMP, TIFF, SVG, ICO, MP3, MP4, WAV, M4A, FLAC, OGG, ZIP, RAR, TAR, 7Z, JSON, YAML, XML.',
    faqHeading: 'Частые вопросы',
    formatsLabel: 'Форматы',
    languagesLabel: 'Языки',
    faq: [
      {
        question: 'Загружаются ли мои файлы на сервер?',
        answer:
          'Нет. Вся обработка выполняется на 100% локально в вашем браузере с помощью Web API и WebAssembly. Ваши документы и личные фото не покидают устройство.',
      },
      {
        question: 'Можно ли использовать конвертер офлайн и без регистрации?',
        answer:
          'Да. Регистрация и установка программ не требуются. При установке AnyConvert как PWA все 88 конвертеров работают полностью офлайн.',
      },
      {
        question: 'Какие форматы файлов поддерживаются бесплатно?',
        answer:
          'Доступно 88 бесплатных конвертаций: PDF, DOCX, XLSX, PPTX, MD, TXT, CSV, EPUB, JPG, PNG, WEBP, AVIF, HEIC, BMP, TIFF, SVG, ICO, MP3, MP4, WAV, M4A, FLAC, OGG, ZIP, RAR, TAR, 7Z, JSON, YAML и XML.',
      },
    ],
  },
  hi: {
    locale: 'hi',
    htmlLang: 'hi',
    hreflang: 'hi',
    path: '/hi/',
    ogLocale: 'hi_IN',
    shortLabel: 'HI',
    nativeName: 'हिन्दी',
    title: 'AnyConvert — फ्री ऑफलाइन फाइल कन्वर्टर (बिना अपलोड के)',
    description:
      'अपने ब्राउज़र में 100% लोकली फाइलें बदलें — बिना सर्वर अपलोड के। PDF to Word, JPG to PDF, HEIC to PNG, MP4 to MP3, ZIP, RAR, 7Z, JSON और EPUB के लिए फ्री ऑफलाइन कन्वर्टर।',
    keywords:
      'फ्री फाइल कन्वर्टर, बिना अपलोड फाइल कन्वर्टर, ऑफलाइन फाइल कन्वर्टर, pdf ko word me kaise badle, photo se pdf kaise banaye, pdf to word converter free, jpg to pdf, heic to jpg free, mp4 to mp3',
    staticHeadline: 'AnyConvert — फ्री और प्राइवेट ऑफलाइन फाइल कन्वर्टर',
    schemaDescription:
      '100% क्लाइंट-साइड फ्री फाइल कन्वर्टर जो बिना सर्वर अपलोड के सीधे आपके ब्राउज़र में चलता है। PDF, DOCX, XLSX, PPTX, HEIC, JPG, PNG, WEBP, MP4, MP3, WAV, ZIP, RAR, 7Z, JSON और EPUB सहित 88 कन्वर्ज़न उपलब्ध।',
    faqHeading: 'सामान्य प्रश्न (FAQ)',
    formatsLabel: 'फॉर्मेट्स',
    languagesLabel: 'भाषाएँ',
    faq: [
      {
        question: 'क्या मेरी फाइलें किसी सर्वर पर अपलोड होती हैं?',
        answer:
          'नहीं। सभी फाइलें सीधे आपके ब्राउज़र में 100% लोकली प्रोसेस होती हैं। आपके दस्तावेज़, आधार/पैन या निजी फोटो कभी भी आपके डिवाइस से बाहर नहीं जाते।',
      },
      {
        question: 'क्या इसे बिना ऐप इंस्टॉल किए और ऑफलाइन उपयोग कर सकते हैं?',
        answer:
          'हाँ। बिना साइन-अप और बिना किसी सॉफ्टवेयर के सीधे ब्राउज़र में उपयोग करें। PWA के रूप में इंस्टॉल करने पर सभी 88 कन्वर्टर ऑफलाइन भी काम करते हैं।',
      },
      {
        question: 'PDF ko Word ya Photo se PDF banane ke liye कौन से फॉर्मेट मिलते हैं?',
        answer:
          'यहाँ PDF, DOCX, XLSX, PPTX, MD, TXT, CSV, EPUB, JPG, PNG, WEBP, AVIF, HEIC, BMP, TIFF, SVG, ICO, MP3, MP4, WAV, M4A, FLAC, OGG, ZIP, RAR, TAR, 7Z, JSON, YAML और XML के 88 फ्री टूल उपलब्ध हैं।',
      },
    ],
  },
  fil: {
    locale: 'fil',
    htmlLang: 'fil',
    hreflang: 'fil',
    path: '/fil/',
    ogLocale: 'fil_PH',
    shortLabel: 'FIL',
    nativeName: 'Filipino',
    title: 'AnyConvert — Free Offline File Converter (Walang Upload)',
    description:
      'I-convert ang files nang 100% lokal sa iyong browser nang walang server upload. Free offline converter para sa PDF to Word, HEIC to JPG/PNG, JPG to PDF, MP4 to MP3, ZIP, RAR, at 7Z.',
    keywords:
      'free file converter philippines, offline file converter, no upload pdf converter, pdf to word converter free, heic to jpg converter free, jpg to pdf, mp4 to mp3 browser, rar to zip free',
    staticHeadline: 'AnyConvert — Free & Private Offline File Converter',
    schemaDescription:
      '100% client-side at libreng file converter na tumatakbo nang lokal sa iyong browser nang walang file upload. May 88 conversions para sa PDF, Word, Excel, PowerPoint, HEIC, JPG, PNG, WEBP, MP4, MP3, ZIP, RAR, 7Z, JSON, at EPUB.',
    faqHeading: 'FAQ',
    formatsLabel: 'Mga Format',
    languagesLabel: 'Mga Wika',
    faq: [
      {
        question: 'Ina-upload ba ang mga file ko sa server?',
        answer:
          'Hindi. Ang lahat ng conversion ay 100% lokal na ginagawa sa loob ng iyong browser gamit ang Web APIs at WebAssembly. Ligtas at pribado ang mga dokumento at larawan mo sa iyong device.',
      },
      {
        question: 'Pwede ba itong gamitin nang offline at walang install?',
        answer:
          'Oo. Buksan lang sa browser — walang account at walang watermark. Kung i-install bilang PWA, gagana ang lahat ng 88 converter kahit walang internet.',
      },
      {
        question: 'Anong file formats ang suportado (tulad ng HEIC to JPG at PDF to Word)?',
        answer:
          'Suportado nang libre ang 30 formats at 88 conversions kabilang ang HEIC (iPhone photos), PDF, DOCX, XLSX, PPTX, JPG, PNG, WEBP, AVIF, SVG, ICO, MP3, MP4, WAV, FLAC, M4A, OGG, ZIP, RAR, TAR, 7Z, JSON, YAML, XML, at EPUB.',
      },
    ],
  },
  zh: {
    locale: 'zh',
    htmlLang: 'zh',
    hreflang: 'zh-Hans',
    path: '/zh/',
    ogLocale: 'zh_CN',
    shortLabel: 'ZH',
    nativeName: '简体中文',
    title: 'AnyConvert — 免费本地文件转换器（不上传·保护隐私·离线可用）',
    description:
      '100% 浏览器本地处理，文件绝不上传服务器。免费离线转换 PDF、Word、Excel、PPT、HEIC、JPG、PNG、WEBP、MP4、MP3、ZIP、RAR、7Z、JSON 与 EPUB 等 88 种格式。',
    keywords:
      '在线文件转换 免费, 本地文件转换 不上传, 保护隐私 文件转换, 离线转换工具, pdf转word 不上传, heic转jpg 本地, webp转png, mp4转mp3, rar转zip, json转yaml',
    staticHeadline: 'AnyConvert — 100% 本地不上传的免费文件转换器',
    schemaDescription:
      '纯前端客户端免费文件转换工具，所有文件完全在您的浏览器本地处理，不上传至任何服务器，保护个人与办公隐私。支持 PDF、DOCX、XLSX、PPTX、HEIC、JPG、PNG、WEBP、AVIF、SVG、MP3、MP4、WAV、FLAC、ZIP、RAR、7Z、JSON、YAML、XML、EPUB 共 88 种转换。',
    faqHeading: '常见问题',
    formatsLabel: '支持格式',
    languagesLabel: '语言',
    faq: [
      {
        question: '我的文件会上传到服务器吗？',
        answer:
          '不会。所有格式转换均通过 Web API 与 WebAssembly 在您的浏览器本地 100% 完成，文件绝不离开您的设备，有效保护敏感文档与隐私。',
      },
      {
        question: '需要注册或安装软件吗？支持离线使用吗？',
        answer:
          '无需注册、无需安装软件，打开网页即可免费使用。若安装为 PWA 应用，全部 88 个转换器均可离线运行。',
      },
      {
        question: '免费支持哪些文件格式转换？',
        answer:
          '支持 30 种格式与 88 种转换：PDF、DOCX、XLSX、PPTX、MD、TXT、CSV、EPUB、JPG、PNG、WEBP、AVIF、HEIC、BMP、TIFF、SVG、ICO、MP3、MP4、WAV、M4A、FLAC、OGG、ZIP、RAR、TAR、7Z、JSON、YAML 与 XML。',
      },
    ],
  },
};

export function getCanonicalUrl(locale: Locale): string {
  return `${SITE_URL}${LOCALE_SEO_META[locale].path}`;
}

export function getLocaleFromPathname(pathname: string): Locale | null {
  const match = pathname.match(/^\/(en|id|ru|hi|fil|zh|ja|de)(?:\/|$)/i);
  if (!match) return null;
  const code = match[1].toLowerCase() as Locale;
  return code;
}

export function getLocalePath(locale: Locale): string {
  return LOCALE_SEO_META[locale].path;
}

export interface AlternateLink {
  hreflang: string;
  href: string;
}

export function getAlternateLinks(): AlternateLink[] {
  const links: AlternateLink[] = SEO_LOCALES.map((locale) => ({
    hreflang: LOCALE_SEO_META[locale].hreflang,
    href: getCanonicalUrl(locale),
  }));
  links.push({
    hreflang: 'x-default',
    href: `${SITE_URL}/`,
  });
  return links;
}

export function buildStructuredData(locale: Locale): Record<string, unknown>[] {
  const meta = LOCALE_SEO_META[locale];
  const canonical = getCanonicalUrl(locale);

  const webApp = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: 'AnyConvert',
    url: canonical,
    inLanguage: meta.htmlLang,
    applicationCategory: 'UtilitiesApplication',
    operatingSystem: 'Any',
    browserRequirements:
      'Requires a modern web browser with JavaScript and WebAssembly enabled',
    description: meta.schemaDescription,
    isAccessibleForFree: true,
    image: OG_IMAGE_URL,
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
    },
    featureList: [
      '100% client-side local file processing with zero uploads',
      'Offline PWA support across all 88 converters',
      'No signup, no watermarks, free to use',
      '8 supported languages',
    ],
  };

  const faqPage = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    inLanguage: meta.htmlLang,
    mainEntity: meta.faq.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  };

  return [webApp, faqPage];
}
