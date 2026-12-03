import { describe, expect, it } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/preact';
import sharp from 'sharp';
import { I18nProvider } from '../../../i18n/useI18n';
import { muxWebpFramesToAnimatedWebp } from '../shared/webpAnimMuxer';
import { convertMp4ToWebp, mp4ToWebpModule, Mp4ToWebpView } from './index';

describe('module/mp4/to_webp', () => {
  it('exposes accurate module metadata', () => {
    expect(mp4ToWebpModule.id).toBe('mp4-to-webp');
    expect(mp4ToWebpModule.sourceFormat).toBe('mp4');
    expect(mp4ToWebpModule.targetFormat).toBe('webp');
  });

  it('muxes multiple static WebP frames into a valid RFC-9649 animated WebP container', async () => {
    const frame1 = await sharp({
      create: {
        width: 32,
        height: 24,
        channels: 4,
        background: { r: 255, g: 0, b: 0, alpha: 1 },
      },
    })
      .webp()
      .toBuffer();

    const frame2 = await sharp({
      create: {
        width: 32,
        height: 24,
        channels: 4,
        background: { r: 0, g: 0, b: 255, alpha: 1 },
      },
    })
      .webp()
      .toBuffer();

    const animated = muxWebpFramesToAnimatedWebp(
      [
        { webpBytes: new Uint8Array(frame1), durationMs: 100 },
        { webpBytes: new Uint8Array(frame2), durationMs: 100 },
      ],
      32,
      24,
      0,
    );

    const header = String.fromCharCode(...animated.subarray(0, 4));
    const webpTag = String.fromCharCode(...animated.subarray(8, 12));
    const vp8xTag = String.fromCharCode(...animated.subarray(12, 16));
    expect(header).toBe('RIFF');
    expect(webpTag).toBe('WEBP');
    expect(vp8xTag).toBe('VP8X');
    expect(animated[20] & 0x02).toBe(0x02); // Animation flag set

    const metadata = await sharp(Buffer.from(animated), { animated: true }).metadata();
    expect(metadata.format).toBe('webp');
    expect(metadata.width).toBe(32);
    expect(metadata.pageHeight).toBe(24);
    expect(metadata.pages).toBe(2);
  });

  it('rejects invalid non-MP4 files and renders options in Mp4ToWebpView', async () => {
    const badFile = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    await expect(convertMp4ToWebp(badFile)).rejects.toThrow();

    render(
      <I18nProvider initialLocale="en">
        <Mp4ToWebpView />
      </I18nProvider>,
    );

    const mp4File = new File([new Uint8Array(16)], 'clip.mp4', {
      type: 'video/mp4',
    });
    fireEvent.change(screen.getByTestId('converter-file-input'), {
      target: { files: [mp4File] },
    });

    expect(screen.getByText('Animated WebP')).toBeTruthy();
    expect(screen.getByText('First Frame')).toBeTruthy();
    expect(screen.getByText('10 FPS')).toBeTruthy();
  });
});
