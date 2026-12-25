<div align="center">

<h1>AnyConvert</h1>

<p>
  <strong><a href="https://www.anyconvert.my.id/">AnyConvert</a></strong> is a client-side file converter web application that runs <strong>100% locally in your browser</strong>.
</p>

</div>

---

## Why AnyConvert?

Most online file converters process files on remote servers, which raises privacy concerns when uploading personal or sensitive documents and makes conversion speed dependent on server load and internet connectivity.

**AnyConvert solves this by keeping everything on your device:**
- **Full Privacy (Upload to yourself):** Your files never leave your device. There are no file uploads, no tracking, and no external network requests during conversion.
- **Fast & Local:** All processing runs directly in the browser using Web APIs and Web Workers.
- **Lightweight & Bilingual:** Minimalist Light Claymorphism interface.

## Supported Converters

This project is in **active development**, and all converters listed below are ready to use directly in your browser. More file formats and conversion capabilities will continue to be added in future updates.

| Category | Available Converters |
| :--- | :--- |
| **Documents & Text** | `PDF -> JPG / PNG / DOCS / MD`, `DOCX -> PDF / MD`, `XLSX -> CSV / PDF`, `PPTX -> PDF / JPG / PNG`, `MD <-> TXT`, `TXT -> PDF / DOCS`, `CSV -> XLSX / PDF` |
| **Images & Vector** | `JPG <-> PNG <-> WEBP <-> AVIF`, `JPG / PNG / WEBP / AVIF / BMP / TIFF / HEIC -> PDF`, `BMP / TIFF / HEIC -> PNG / JPG / WEBP`, `JPG / PNG / WEBP / SVG -> ICO`, `SVG -> PNG / JPG / WEBP / AVIF / PDF` |
| **Audio & Video** | `MP3 -> MP4 / WAV`, `MP4 -> MP3 / WEBP`, `WAV -> MP3` |
| **Archives** | `ZIP <-> TAR`, `ZIP <-> RAR`, `TAR <-> RAR` |

## Tech Stack

- **[Preact](https://preactjs.com/):** Lightweight component-based UI framework
- **[TypeScript](https://www.typescriptlang.org/):** Strict type safety across UI and converter modules
- **[Vite](https://vite.dev/):** Fast dev server and static bundler with ES Module Web Worker support
- **[Tailwind CSS v4](https://tailwindcss.com/):** Utility-first styling with custom local design tokens
- **[Vitest](https://vitest.dev/)**, **[jsdom](https://github.com/jsdom/jsdom)**, & **[Testing Library](https://testing-library.com/):** Unit and integration testing

## Libraries & Credits

AnyConvert runs entirely in the browser thanks to these open-source projects:

| Library | Role in AnyConvert |
| :--- | :--- |
| **[pdfjs-dist](https://mozilla.github.io/pdf.js/)** (Mozilla PDF.js) | Client-side PDF text extraction and page rendering |
| **[pdf-lib](https://pdf-lib.js.org)** | Client-side PDF creation and document assembly |
| **[docx](https://docx.js.org)** | Programmatic `.docx` file generation in the browser |
| **[docx-preview](https://github.com/VolodymyrBaydalka/docxjs)** | Visual `.docx` rendering in the browser |
| **[html2canvas-pro](https://yorickshan.github.io/html2canvas-pro/)** | DOM-to-canvas rasterization for PDF export |
| **[jszip](https://github.com/Stuk/jszip)** | Client-side `.zip` archive creation and extraction |
| **[mp4-muxer](https://github.com/Vanilagy/mp4-muxer)** | Browser-based `.mp4` container muxing with WebCodecs |
| **[@breezystack/lamejs](https://github.com/shijinyu/lamejs)** | JavaScript-based MP3 audio encoding |
| **[utif2](https://github.com/photopea/UTIF.js)** | Lightweight pure-JS TIFF decoding in the browser |
| **[heic-to](https://github.com/hoppergee/heic-to)** | Lazy-loaded client-side HEIC/HEIF WASM decoding |
| **[lucide-preact](https://lucide.dev)** | Clean, lightweight inline vector UI icons |
| **[sharp](https://sharp.pixelplumbing.com)** *(dev)* | Build-time image asset optimization to WebP and AVIF |

Special thanks to all maintainers and contributors behind these open-source libraries.

## Local Development

```bash
npm install
npm run dev      # Start local dev server
npm test         # Run unit and integration tests
npm run build    # Type-check and build production bundle to dist/
```

## Contributing

Contributions and collaborations are very welcome. You are free to reuse this project or build and extend directly from this repository. Feel free to open an issue or submit a pull request if you would like to collaborate. See the [CONTRIBUTING](./CONTRIBUTING.md) file for details.

## License

This project is licensed under the **GNU Affero General Public License v3.0 (AGPL-3.0)**. See the [LICENSE](./LICENSE) file for details.

---

<div align="center">

Built by **[misterzuko](https://github.com/misterzuko)** :v

</div>
