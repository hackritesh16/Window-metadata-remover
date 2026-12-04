import { ID3Writer } from 'browser-id3-writer';
import type { MetadataEditPatch, MetadataField } from '../types/metavault';

const ID3_TEXT_FRAMES: Array<{ key: string; frame: string; label: string; writerFrame: string }> = [
  { key: 'audio.title', frame: 'TIT2', label: 'Title', writerFrame: 'TIT2' },
  { key: 'audio.artist', frame: 'TPE1', label: 'Artist', writerFrame: 'TPE1' },
  { key: 'audio.album', frame: 'TALB', label: 'Album', writerFrame: 'TALB' },
  { key: 'audio.albumArtist', frame: 'TPE2', label: 'Album Artist', writerFrame: 'TPE2' },
  { key: 'audio.year', frame: 'TYER', label: 'Year', writerFrame: 'TYER' },
  { key: 'audio.genre', frame: 'TCON', label: 'Genre', writerFrame: 'TCON' },
  { key: 'audio.track', frame: 'TRCK', label: 'Track', writerFrame: 'TRCK' },
];

const WAV_INFO_TAGS: Array<{ fourcc: string; key: string; label: string }> = [
  { fourcc: 'INAM', key: 'audio.title', label: 'Title' },
  { fourcc: 'IART', key: 'audio.artist', label: 'Artist' },
  { fourcc: 'IPRD', key: 'audio.album', label: 'Album' },
  { fourcc: 'ICRD', key: 'audio.year', label: 'Year' },
  { fourcc: 'IGNR', key: 'audio.genre', label: 'Genre' },
  { fourcc: 'ICMT', key: 'audio.comment', label: 'Comment' },
  { fourcc: 'ISFT', key: 'audio.software', label: 'Software' },
];

function readSyncsafeInt(b: Uint8Array, off: number): number {
  return ((b[off] & 0x7f) << 21) | ((b[off + 1] & 0x7f) << 14) | ((b[off + 2] & 0x7f) << 7) | (b[off + 3] & 0x7f);
}

function readUint32BE(b: Uint8Array, off: number): number {
  return ((b[off] << 24) | (b[off + 1] << 16) | (b[off + 2] << 8) | b[off + 3]) >>> 0;
}

function readUint32LE(b: Uint8Array, off: number): number {
  return (b[off] | (b[off + 1] << 8) | (b[off + 2] << 16) | (b[off + 3] << 24)) >>> 0;
}

