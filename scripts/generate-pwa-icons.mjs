import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const SVG_PATH = path.join(PUBLIC_DIR, 'pwa-icon.svg');

const MASKABLE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#F7FAFF" />
  <g transform="translate(51.2 51.2) scale(0.8)">
    <path
      d="M144 192h208m0 0-48-48m48 48-48 48M368 320H160m0 0 48-48m-48 48 48 48"
      stroke="#2563EB"
      stroke-width="38"
      stroke-linecap="round"
      stroke-linejoin="round"
      fill="none"
    />
  </g>
</svg>`;

async function main() {
  const baseSvg = await fs.readFile(SVG_PATH);
  const maskableBuffer = Buffer.from(MASKABLE_SVG, 'utf8');

  await Promise.all([
    sharp(baseSvg)
      .resize(192, 192)
      .png({ compressionLevel: 9 })
      .toFile(path.join(PUBLIC_DIR, 'pwa-192x192.png')),
    sharp(baseSvg)
      .resize(512, 512)
      .png({ compressionLevel: 9 })
      .toFile(path.join(PUBLIC_DIR, 'pwa-512x512.png')),
    sharp(maskableBuffer)
      .resize(512, 512)
      .png({ compressionLevel: 9 })
      .toFile(path.join(PUBLIC_DIR, 'pwa-maskable-512x512.png')),
    sharp(maskableBuffer)
      .resize(180, 180)
      .png({ compressionLevel: 9 })
      .toFile(path.join(PUBLIC_DIR, 'apple-touch-icon.png')),
  ]);

  console.log('Generated PWA PNG icons in public/.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
