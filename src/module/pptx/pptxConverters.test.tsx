import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { I18nProvider } from '../../i18n/useI18n';
import { readBlobAsArrayBuffer } from '../shared/fileReaderUtils';
import { parsePptxFile } from './shared/pptxParser';
import { convertPptxToJpg, pptxToJpgModule, PptxToJpgView } from './to_jpg';
import { convertPptxToPdf, pptxToPdfModule, PptxToPdfView } from './to_pdf';
import { convertPptxToPng, pptxToPngModule, PptxToPngView } from './to_png';

// 1x1 red PNG pixel
const TINY_PNG_BYTES = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53, 0xde, 0x00, 0x00, 0x00,
  0x0c, 0x49, 0x44, 0x41, 0x54, 0x08, 0xd7, 0x63, 0xf8, 0xcf, 0xc0, 0x00,
  0x00, 0x03, 0x01, 0x01, 0x00, 0x18, 0xdd, 0x8d, 0xb0, 0x00, 0x00, 0x00,
  0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);

async function buildSamplePptxFile(
  name = 'deck.pptx',
  slideCount = 2,
): Promise<File> {
  const zip = new JSZip();

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="png" ContentType="image/png"/>
</Types>`,
  );

  zip.file(
    'ppt/theme/theme1.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Office">
  <a:themeElements>
    <a:clrScheme name="Office">
      <a:dk1><a:srgbClr val="0F172A"/></a:dk1>
      <a:lt1><a:srgbClr val="FFFFFF"/></a:lt1>
      <a:dk2><a:srgbClr val="1E293B"/></a:dk2>
      <a:lt2><a:srgbClr val="F1F5F9"/></a:lt2>
      <a:accent1><a:srgbClr val="2563EB"/></a:accent1>
      <a:accent2><a:srgbClr val="EA580C"/></a:accent2>
      <a:accent3><a:srgbClr val="16A34A"/></a:accent3>
      <a:accent4><a:srgbClr val="9333EA"/></a:accent4>
      <a:accent5><a:srgbClr val="0891B2"/></a:accent5>
      <a:accent6><a:srgbClr val="CA8A04"/></a:accent6>
      <a:hlink><a:srgbClr val="2563EB"/></a:hlink>
      <a:folHlink><a:srgbClr val="7C3AED"/></a:folHlink>
    </a:clrScheme>
    <a:fontScheme name="Office">
      <a:majorFont><a:latin typeface="Calibri Light"/></a:majorFont>
      <a:minorFont><a:latin typeface="Calibri"/></a:minorFont>
    </a:fontScheme>
  </a:themeElements>
</a:theme>`,
  );

  zip.file(
    'ppt/slideMasters/slideMaster1.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<p:sldMaster xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  <p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
</p:sldMaster>`,
  );

  zip.file(
    'ppt/slideMasters/_rels/slideMaster1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>
</Relationships>`,
  );

  zip.file(
    'ppt/slideLayouts/slideLayout1.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<p:sldLayout xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  <p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
</p:sldLayout>`,
  );

  zip.file(
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>`,
  );

  zip.file('ppt/media/image1.png', TINY_PNG_BYTES);

  const sldIds: string[] = [];
  const presRels: string[] = [];
  for (let i = 1; i <= slideCount; i++) {
    sldIds.push(`<p:sldId id="${255 + i}" r:id="rId${i}"/>`);
    presRels.push(
      `<Relationship Id="rId${i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i}.xml"/>`,
    );
  }

  zip.file(
    'ppt/presentation.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <p:sldIdLst>${sldIds.join('')}</p:sldIdLst>
  <p:sldSz cx="12192000" cy="6858000" type="screen16x9"/>
</p:presentation>`,
  );

  zip.file(
    'ppt/_rels/presentation.xml.rels',
    `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${presRels.join('\n  ')}
</Relationships>`,
  );

  zip.file(
    'ppt/slides/slide1.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <p:cSld>
    <p:bg><p:bgPr><a:solidFill><a:schemeClr val="lt2"/></a:solidFill></p:bgPr></p:bg>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr/>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="609600" y="457200"/><a:ext cx="10972800" cy="1143000"/></a:xfrm>
          <a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val 12000"/></a:avLst></a:prstGeom>
          <a:solidFill><a:schemeClr val="accent1"/></a:solidFill>
        </p:spPr>
        <p:txBody>
          <a:bodyPr anchor="ctr"/>
          <a:p>
            <a:pPr algn="ctr"/>
            <a:r><a:rPr sz="3200" b="1"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:rPr><a:t>Q4 Strategy Deck</a:t></a:r>
          </a:p>
        </p:txBody>
      </p:sp>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="3" name="Bullets"/><p:cNvSpPr/><p:nvPr><p:ph type="body"/></p:nvPr></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="609600" y="2000000"/><a:ext cx="6000000" cy="3000000"/></a:xfrm>
        </p:spPr>
        <p:txBody>
          <a:bodyPr/>
          <a:p>
            <a:pPr><a:buChar char="•"/></a:pPr>
            <a:r><a:rPr sz="2000"/><a:t>Client-side PPTX rendering</a:t></a:r>
          </a:p>
        </p:txBody>
      </p:sp>
      <p:pic>
        <p:nvPicPr><p:cNvPr id="4" name="Logo"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr>
        <p:blipFill><a:blip r:embed="rId2"/></p:blipFill>
        <p:spPr><a:xfrm><a:off x="7200000" y="2000000"/><a:ext cx="2400000" cy="2400000"/></a:xfrm><a:prstGeom prst="rect"/></p:spPr>
      </p:pic>
    </p:spTree>
  </p:cSld>
</p:sld>`,
  );

  zip.file(
    'ppt/slides/_rels/slide1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image1.png"/>
</Relationships>`,
  );

  if (slideCount >= 2) {
    zip.file(
      'ppt/slides/slide2.xml',
      `<?xml version="1.0" encoding="UTF-8"?>
<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <p:cSld>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr/>
      <p:graphicFrame>
        <p:nvGraphicFramePr><p:cNvPr id="5" name="Table"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>
        <p:xfrm><a:off x="609600" y="609600"/><a:ext cx="10972800" cy="2400000"/></p:xfrm>
        <a:graphic>
          <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table">
            <a:tbl>
              <a:tblPr firstRow="1" bandRow="1"/>
              <a:tblGrid>
                <a:gridCol w="5486400"/><a:gridCol w="5486400"/>
              </a:tblGrid>
              <a:tr h="600000">
                <a:tc><a:txBody><a:bodyPr/><a:p><a:r><a:t>Metric</a:t></a:r></a:p></a:txBody><a:tcPr/></a:tc>
                <a:tc><a:txBody><a:bodyPr/><a:p><a:r><a:t>Status</a:t></a:r></a:p></a:txBody><a:tcPr/></a:tc>
              </a:tr>
              <a:tr h="600000">
                <a:tc><a:txBody><a:bodyPr/><a:p><a:r><a:t>Speed</a:t></a:r></a:p></a:txBody><a:tcPr/></a:tc>
                <a:tc><a:txBody><a:bodyPr/><a:p><a:r><a:t>Fast</a:t></a:r></a:p></a:txBody><a:tcPr/></a:tc>
              </a:tr>
            </a:tbl>
          </a:graphicData>
        </a:graphic>
      </p:graphicFrame>
    </p:spTree>
  </p:cSld>
</p:sld>`,
    );

    zip.file(
      'ppt/slides/_rels/slide2.xml.rels',
      `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
</Relationships>`,
    );
  }

  const bytes = await zip.generateAsync({ type: 'uint8array' });
  return new File([bytes.slice()], name, {
    type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  });
}

describe('PPTX converters (PPTX to PDF, PPTX to JPG, PPTX to PNG)', () => {
  const originalGetContext = HTMLCanvasElement.prototype.getContext;
  const originalToBlob = HTMLCanvasElement.prototype.toBlob;
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  beforeEach(() => {
    HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue({
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      font: '',
      scale: vi.fn(),
      fillRect: vi.fn(),
      strokeRect: vi.fn(),
      fillText: vi.fn(),
    }) as unknown as typeof HTMLCanvasElement.prototype.getContext;

    HTMLCanvasElement.prototype.toBlob = vi.fn(function (
      this: HTMLCanvasElement,
      cb: BlobCallback,
      type?: string,
    ) {
      cb(new Blob(['encoded-slide-image'], { type: type ?? 'image/png' }));
    }) as unknown as typeof HTMLCanvasElement.prototype.toBlob;

    URL.createObjectURL = vi.fn(() => 'blob:mock-slide');
    URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    HTMLCanvasElement.prototype.getContext = originalGetContext;
    HTMLCanvasElement.prototype.toBlob = originalToBlob;
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    vi.restoreAllMocks();
  });

  it('exposes accurate module metadata for all 3 PPTX converters', () => {
    expect(pptxToPdfModule.id).toBe('pptx-to-pdf');
    expect(pptxToPdfModule.modulePath).toBe('module/pptx/to_pdf');
    expect(pptxToPdfModule.sourceFormat).toBe('pptx');
    expect(pptxToPdfModule.targetFormat).toBe('pdf');

    expect(pptxToJpgModule.id).toBe('pptx-to-jpg');
    expect(pptxToJpgModule.modulePath).toBe('module/pptx/to_jpg');
    expect(pptxToJpgModule.sourceFormat).toBe('pptx');
    expect(pptxToJpgModule.targetFormat).toBe('jpg');

    expect(pptxToPngModule.id).toBe('pptx-to-png');
    expect(pptxToPngModule.modulePath).toBe('module/pptx/to_png');
    expect(pptxToPngModule.sourceFormat).toBe('pptx');
    expect(pptxToPngModule.targetFormat).toBe('png');
  });

  it('parses slides, theme colors, shapes, images, and tables from a real PPTX archive', async () => {
    const file = await buildSamplePptxFile('quarterly.pptx', 2);
    const parsed = await parsePptxFile(file);

    expect(parsed.slideCount).toBe(2);
    expect(parsed.widthPx).toBe(1280);
    expect(parsed.heightPx).toBe(720);

    const slide1 = parsed.slides[0];
    expect(slide1.background?.type).toBe('solid');
    expect(slide1.elements.some((el) => el.kind === 'shape')).toBe(true);
    expect(slide1.elements.some((el) => el.kind === 'image')).toBe(true);

    const slide2 = parsed.slides[1];
    const tbl = slide2.elements.find((el) => el.kind === 'table');
    expect(tbl).toBeDefined();
    if (tbl?.kind === 'table') {
      expect(tbl.rows).toHaveLength(2);
      expect(tbl.rows[0].cells[0].textBody.paragraphs[0].runs[0].text).toBe('Metric');
    }
  });

  it('converts a real PPTX archive to a valid multi-page PDF matching slide dimensions or A4', async () => {
    const file = await buildSamplePptxFile('slides.pptx', 2);
    const autoRes = await convertPptxToPdf(file, { pageSize: 'auto', quality: 'high' });

    expect(autoRes.artifacts).toHaveLength(1);
    expect(autoRes.artifacts[0].fileName).toBe('slides.pdf');
    expect(autoRes.artifacts[0].mimeType).toBe('application/pdf');
    expect(autoRes.pageCount).toBe(2);

    const pdfBytes = new Uint8Array(
      await readBlobAsArrayBuffer(autoRes.artifacts[0].blob),
    );
    expect(new TextDecoder().decode(pdfBytes.subarray(0, 5))).toBe('%PDF-');
    const loadedAuto = await PDFDocument.load(pdfBytes);
    expect(loadedAuto.getPageCount()).toBe(2);
    const page0Size = loadedAuto.getPage(0).getSize();
    expect(Math.round(page0Size.width)).toBe(960);
    expect(Math.round(page0Size.height)).toBe(540);

    const a4Res = await convertPptxToPdf(file, { pageSize: 'a4', quality: 'standard' });
    const loadedA4 = await PDFDocument.load(
      new Uint8Array(await readBlobAsArrayBuffer(a4Res.artifacts[0].blob)),
    );
    const a4Size = loadedA4.getPage(0).getSize();
    expect(Math.round(a4Size.width)).toBe(842);
    expect(Math.round(a4Size.height)).toBe(595);
  });

  it('converts a multi-slide PPTX to JPG and PNG artifacts with expected page filenames and zip names', async () => {
    const file = await buildSamplePptxFile('pitch.pptx', 2);

    const jpgRes = await convertPptxToJpg(file, { scale: 2, quality: 0.9 });
    expect(jpgRes.pageCount).toBe(2);
    expect(jpgRes.zipFileName).toBe('pitch_jpg.zip');
    expect(jpgRes.artifacts.map((a) => a.fileName)).toEqual([
      'pitch_page-01.jpg',
      'pitch_page-02.jpg',
    ]);
    expect(jpgRes.artifacts[0].mimeType).toBe('image/jpeg');
    expect(jpgRes.artifacts[0].width).toBe(2560);
    expect(jpgRes.artifacts[0].height).toBe(1440);

    const singleSlide = await buildSamplePptxFile('cover.pptx', 1);
    const pngRes = await convertPptxToPng(singleSlide, {
      scale: 1.5,
      transparentBackground: true,
    });
    expect(pngRes.pageCount).toBe(1);
    expect(pngRes.zipFileName).toBe('cover_png.zip');
    expect(pngRes.artifacts[0].fileName).toBe('cover.png');
    expect(pngRes.artifacts[0].mimeType).toBe('image/png');
    expect(pngRes.artifacts[0].width).toBe(1920);
    expect(pngRes.artifacts[0].height).toBe(1080);
  });

  it('rejects invalid extensions, empty archives, and encrypted PPTX files', async () => {
    const badFile = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    await expect(convertPptxToPdf(badFile)).rejects.toMatchObject({
      code: 'INVALID_FILE_TYPE',
    });
    await expect(convertPptxToJpg(badFile)).rejects.toMatchObject({
      code: 'INVALID_FILE_TYPE',
    });
    await expect(convertPptxToPng(badFile)).rejects.toMatchObject({
      code: 'INVALID_FILE_TYPE',
    });

    const emptyFile = new File([], 'empty.pptx', {
      type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    });
    await expect(convertPptxToPdf(emptyFile)).rejects.toMatchObject({
      code: 'EMPTY_FILE',
    });

    const encryptedZip = new JSZip();
    encryptedZip.file('EncryptedPackage', new Uint8Array([1, 2, 3]));
    const encBytes = await encryptedZip.generateAsync({ type: 'uint8array' });
    const encFile = new File([encBytes.slice()], 'locked.pptx', {
      type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    });
    await expect(convertPptxToPdf(encFile)).rejects.toMatchObject({
      code: 'PASSWORD_PROTECTED',
    });
  });

  it('renders PptxToPdfView, PptxToJpgView, and PptxToPngView and completes conversion in UI', async () => {
    const file = await buildSamplePptxFile('ui-deck.pptx', 2);

    const { unmount: unmountPdf } = render(
      <I18nProvider initialLocale="en">
        <PptxToPdfView />
      </I18nProvider>,
    );
    fireEvent.change(screen.getByTestId('converter-file-input'), {
      target: { files: [file] },
    });
    expect(screen.getByRole('button', { name: 'Match Slide' })).toBeTruthy();
    fireEvent.click(screen.getByTestId('convert-action-button'));
    await waitFor(() => {
      expect(screen.getByTestId('converter-result')).toBeTruthy();
    });
    expect(screen.getByText('ui-deck.pdf')).toBeTruthy();
    unmountPdf();

    const { unmount: unmountJpg } = render(
      <I18nProvider initialLocale="id">
        <PptxToJpgView />
      </I18nProvider>,
    );
    fireEvent.change(screen.getByTestId('converter-file-input'), {
      target: { files: [file] },
    });
    fireEvent.click(screen.getByTestId('convert-action-button'));
    await waitFor(() => {
      expect(screen.getByTestId('converter-result')).toBeTruthy();
    });
    expect(screen.getByText('Konversi selesai')).toBeTruthy();
    expect(screen.getByTestId('download-all-zip-button')).toBeTruthy();
    unmountJpg();

    render(
      <I18nProvider initialLocale="en">
        <PptxToPngView />
      </I18nProvider>,
    );
    fireEvent.change(screen.getByTestId('converter-file-input'), {
      target: { files: [file] },
    });
    fireEvent.click(screen.getByTestId('convert-action-button'));
    await waitFor(() => {
      expect(screen.getByTestId('converter-result')).toBeTruthy();
    });
    expect(screen.getByText('ui-deck_page-01.png')).toBeTruthy();
  });
});