function decodeId3Text(payload: Uint8Array): string {
  if (payload.length === 0) return '';
  const encByte = payload[0];
  const body = payload.subarray(1);
  if (encByte === 1 || encByte === 2) {
    const decoder = new TextDecoder(encByte === 1 ? 'utf-16le' : 'utf-16be', { fatal: false });
    return decoder.decode(body.subarray(encByte === 1 && body[0] === 0xff && body[1] === 0xfe ? 2 : 0)).replace(/\0+/g, '').trim();
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(body).replace(/\0+/g, '').trim();
}

function parseId3v2Frames(bytes: Uint8Array): { tagEnd: number; frames: Record<string, string>; version: string } {
  const frames: Record<string, string> = {};
  if (bytes.length < 10 || bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) {
    return { tagEnd: 0, frames, version: 'None' };
  }
  const major = bytes[3];
  const tagSize = readSyncsafeInt(bytes, 6);
  const tagEnd = Math.min(bytes.length, 10 + tagSize);
  let pos = 10;

  // Skip extended header if flag bit 6 set
  if ((bytes[5] & 0x40) !== 0 && pos + 4 <= tagEnd) {
    const extSize = major >= 4 ? readSyncsafeInt(bytes, pos) : readUint32BE(bytes, pos);
    pos += extSize + (major >= 4 ? 0 : 4);
  }

  while (pos + 10 <= tagEnd) {
    const id = String.fromCharCode(bytes[pos], bytes[pos + 1], bytes[pos + 2], bytes[pos + 3]);
    if (bytes[pos] === 0 || !/^[A-Z0-9]{4}$/.test(id)) break;
    const size = major >= 4 ? readSyncsafeInt(bytes, pos + 4) : readUint32BE(bytes, pos + 4);
    if (size <= 0 || pos + 10 + size > tagEnd) break;
    const payload = bytes.subarray(pos + 10, pos + 10 + size);
    if (id.startsWith('T') && id !== 'TXXX') {
      frames[id] = decodeId3Text(payload);
    } else if (id === 'COMM' && payload.length > 4) {
      // Skip 1 byte encoding + 3 byte language + short desc null-terminated
      const afterLang = payload.subarray(4);
      const zeroIdx = afterLang.indexOf(0);
      const commentBody = zeroIdx >= 0 ? afterLang.subarray(zeroIdx + 1) : afterLang;
      frames['COMM'] = new TextDecoder('utf-8', { fatal: false }).decode(commentBody).replace(/\0+/g, '').trim();
    }
    pos += 10 + size;
  }

  return { tagEnd, frames, version: `ID3v2.${major}` };
}

function parseWavChunks(bytes: Uint8Array): {
  sampleRate?: number;
  channels?: number;
  bitsPerSample?: number;
  durationSec?: number;
  tags: Record<string, string>;
} {
  const tags: Record<string, string> = {};
  if (bytes.length < 12) return { tags };
  const riff = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  const wave = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
  if (riff !== 'RIFF' || wave !== 'WAVE') return { tags };

  let pos = 12;
  let sampleRate: number | undefined;
  let channels: number | undefined;
  let bitsPerSample: number | undefined;
  let byteRate = 0;
  let dataSize = 0;

  while (pos + 8 <= bytes.length) {
    const fourcc = String.fromCharCode(bytes[pos], bytes[pos + 1], bytes[pos + 2], bytes[pos + 3]);
    const size = readUint32LE(bytes, pos + 4);
    const padded = size + (size % 2);
    const chunkEnd = Math.min(bytes.length, pos + 8 + size);

    if (fourcc === 'fmt ' && size >= 16) {
      channels = bytes[pos + 10] | (bytes[pos + 11] << 8);
      sampleRate = readUint32LE(bytes, pos + 12);
      byteRate = readUint32LE(bytes, pos + 16);
      bitsPerSample = bytes[pos + 22] | (bytes[pos + 23] << 8);
    } else if (fourcc === 'data') {
      dataSize = size;
    } else if (fourcc === 'LIST' && size >= 4) {
      const listType = String.fromCharCode(bytes[pos + 8], bytes[pos + 9], bytes[pos + 10], bytes[pos + 11]);
      if (listType === 'INFO') {
        let sub = pos + 12;
        while (sub + 8 <= chunkEnd) {
          const tagId = String.fromCharCode(bytes[sub], bytes[sub + 1], bytes[sub + 2], bytes[sub + 3]);
          const tagLen = readUint32LE(bytes, sub + 4);
          const tagPad = tagLen + (tagLen % 2);
          const valBytes = bytes.subarray(sub + 8, Math.min(chunkEnd, sub + 8 + tagLen));
          const val = new TextDecoder('utf-8', { fatal: false }).decode(valBytes).replace(/\0+$/, '').trim();
          const mapping = WAV_INFO_TAGS.find((t) => t.fourcc === tagId);
          tags[mapping ? mapping.key : `wav.${tagId}`] = val;
          sub += 8 + tagPad;
        }
      }
    }
    pos += 8 + padded;
  }

  const durationSec = byteRate > 0 && dataSize > 0 ? dataSize / byteRate : undefined;
  return { sampleRate, channels, bitsPerSample, durationSec, tags };
}

function parseFlacMetadata(bytes: Uint8Array): {
  sampleRate?: number;
  channels?: number;
  tags: Array<{ key: string; value: string }>;
} {
  const tags: Array<{ key: string; value: string }> = [];
  if (bytes.length < 8 || String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) !== 'fLaC') {
    return { tags };
  }
  let pos = 4;
  let sampleRate: number | undefined;
  let channels: number | undefined;

  while (pos + 4 <= bytes.length) {
    const header = bytes[pos];
    const isLast = (header & 0x80) !== 0;
    const type = header & 0x7f;
    const len = (bytes[pos + 1] << 16) | (bytes[pos + 2] << 8) | bytes[pos + 3];
    const blockStart = pos + 4;
    const blockEnd = Math.min(bytes.length, blockStart + len);

    if (type === 0 && len >= 18) {
      const b10 = bytes[blockStart + 10];
      const b11 = bytes[blockStart + 11];
      const b12 = bytes[blockStart + 12];
      sampleRate = (b10 << 12) | (b11 << 4) | (b12 >> 4);
      channels = ((b12 >> 1) & 0x07) + 1;
    } else if (type === 4 && len >= 8) {
      // VORBIS_COMMENT (little-endian lengths)
      let p = blockStart;
      const vendorLen = readUint32LE(bytes, p);
      p += 4 + vendorLen;
      if (p + 4 <= blockEnd) {
        const count = readUint32LE(bytes, p);
        p += 4;
        for (let i = 0; i < count && p + 4 <= blockEnd; i++) {
          const itemLen = readUint32LE(bytes, p);
          p += 4;
          if (p + itemLen > blockEnd) break;
          const str = new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(p, p + itemLen));
          const eq = str.indexOf('=');
          if (eq > 0) {
            tags.push({ key: str.slice(0, eq), value: str.slice(eq + 1) });
          }
          p += itemLen;
        }
      }
    }

    pos = blockEnd;
    if (isLast) break;
  }
  return { sampleRate, channels, tags };
}

