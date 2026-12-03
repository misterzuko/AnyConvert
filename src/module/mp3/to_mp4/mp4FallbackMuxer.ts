import { ConverterError } from '../../types';

export interface ParsedMp3Frame {
  offset: number;
  size: number;
  sampleRate: number;
  samplesPerFrame: number;
  channels: number;
}

const BITRATES_V1_L3 = [
  0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0,
];
const BITRATES_V2_L3 = [
  0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0,
];
const SAMPLE_RATES_V1 = [44100, 48000, 32000, 0];
const SAMPLE_RATES_V2 = [22050, 24000, 16000, 0];
const SAMPLE_RATES_V25 = [11025, 12000, 8000, 0];

/**
 * Parse raw MP3 bytes into individual MPEG audio frames (skipping ID3v2 tags).
 */
export function parseMp3Frames(bytes: Uint8Array): ParsedMp3Frame[] {
  const frames: ParsedMp3Frame[] = [];
  let offset = 0;

  // Skip ID3v2 tag if present at start
  if (
    bytes.length >= 10 &&
    bytes[0] === 0x49 && // 'I'
    bytes[1] === 0x44 && // 'D'
    bytes[2] === 0x33 // '3'
  ) {
    const tagSize =
      ((bytes[6] & 0x7f) << 21) |
      ((bytes[7] & 0x7f) << 14) |
      ((bytes[8] & 0x7f) << 7) |
      (bytes[9] & 0x7f);
    offset = 10 + tagSize;
  }

  while (offset + 4 <= bytes.length) {
    // Check 11-bit frame sync
    if (bytes[offset] !== 0xff || (bytes[offset + 1] & 0xe0) !== 0xe0) {
      offset++;
      continue;
    }

    const versionBits = (bytes[offset + 1] >> 3) & 0x03;
    const layerBits = (bytes[offset + 1] >> 1) & 0x03;
    const bitrateIdx = (bytes[offset + 2] >> 4) & 0x0f;
    const sampleRateIdx = (bytes[offset + 2] >> 2) & 0x03;
    const padding = (bytes[offset + 2] >> 1) & 0x01;
    const channelMode = (bytes[offset + 3] >> 6) & 0x03;

    if (
      versionBits === 1 ||
      layerBits !== 1 || // Layer III only
      bitrateIdx === 0 ||
      bitrateIdx === 15 ||
      sampleRateIdx === 3
    ) {
      offset++;
      continue;
    }

    const isV1 = versionBits === 3;
    const bitrateKbps = isV1
      ? BITRATES_V1_L3[bitrateIdx]
      : BITRATES_V2_L3[bitrateIdx];
    const sampleRate = isV1
      ? SAMPLE_RATES_V1[sampleRateIdx]
      : versionBits === 2
        ? SAMPLE_RATES_V2[sampleRateIdx]
        : SAMPLE_RATES_V25[sampleRateIdx];
    const samplesPerFrame = isV1 ? 1152 : 576;

    if (!bitrateKbps || !sampleRate) {
      offset++;
      continue;
    }

    const frameSize = Math.floor(
      ((samplesPerFrame / 8) * (bitrateKbps * 1000)) / sampleRate + padding,
    );

    if (frameSize < 4 || offset + frameSize > bytes.length) {
      break;
    }

    frames.push({
      offset,
      size: frameSize,
      sampleRate,
      samplesPerFrame,
      channels: channelMode === 3 ? 1 : 2,
    });
    offset += frameSize;
  }

  return frames;
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function u32(val: number): Uint8Array {
  const buf = new Uint8Array(4);
  new DataView(buf.buffer).setUint32(0, val >>> 0, false);
  return buf;
}

function u16(val: number): Uint8Array {
  const buf = new Uint8Array(2);
  new DataView(buf.buffer).setUint16(0, val & 0xffff, false);
  return buf;
}

function ascii(str: string): Uint8Array {
  const buf = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) {
    buf[i] = str.charCodeAt(i);
  }
  return buf;
}

function box(type: string, ...payloads: Uint8Array[]): Uint8Array {
  const body = concatBytes(payloads);
  return concatBytes([u32(8 + body.length), ascii(type), body]);
}

function fullBox(
  type: string,
  version: number,
  flags: number,
  ...payloads: Uint8Array[]
): Uint8Array {
  const header = new Uint8Array([
    version & 0xff,
    (flags >> 16) & 0xff,
    (flags >> 8) & 0xff,
    flags & 0xff,
  ]);
  return box(type, header, ...payloads);
}

/**
 * Package raw MP3 frames into a standards-compliant ISO-BMFF (.mp4) container
 * with an MPEG-1 Layer 3 audio track (`mp4a` + `esds` objectTypeIndication 0x6B).
 */
