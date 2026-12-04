# AnyConvert

**[AnyConvert](https://anyconvert.my.id)** is a client-side file converter web application that runs **100% locally in your browser**.

## Why AnyConvert?

Most online file converters process files on remote servers, which raises privacy concerns when uploading personal or sensitive documents and makes conversion speed dependent on server load and internet connectivity.

**AnyConvert solves this by keeping everything on your device:**
- **Full Privacy (Upload to yourself):** Your files never leave your device. There are no file uploads, no tracking, and no external network requests during conversion.
- **Fast & Local:** All processing runs directly in the browser using Web APIs and Web Workers.
- **Lightweight & Bilingual:** Minimalist Light Claymorphism interface.

## Development Status

This project is currently in **active development**. Several converters are already ready to use, while others are marked as *Coming Soon*. More file formats and conversion capabilities will continue to be added in future updates.

| Category | Available Now | Coming Soon |
| :--- | :--- | :--- |
| **Documents & Text** | `PDF -> JPG / PNG / DOCS / MD`, `DOCX -> PDF / MD`, `XLSX -> CSV / PDF`, `PPTX -> PDF / JPG / PNG`, `MD <-> TXT`, `TXT -> PDF / DOCS`, `CSV -> XLSX / PDF` | - |
| **Images & Vector** | `JPG <-> PNG <-> WEBP`, `SVG -> PNG / JPG / WEBP` | - |
| **Audio & Video** | `MP3 -> MP4 / WAV`, `MP4 -> MP3 / WEBP`, `WAV -> MP3` | - |
| **Archives** | `ZIP <-> TAR`, `RAR -> ZIP / TAR` | `ZIP -> RAR`, `TAR -> RAR` |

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

Contributions and collaborations are very welcome. You are free to reuse this project or build and extend directly from this repository. Feel free to open an issue or submit a pull request if you would like to collaborate.

All contributors are required to sign the [Contributor License Agreement (CLA)](./CLA.md) before their first Pull Request can be merged. When you open a PR, the CLA bot will prompt you to sign directly via a PR comment.

## License

This project is licensed under the **GNU Affero General Public License v3.0 (AGPL-3.0)**. See the [LICENSE](./LICENSE) file for details.
##
Build by **[misterzuko](https://github.com/misterzuko)** :v