export async function readAudioMetadata(
  bytes: Uint8Array,
  ext: string
): Promise<{ fields: MetadataField[]; notes: string[]; warnings: string[] }> {
  const fields: MetadataField[] = [];
  const notes: string[] = [];
  const warnings: string[] = [];
  const lower = ext.toLowerCase();

  fields.push({
    key: 'audio.container',
    label: 'Audio Container',
    value: lower.toUpperCase(),
    category: 'MEDIA_STREAMS',
    editable: false,
    removable: false,
  });

  if (lower === 'mp3') {
    const id3 = parseId3v2Frames(bytes);
    fields.push({
      key: 'audio.id3Version',
      label: 'Tag Container',
      value: id3.version,
      category: 'MEDIA_STREAMS',
      editable: false,
      removable: false,
    });
    for (const def of ID3_TEXT_FRAMES) {
      const val = def.frame === 'TYER' ? (id3.frames['TYER'] ?? id3.frames['TDRC'] ?? '') : (id3.frames[def.frame] ?? '');
      fields.push({
        key: def.key,
        label: def.label,
        value: val,
        category: 'AUDIO_TAGS',
        editable: true,
        removable: true,
      });
    }
    fields.push({
      key: 'audio.comment',
      label: 'Comment',
      value: id3.frames['COMM'] ?? '',
      category: 'AUDIO_TAGS',
      editable: true,
      removable: true,
    });
    notes.push('MP3 MPEG audio frames remain untouched during lossless ID3 tag editing and stripping.');
  } else if (lower === 'wav') {
    const wav = parseWavChunks(bytes);
    if (wav.sampleRate) {
      fields.push({ key: 'audio.sampleRate', label: 'Sample Rate', value: `${wav.sampleRate} Hz`, category: 'MEDIA_STREAMS', editable: false, removable: false });
    }
    if (wav.channels) {
      fields.push({ key: 'audio.channels', label: 'Channels', value: String(wav.channels), category: 'MEDIA_STREAMS', editable: false, removable: false });
    }
    if (wav.bitsPerSample) {
      fields.push({ key: 'audio.bitDepth', label: 'Bit Depth', value: `${wav.bitsPerSample}-bit PCM`, category: 'MEDIA_STREAMS', editable: false, removable: false });
    }
    if (wav.durationSec != null) {
      fields.push({ key: 'audio.duration', label: 'Duration', value: `${wav.durationSec.toFixed(2)} sec`, category: 'MEDIA_STREAMS', editable: false, removable: false });
    }
    for (const def of WAV_INFO_TAGS) {
      fields.push({
        key: def.key,
        label: def.label,
        value: wav.tags[def.key] ?? '',
        category: 'AUDIO_TAGS',
        editable: true,
        removable: true,
      });
    }
    notes.push('WAV PCM audio sample data (`data` chunk) and `fmt ` header remain preserved.');
  } else if (lower === 'flac') {
    const flac = parseFlacMetadata(bytes);
    if (flac.sampleRate) {
      fields.push({ key: 'audio.sampleRate', label: 'Sample Rate', value: `${flac.sampleRate} Hz`, category: 'MEDIA_STREAMS', editable: false, removable: false });
    }
    if (flac.channels) {
      fields.push({ key: 'audio.channels', label: 'Channels', value: String(flac.channels), category: 'MEDIA_STREAMS', editable: false, removable: false });
    }
    flac.tags.forEach((t) => {
      fields.push({
        key: `flac.${t.key}`,
        label: t.key,
        value: t.value,
        category: 'AUDIO_TAGS',
        editable: false,
        removable: true,
      });
    });
    notes.push('FLAC STREAMINFO and lossless audio frames remain intact; Vorbis comment blocks can be stripped.');
  } else {
    notes.push('Audio codec structural headers remain preserved.');
  }

  return { fields, notes, warnings };
}

