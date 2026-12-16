import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const IMG_DIR = path.join(ROOT_DIR, 'src', 'img');
const OUT_DIR = path.join(IMG_DIR, 'optimized');

const SUPPORTED_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg']);

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function optimizeFile({ inputPath, outputBasePath, resizeOptions, webpOptions, avifOptions }) {
  const inputStat = await fs.stat(inputPath);
  const basePipeline = sharp(inputPath).rotate().resize(resizeOptions);

  const webpPath = `${outputBasePath}.webp`;
  const avifPath = `${outputBasePath}.avif`;

  await Promise.all([
    basePipeline.clone().webp(webpOptions).toFile(webpPath),
    basePipeline.clone().avif(avifOptions).toFile(avifPath),
  ]);

  const [webpStat, avifStat] = await Promise.all([fs.stat(webpPath), fs.stat(avifPath)]);

  return {
    name: path.relative(IMG_DIR, inputPath),
    originalBytes: inputStat.size,
    webpBytes: webpStat.size,
    avifBytes: avifStat.size,
  };
}

async function main() {
  await fs.mkdir(path.join(OUT_DIR, 'logo_ext'), { recursive: true });

  const tasks = [
    {
      inputPath: path.join(IMG_DIR, 'AnyConvert-Clay-crop.png'),
      outputBasePath: path.join(OUT_DIR, 'AnyConvert-Clay-crop'),
      resizeOptions: { width: 512, withoutEnlargement: true },
      webpOptions: { quality: 85, alphaQuality: 92, effort: 6 },
      avifOptions: { quality: 72, effort: 6 },
    },
    {
      inputPath: path.join(IMG_DIR, 'MerryHat.png'),
      outputBasePath: path.join(OUT_DIR, 'MerryHat'),
      resizeOptions: { width: 192, height: 192, fit: 'inside', withoutEnlargement: true },
      webpOptions: { quality: 85, alphaQuality: 92, effort: 6 },
      avifOptions: { quality: 72, effort: 6 },
    },
  ];

  const logoExtDir = path.join(IMG_DIR, 'logo_ext');
  const entries = await fs.readdir(logoExtDir, { withFileTypes: true });
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isFile()) continue;
    const ext = path.extname(entry.name).toLowerCase();
    if (!SUPPORTED_EXTENSIONS.has(ext)) continue;

    const baseName = path.basename(entry.name, path.extname(entry.name));
    tasks.push({
      inputPath: path.join(logoExtDir, entry.name),
      outputBasePath: path.join(OUT_DIR, 'logo_ext', baseName),
      resizeOptions: { width: 256, height: 256, fit: 'inside', withoutEnlargement: true },
      webpOptions: { quality: 82, alphaQuality: 90, effort: 6 },
      avifOptions: { quality: 68, effort: 6 },
    });
  }

  const results = await Promise.all(tasks.map(optimizeFile));

  let totalOrig = 0;
  let totalWebp = 0;
  let totalAvif = 0;

  for (const r of results) {
    totalOrig += r.originalBytes;
    totalWebp += r.webpBytes;
    totalAvif += r.avifBytes;
    console.log(
      `${r.name.padEnd(32)} ${formatBytes(r.originalBytes).padStart(9)} -> WebP ${formatBytes(r.webpBytes).padStart(8)} | AVIF ${formatBytes(r.avifBytes).padStart(8)}`,
    );
  }

  console.log('-'.repeat(76));
  console.log(
    `Total (${results.length} images)`.padEnd(32),
    `${formatBytes(totalOrig).padStart(9)} -> WebP ${formatBytes(totalWebp).padStart(8)} | AVIF ${formatBytes(totalAvif).padStart(8)}`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