export function muxMp3IntoIsoBmff(mp3Bytes: Uint8Array): {
  mp4Bytes: Uint8Array;
  durationSeconds: number;
} {
  const frames = parseMp3Frames(mp3Bytes);
  if (frames.length === 0) {
    throw new ConverterError(
      'CONVERSION_FAILED',
      'No valid MP3 frames found in input file',
    );
  }

  const sampleRate = frames[0].sampleRate;
  const channels = frames[0].channels;
  const samplesPerFrame = frames[0].samplesPerFrame;
  const totalSamples = frames.length * samplesPerFrame;
  const durationSeconds = totalSamples / sampleRate;

  const framePayloads = frames.map((f) =>
    mp3Bytes.subarray(f.offset, f.offset + f.size),
  );
  const mdatPayload = concatBytes(framePayloads);

  // ftyp box
  const ftyp = box(
    'ftyp',
    ascii('isom'),
    u32(0x00000200),
    ascii('isom'),
    ascii('iso2'),
    ascii('mp41'),
  );

  // esds box for MPEG-1 Audio (objectTypeIndication = 0x6B)
  const esdsPayload = new Uint8Array([
    0x03, 0x19, // ES_Descriptor tag & size
    0x00, 0x01, // ES_ID
    0x00, // flags
    0x04, 0x11, // DecoderConfigDescriptor tag & size
    0x6b, // objectTypeIndication: MPEG-1 Audio (MP3)
    0x15, // streamType: AudioStream (5 << 2 | 1)
    0x00, 0x00, 0x00, // bufferSizeDB
    0x00, 0x02, 0xee, 0x00, // maxBitrate (192000)
    0x00, 0x02, 0xee, 0x00, // avgBitrate (192000)
    0x06, 0x01, 0x02, // SLConfigDescriptor
  ]);
  const esds = fullBox('esds', 0, 0, esdsPayload);

  // mp4a sample entry
  const mp4a = box(
    'mp4a',
    new Uint8Array(6), // reserved
    u16(1), // data_reference_index
    new Uint8Array(8), // reserved
    u16(channels),
    u16(16), // sample size
    u16(0),
    u16(0),
    u32((sampleRate << 16) >>> 0), // sample rate 16.16 fixed
    esds,
  );

  const stsd = fullBox('stsd', 0, 0, u32(1), mp4a);
  const stts = fullBox(
    'stts',
    0,
    0,
    u32(1),
    u32(frames.length),
    u32(samplesPerFrame),
  );
  const stsc = fullBox('stsc', 0, 0, u32(1), u32(1), u32(frames.length), u32(1));

  const sampleSizes = new Uint8Array(frames.length * 4);
  const sizeView = new DataView(sampleSizes.buffer);
  frames.forEach((f, idx) => sizeView.setUint32(idx * 4, f.size, false));
  const stsz = fullBox('stsz', 0, 0, u32(0), u32(frames.length), sampleSizes);

  // Build moov twice so stco chunk offset points accurately to mdat payload
  const buildMoov = (chunkOffset: number) => {
    const stco = fullBox('stco', 0, 0, u32(1), u32(chunkOffset));
    const stbl = box('stbl', stsd, stts, stsc, stsz, stco);
    const smhd = fullBox('smhd', 0, 0, u16(0), u16(0));
    const urlBox = fullBox('url ', 0, 1);
    const dref = fullBox('dref', 0, 0, u32(1), urlBox);
    const dinf = box('dinf', dref);
    const minf = box('minf', smhd, dinf, stbl);

    const mdhd = fullBox(
      'mdhd',
      0,
      0,
      u32(0),
      u32(0),
      u32(sampleRate),
      u32(totalSamples),
      u16(0x55c4), // 'und'
      u16(0),
    );
    const hdlr = fullBox(
      'hdlr',
      0,
      0,
      u32(0),
      ascii('soun'),
      new Uint8Array(12),
      ascii('SoundHandler\0'),
    );
    const mdia = box('mdia', mdhd, hdlr, minf);

    const matrix = new Uint8Array([
      0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
      0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0,
      0, 0, 0, 0, 0, 0, 0, 0, 64, 0, 0, 0,
    ]);
    const tkhd = fullBox(
      'tkhd',
      0,
      3,
      u32(0),
      u32(0),
      u32(1), // track ID
      u32(0),
      u32(totalSamples),
      new Uint8Array(8),
      u16(0),
      u16(0),
      u16(0x0100), // volume 1.0
      u16(0),
      matrix,
      u32(0),
      u32(0),
    );
    const trak = box('trak', tkhd, mdia);

    const mvhd = fullBox(
      'mvhd',
      0,
      0,
      u32(0),
      u32(0),
      u32(sampleRate),
      u32(totalSamples),
      u32(0x00010000), // rate 1.0
      u16(0x0100), // volume 1.0
      new Uint8Array(10),
      matrix,
      new Uint8Array(24),
      u32(2), // next track ID
    );
    return box('moov', mvhd, trak);
  };

  const draftMoov = buildMoov(0);
  const mdatPayloadOffset = ftyp.length + draftMoov.length + 8;
  const finalMoov = buildMoov(mdatPayloadOffset);
  const mdat = box('mdat', mdatPayload);

  return {
    mp4Bytes: concatBytes([ftyp, finalMoov, mdat]),
    durationSeconds,
  };
}