export function applyAudioEdits(bytes: Uint8Array, ext: string, patch: MetadataEditPatch): Uint8Array {
  const lower = ext.toLowerCase();
  const removals = new Set(patch.removals);

  if (lower === 'mp3') {
    const current = parseId3v2Frames(bytes);
    const audioOnly = stripMp3Tags(bytes);
    const writer = new ID3Writer(audioOnly.buffer.slice(audioOnly.byteOffset, audioOnly.byteOffset + audioOnly.byteLength));

    const getVal = (key: string, fallback: string) => {
      if (removals.has(key)) return '';
      if (key in patch.updates) return patch.updates[key]?.trim() ?? '';
      return fallback;
    };

    const title = getVal('audio.title', current.frames['TIT2'] ?? '');
    const artist = getVal('audio.artist', current.frames['TPE1'] ?? '');
    const album = getVal('audio.album', current.frames['TALB'] ?? '');
    const albumArtist = getVal('audio.albumArtist', current.frames['TPE2'] ?? '');
    const year = getVal('audio.year', current.frames['TYER'] ?? current.frames['TDRC'] ?? '');
    const genre = getVal('audio.genre', current.frames['TCON'] ?? '');
    const track = getVal('audio.track', current.frames['TRCK'] ?? '');
    const comment = getVal('audio.comment', current.frames['COMM'] ?? '');

    if (title) writer.setFrame('TIT2', title);
    if (artist) writer.setFrame('TPE1', [artist]);
    if (album) writer.setFrame('TALB', album);
    if (albumArtist) writer.setFrame('TPE2', albumArtist);
    if (year) {
      const yrNum = parseInt(year, 10);
      if (!Number.isNaN(yrNum)) writer.setFrame('TYER', yrNum);
    }
    if (genre) writer.setFrame('TCON', [genre]);
    if (track) writer.setFrame('TRCK', track);
    if (comment) writer.setFrame('COMM', { description: '', text: comment, language: 'eng' });

    const taggedBuffer = writer.addTag();
    return new Uint8Array(taggedBuffer);
  }

  if (lower === 'wav') {
    const existing = parseWavChunks(bytes).tags;
    const stripped = stripWavMetadataChunks(bytes);
    const entries: Array<{ fourcc: string; value: string }> = [];
    for (const def of WAV_INFO_TAGS) {
      if (removals.has(def.key)) continue;
      const val = def.key in patch.updates ? (patch.updates[def.key]?.trim() ?? '') : (existing[def.key] ?? '');
      if (val) entries.push({ fourcc: def.fourcc, value: val });
    }
    if (entries.length === 0) return stripped;
    return appendWavInfoList(stripped, entries);
  }

  throw new Error(`Direct tag editing is not supported for .${ext}; use Remove Metadata or Convert to WAV.`);
}

export function removeAudioMetadata(bytes: Uint8Array, ext: string): { bytes: Uint8Array; notes: string[] } {
  const lower = ext.toLowerCase();
  if (lower === 'mp3') {
    return {
      bytes: stripMp3Tags(bytes),
      notes: ['ID3v2 and ID3v1 tag blocks stripped cleanly; MPEG audio frames preserved losslessly.'],
    };
  }
  if (lower === 'wav') {
    return {
      bytes: stripWavMetadataChunks(bytes),
      notes: ['RIFF LIST/INFO and embedded ID3 chunks removed; PCM audio data preserved losslessly.'],
    };
  }
  if (lower === 'flac') {
    return {
      bytes: stripFlacVorbisBlocks(bytes),
      notes: ['FLAC VORBIS_COMMENT & PICTURE blocks removed; STREAMINFO and audio frames preserved.'],
    };
  }
  throw new Error(`Metadata stripping is not supported for .${ext} in-browser.`);
}

function stripMp3Tags(bytes: Uint8Array): Uint8Array {
  let start = 0;
  if (bytes.length >= 10 && bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
    start = Math.min(bytes.length, 10 + readSyncsafeInt(bytes, 6));
  }
  let end = bytes.length;
  if (end - start >= 128) {
    const tail = bytes.subarray(end - 128, end - 125);
    if (tail[0] === 0x54 && tail[1] === 0x41 && tail[2] === 0x47) {
      end -= 128; // ID3v1
    }
  }
  return bytes.subarray(start, end);
}

function stripWavMetadataChunks(bytes: Uint8Array): Uint8Array {
  if (bytes.length < 12) throw new Error('Invalid WAV header.');
  const kept: Uint8Array[] = [];
  let pos = 12;
  while (pos + 8 <= bytes.length) {
    const fourcc = String.fromCharCode(bytes[pos], bytes[pos + 1], bytes[pos + 2], bytes[pos + 3]);
    const size = readUint32LE(bytes, pos + 4);
    const padded = size + (size % 2);
    const total = Math.min(8 + padded, bytes.length - pos);
    const isId3 = fourcc.toLowerCase() === 'id3 ';
    const isListInfo =
      fourcc === 'LIST' &&
      size >= 4 &&
      String.fromCharCode(bytes[pos + 8], bytes[pos + 9], bytes[pos + 10], bytes[pos + 11]) === 'INFO';
    if (!isId3 && !isListInfo) {
      kept.push(bytes.subarray(pos, pos + total));
    }
    pos += total;
  }
  const bodyLen = kept.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(12 + bodyLen);
  out.set(bytes.subarray(0, 12), 0);
  const riffSize = 4 + bodyLen;
  out[4] = riffSize & 0xff;
  out[5] = (riffSize >> 8) & 0xff;
  out[6] = (riffSize >> 16) & 0xff;
  out[7] = (riffSize >> 24) & 0xff;
  let off = 12;
  for (const k of kept) {
    out.set(k, off);
    off += k.length;
  }
  return out;
}

function appendWavInfoList(wavBytes: Uint8Array, entries: Array<{ fourcc: string; value: string }>): Uint8Array {
  const enc = new TextEncoder();
  const subChunks: Uint8Array[] = [];
  for (const e of entries) {
    const text = enc.encode(`${e.value}\0`);
    const paddedLen = text.length + (text.length % 2);
    const chunk = new Uint8Array(8 + paddedLen);
    for (let i = 0; i < 4; i++) chunk[i] = e.fourcc.charCodeAt(i);
    chunk[4] = text.length & 0xff;
    chunk[5] = (text.length >> 8) & 0xff;
    chunk[6] = (text.length >> 16) & 0xff;
    chunk[7] = (text.length >> 24) & 0xff;
    chunk.set(text, 8);
    subChunks.push(chunk);
  }
  const subTotal = subChunks.reduce((s, c) => s + c.length, 0);
  const listSize = 4 + subTotal;
  const listChunk = new Uint8Array(8 + listSize);
  listChunk.set([0x4c, 0x49, 0x53, 0x54], 0); // LIST
  listChunk[4] = listSize & 0xff;
  listChunk[5] = (listSize >> 8) & 0xff;
  listChunk[6] = (listSize >> 16) & 0xff;
  listChunk[7] = (listSize >> 24) & 0xff;
  listChunk.set([0x49, 0x4e, 0x46, 0x4f], 8); // INFO
  let p = 12;
  for (const sc of subChunks) {
    listChunk.set(sc, p);
    p += sc.length;
  }

  const out = new Uint8Array(wavBytes.length + listChunk.length);
  out.set(wavBytes, 0);
  out.set(listChunk, wavBytes.length);
  const riffSize = out.length - 8;
  out[4] = riffSize & 0xff;
  out[5] = (riffSize >> 8) & 0xff;
  out[6] = (riffSize >> 16) & 0xff;
  out[7] = (riffSize >> 24) & 0xff;
  return out;
}

function stripFlacVorbisBlocks(bytes: Uint8Array): Uint8Array {
  if (bytes.length < 8 || String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) !== 'fLaC') {
    throw new Error('Invalid FLAC file.');
  }
  const keptBlocks: Array<{ type: number; payload: Uint8Array }> = [];
  let pos = 4;
  while (pos + 4 <= bytes.length) {
    const header = bytes[pos];
    const isLast = (header & 0x80) !== 0;
    const type = header & 0x7f;
    const len = (bytes[pos + 1] << 16) | (bytes[pos + 2] << 8) | bytes[pos + 3];
    const blockStart = pos + 4;
    const blockEnd = Math.min(bytes.length, blockStart + len);
    // Keep STREAMINFO (0), SEEKTABLE (3), CUESHEET (5); drop VORBIS_COMMENT (4) & PICTURE (6)
    if (type !== 4 && type !== 6) {
      keptBlocks.push({ type, payload: bytes.subarray(blockStart, blockEnd) });
    }
    pos = blockEnd;
    if (isLast) break;
  }
  const audioFrames = bytes.subarray(pos);
  const blockTotal = keptBlocks.reduce((s, b) => s + 4 + b.payload.length, 0);
  const out = new Uint8Array(4 + blockTotal + audioFrames.length);
  out.set(bytes.subarray(0, 4), 0);
  let wp = 4;
  keptBlocks.forEach((b, idx) => {
    const isLast = idx === keptBlocks.length - 1;
    out[wp] = (isLast ? 0x80 : 0) | (b.type & 0x7f);
    const l = b.payload.length;
    out[wp + 1] = (l >> 16) & 0xff;
    out[wp + 2] = (l >> 8) & 0xff;
    out[wp + 3] = l & 0xff;
    out.set(b.payload, wp + 4);
    wp += 4 + l;
  });
  out.set(audioFrames, wp);
  return out;
}
