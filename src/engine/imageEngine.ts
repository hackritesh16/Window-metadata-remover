import exifr from 'exifr';
import type { MetadataEditPatch, MetadataField } from '../types/metavault';

const JPEG_EDITABLE_KEYS = [
  { key: 'exif.artist', label: 'Artist / Creator', exifrKeys: ['Artist'] },
  { key: 'exif.copyright', label: 'Copyright', exifrKeys: ['Copyright'] },
  { key: 'exif.description', label: 'Image Description', exifrKeys: ['ImageDescription'] },
  { key: 'exif.make', label: 'Camera Make', exifrKeys: ['Make'] },
  { key: 'exif.model', label: 'Camera Model', exifrKeys: ['Model'] },
  { key: 'exif.software', label: 'Software', exifrKeys: ['Software'] },
  { key: 'exif.dateTimeOriginal', label: 'Date/Time Original (YYYY:MM:DD HH:MM:SS)', exifrKeys: ['DateTimeOriginal'] },
  { key: 'exif.userComment', label: 'User Comment', exifrKeys: ['UserComment'] },
] as const;

function readUint16BE(buf: Uint8Array, off: number): number {
  return (buf[off] << 8) | buf[off + 1];
}

function readUint32BE(buf: Uint8Array, off: number): number {
  return ((buf[off] << 24) | (buf[off + 1] << 16) | (buf[off + 2] << 8) | buf[off + 3]) >>> 0;
}

function readUint32LE(buf: Uint8Array, off: number): number {
  return (buf[off] | (buf[off + 1] << 8) | (buf[off + 2] << 16) | (buf[off + 3] << 24)) >>> 0;
}

function formatExifValue(val: unknown): string {
  if (val == null) return '';
  if (val instanceof Date) {
    const pad = (n: number) => n.toString().padStart(2, '0');
    return `${val.getFullYear()}:${pad(val.getMonth() + 1)}:${pad(val.getDate())} ${pad(val.getHours())}:${pad(val.getMinutes())}:${pad(val.getSeconds())}`;
  }
  if (val instanceof Uint8Array) {
    // Strip ASCII prefix if UserComment
    const text = new TextDecoder('utf-8', { fatal: false }).decode(val).replace(/^ASCII\0\0\0/, '').replace(/\0+$/, '');
    return text.trim() || `${val.byteLength} bytes`;
  }
  if (Array.isArray(val)) return val.join(', ');
  if (typeof val === 'object') return JSON.stringify(val);
  return String(val);
}

function scanJpegJumbfC2pa(bytes: Uint8Array): MetadataField[] {
  const fields: MetadataField[] = [];
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return fields;
  let pos = 2;
  let app11Count = 0;
  let totalC2paBytes = 0;
  const detectedDetails: string[] = [];

  while (pos + 4 < bytes.length) {
    if (bytes[pos] !== 0xff) break;
    const marker = bytes[pos + 1];
    if (marker === 0xda || marker === 0xd9) break; // SOS / EOI
    if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd7)) {
      pos += 2;
      continue;
    }
    const segLen = readUint16BE(bytes, pos + 2);
    if (segLen < 2 || pos + 2 + segLen > bytes.length) break;
    if (marker === 0xeb) {
      // APP11 JUMBF / C2PA
      app11Count++;
      const payload = bytes.subarray(pos + 4, pos + 2 + segLen);
      const ascii = new TextDecoder('latin1').decode(payload);
      const lower = ascii.toLowerCase();
      const hasC2pa =
        lower.includes('c2pa') ||
        lower.includes('jumb') ||
        lower.includes('c2ma') ||
        lower.includes('c2cl') ||
        lower.includes('c2cs');
      if (hasC2pa) {
        totalC2paBytes += segLen;
        if (lower.includes('c2pa.claim')) detectedDetails.push('c2pa.claim');
        if (lower.includes('c2pa.actions')) detectedDetails.push('c2pa.actions');
        if (lower.includes('c2pa.signature')) detectedDetails.push('c2pa.signature');
        if (lower.includes('c2pa.assertions')) detectedDetails.push('c2pa.assertions');

        const genMatch = ascii.match(/claim_generator["':=\s]+([A-Za-z0-9._/\- ]{3,48})/i);
        if (genMatch?.[1]) {
          fields.push({
            key: `c2pa.generator.${app11Count}`,
            label: 'C2PA Claim Generator',
            value: genMatch[1].trim(),
            category: 'C2PA',
            editable: false,
            removable: true,
          });
        }

        fields.push({
          key: `c2pa.app11.${app11Count}`,
          label: `JUMBF / C2PA APP11 Segment #${app11Count}`,
          value: `${segLen} bytes (Content Credentials manifest)`,
          category: 'C2PA',
          editable: false,
          removable: true,
        });
      }
    }
    pos += 2 + segLen;
  }

  if (detectedDetails.length > 0) {
    const unique = Array.from(new Set(detectedDetails));
    fields.unshift({
      key: 'c2pa.manifestSummary',
      label: 'C2PA Manifest Boxes',
      value: `${unique.join(', ')} (${totalC2paBytes} bytes total)`,
      category: 'C2PA',
      editable: false,
      removable: true,
    });
  }

  return fields;
}

function scanPngChunks(bytes: Uint8Array): MetadataField[] {
  const fields: MetadataField[] = [];
  if (bytes.length < 8) return fields;
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let i = 0; i < 8; i++) {
    if (bytes[i] !== sig[i]) return fields;
  }
  let pos = 8;
  while (pos + 12 <= bytes.length) {
    const len = readUint32BE(bytes, pos);
    const type = String.fromCharCode(bytes[pos + 4], bytes[pos + 5], bytes[pos + 6], bytes[pos + 7]);
    if (pos + 12 + len > bytes.length) break;
    const data = bytes.subarray(pos + 8, pos + 8 + len);

    if (type === 'IHDR' && len >= 13) {
      const w = readUint32BE(data, 0);
      const h = readUint32BE(data, 4);
      const depth = data[8];
      fields.push({
        key: 'png.ihdr',
        label: 'PNG Image Header (IHDR)',
        value: `${w} × ${h} px, ${depth}-bit`,
        category: 'MEDIA_STREAMS',
        editable: false,
        removable: false,
      });
    } else if (type === 'tEXt' || type === 'iTXt') {
      const zeroIdx = data.indexOf(0);
      const key = zeroIdx >= 0 ? new TextDecoder('latin1').decode(data.subarray(0, zeroIdx)) : type;
      const val = zeroIdx >= 0 ? new TextDecoder('utf-8', { fatal: false }).decode(data.subarray(zeroIdx + 1)).replace(/\0+/g, ' ').trim() : '';
      const isXmp = key.toLowerCase().includes('xmp');
      const isC2pa = key.toLowerCase().includes('c2pa') || val.toLowerCase().includes('c2pa');
      fields.push({
        key: `png.${type}.${key}`,
        label: `${type}: ${key}`,
        value: val.slice(0, 400),
        category: isC2pa ? 'C2PA' : isXmp ? 'XMP' : 'EXIF',
        editable: false,
        removable: true,
      });
    } else if (type === 'zTXt') {
      const zeroIdx = data.indexOf(0);
      const key = zeroIdx >= 0 ? new TextDecoder('latin1').decode(data.subarray(0, zeroIdx)) : 'compressed';
      fields.push({
        key: `png.zTXt.${key}`,
        label: `zTXt: ${key}`,
        value: `Compressed text chunk (${len} bytes)`,
        category: 'EXIF',
        editable: false,
        removable: true,
      });
    } else if (type === 'caBX' || type === 'jumb') {
      fields.push({
        key: `png.${type}`,
        label: `C2PA Content Credentials (${type})`,
        value: `${len} bytes`,
        category: 'C2PA',
        editable: false,
        removable: true,
      });
    } else if (type === 'tIME' && len >= 7) {
      const yr = readUint16BE(data, 0);
      fields.push({
        key: 'png.tIME',
        label: 'PNG Modification Timestamp (tIME)',
        value: `${yr}-${String(data[2]).padStart(2, '0')}-${String(data[3]).padStart(2, '0')} ${String(data[4]).padStart(2, '0')}:${String(data[5]).padStart(2, '0')}:${String(data[6]).padStart(2, '0')}`,
        category: 'EXIF',
        editable: false,
        removable: true,
      });
    } else if (type === 'eXIf') {
      fields.push({
        key: 'png.eXIf.raw',
        label: 'PNG eXIf Chunk',
        value: `${len} bytes`,
        category: 'EXIF',
        editable: false,
        removable: true,
      });
    }

    if (type === 'IEND') break;
    pos += 12 + len;
  }
  return fields;
}

function scanWebpChunks(bytes: Uint8Array): MetadataField[] {
  const fields: MetadataField[] = [];
  if (bytes.length < 12) return fields;
  const riff = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  const webp = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
  if (riff !== 'RIFF' || webp !== 'WEBP') return fields;
  let pos = 12;
  while (pos + 8 <= bytes.length) {
    const fourcc = String.fromCharCode(bytes[pos], bytes[pos + 1], bytes[pos + 2], bytes[pos + 3]);
    const size = readUint32LE(bytes, pos + 4);
    const padded = size + (size % 2);
    if (fourcc === 'EXIF') {
      fields.push({
        key: 'webp.exifChunk',
        label: 'WebP EXIF Chunk',
        value: `${size} bytes`,
        category: 'EXIF',
        editable: false,
        removable: true,
      });
    } else if (fourcc === 'XMP ') {
      const xml = new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(pos + 8, Math.min(bytes.length, pos + 8 + size)));
      fields.push({
        key: 'webp.xmpChunk',
        label: 'WebP XMP Chunk',
        value: xml.slice(0, 400),
        category: xml.toLowerCase().includes('c2pa') ? 'C2PA' : 'XMP',
        editable: false,
        removable: true,
      });
    } else if (fourcc === 'C2PA' || fourcc === 'JUMB') {
      fields.push({
        key: `webp.${fourcc}`,
        label: `WebP Content Credentials (${fourcc})`,
        value: `${size} bytes`,
        category: 'C2PA',
        editable: false,
        removable: true,
      });
    }
    pos += 8 + padded;
  }
  return fields;
}

export async function readImageMetadata(
  bytes: Uint8Array,
  ext: string
): Promise<{ fields: MetadataField[]; notes: string[]; warnings: string[] }> {
  const fields: MetadataField[] = [];
  const notes: string[] = [];
  const warnings: string[] = [];
  const isJpeg = ext === 'jpg' || ext === 'jpeg';

  if (isJpeg) {
    fields.push(...scanJpegJumbfC2pa(bytes));
  } else if (ext === 'png') {
    fields.push(...scanPngChunks(bytes));
  } else if (ext === 'webp') {
    fields.push(...scanWebpChunks(bytes));
  }

  try {
    const parsed = await exifr.parse(bytes, {
      tiff: true,
      exif: true,
      gps: true,
      iptc: true,
      xmp: true,
      icc: true,
      jfif: true,
      ihdr: true,
      mergeOutput: false,
    });

    if (parsed && typeof parsed === 'object') {
      const seenKeys = new Set<string>(fields.map((f) => f.key));

      if (parsed.gps && typeof parsed.gps === 'object') {
        const lat = parsed.gps.latitude;
        const lon = parsed.gps.longitude;
        if (typeof lat === 'number' && typeof lon === 'number') {
          fields.push({
            key: 'gps.coordinates',
            label: 'GPS Coordinates',
            value: `${lat.toFixed(6)}, ${lon.toFixed(6)}`,
            category: 'GPS',
            editable: false,
            removable: true,
          });
        }
        for (const [k, v] of Object.entries(parsed.gps)) {
          if (k === 'latitude' || k === 'longitude') continue;
          fields.push({
            key: `gps.${k}`,
            label: `GPS ${k}`,
            value: formatExifValue(v),
            category: 'GPS',
            editable: false,
            removable: true,
          });
        }
      }

      const addSection = (
        obj: Record<string, unknown> | undefined,
        prefix: string,
        category: MetadataField['category'],
        removable: boolean
      ) => {
        if (!obj) return;
        for (const [tag, raw] of Object.entries(obj)) {
          const val = formatExifValue(raw);
          if (!val) continue;
          const editableDef = isJpeg
            ? JPEG_EDITABLE_KEYS.find((e) => e.exifrKeys.some((ek) => ek === tag))
            : undefined;
          const key = editableDef ? editableDef.key : `${prefix}.${tag}`;
          if (seenKeys.has(key)) continue;
          seenKeys.add(key);
          const lowerTag = tag.toLowerCase();
          const lowerVal = val.toLowerCase();
          const isC2pa =
            lowerTag.includes('c2pa') ||
            lowerVal.includes('c2pa') ||
            lowerTag.includes('contentcredentials') ||
            lowerVal.includes('contentcredentials');
          fields.push({
            key,
            label: editableDef ? editableDef.label : tag,
            value: val,
            category: isC2pa ? 'C2PA' : category,
            editable: Boolean(editableDef),
            removable,
          });
        }
      };

      addSection(parsed.ifd0 as Record<string, unknown>, 'exif', 'EXIF', true);
      addSection(parsed.exif as Record<string, unknown>, 'exif', 'EXIF', true);
      addSection(parsed.iptc as Record<string, unknown>, 'iptc', 'IPTC', true);
      addSection(parsed.xmp as Record<string, unknown>, 'xmp', 'XMP', true);
      addSection(parsed.icc as Record<string, unknown>, 'icc', 'EXIF', true);
      addSection(parsed.jfif as Record<string, unknown>, 'jfif', 'MEDIA_STREAMS', false);
      addSection(parsed.ihdr as Record<string, unknown>, 'ihdr', 'MEDIA_STREAMS', false);
    }
  } catch (err) {
    warnings.push(`Image parser note: ${err instanceof Error ? err.message : String(err)}`);
  }

  // Ensure standard editable EXIF fields are always exposed on JPEG files
  if (isJpeg) {
    const existing = new Set(fields.map((f) => f.key));
    for (const def of JPEG_EDITABLE_KEYS) {
      if (!existing.has(def.key)) {
        fields.push({
          key: def.key,
          label: def.label,
          value: '',
          category: 'EXIF',
          editable: true,
          removable: true,
          editHint: 'Not currently set in file',
        });
      }
    }
    notes.push('JPEG baseline dimensions, color subsampling, and quantization tables remain as required image data.');
  } else if (ext === 'png') {
    notes.push('PNG image dimensions and bit-depth header (IHDR) are required for valid PNG files.');
    notes.push('Direct in-place EXIF tag editing is supported for JPEG; PNG supports full lossless chunk stripping and format conversion.');
  } else if (ext === 'webp') {
    notes.push('WebP canvas dimensions and VP8/VP8L bitstream headers remain intact during lossless chunk stripping.');
    notes.push('Direct in-place EXIF tag editing is supported for JPEG; WebP supports full lossless chunk stripping and format conversion.');
  }

  return { fields, notes, warnings };
}

export function stripImageMetadataLossless(bytes: Uint8Array, ext: string): { bytes: Uint8Array; notes: string[] } {
  const lower = ext.toLowerCase();
  if (lower === 'jpg' || lower === 'jpeg') {
    return {
      bytes: stripJpegSegments(bytes, true),
      notes: ['JPEG baseline dimensions, color subsampling, and quantization tables remain as required image data.'],
    };
  }
  if (lower === 'png') {
    return {
      bytes: stripPngChunks(bytes),
      notes: ['PNG image dimensions, palette, and pixel IDAT stream preserved losslessly without re-encoding.'],
    };
  }
  if (lower === 'webp') {
    return {
      bytes: stripWebpChunks(bytes),
      notes: ['WebP VP8/VP8L bitstream preserved losslessly; EXIF & XMP chunks removed.'],
    };
  }
  throw new Error(`Unsupported image extension: .${ext}`);
}

function stripJpegSegments(bytes: Uint8Array, stripApp1To15AndCom: boolean): Uint8Array {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    throw new Error('Invalid JPEG header (SOI marker missing).');
  }
  const chunks: Uint8Array[] = [bytes.subarray(0, 2)]; // SOI
  let pos = 2;
  while (pos < bytes.length) {
    if (bytes[pos] !== 0xff) {
      chunks.push(bytes.subarray(pos));
      break;
    }
    const marker = bytes[pos + 1];
    if (marker === 0xda) {
      // Start of Scan: copy rest of compressed image stream verbatim
      chunks.push(bytes.subarray(pos));
      break;
    }
    if (marker === 0xd9) {
      chunks.push(bytes.subarray(pos, pos + 2));
      break;
    }
    if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd7)) {
      chunks.push(bytes.subarray(pos, pos + 2));
      pos += 2;
      continue;
    }
    const segLen = readUint16BE(bytes, pos + 2);
    if (segLen < 2 || pos + 2 + segLen > bytes.length) {
      chunks.push(bytes.subarray(pos));
      break;
    }
    const isMetadataMarker =
      marker === 0xfe || // COM
      (marker >= 0xe1 && marker <= 0xef); // APP1..APP15 (EXIF, XMP, ICC, JUMBF/C2PA, IPTC, Adobe)

    if (!stripApp1To15AndCom || !isMetadataMarker) {
      chunks.push(bytes.subarray(pos, pos + 2 + segLen));
    }
    pos += 2 + segLen;
  }
  return concatBytes(chunks);
}

function stripPngChunks(bytes: Uint8Array): Uint8Array {
  if (bytes.length < 8) throw new Error('Invalid PNG file.');
  const stripTypes = new Set(['tEXt', 'zTXt', 'iTXt', 'eXIf', 'tIME', 'caBX', 'jumb', 'pHYs']);
  const out: Uint8Array[] = [bytes.subarray(0, 8)];
  let pos = 8;
  while (pos + 12 <= bytes.length) {
    const len = readUint32BE(bytes, pos);
    const type = String.fromCharCode(bytes[pos + 4], bytes[pos + 5], bytes[pos + 6], bytes[pos + 7]);
    const total = 12 + len;
    if (pos + total > bytes.length) break;
    if (!stripTypes.has(type)) {
      out.push(bytes.subarray(pos, pos + total));
    }
    if (type === 'IEND') break;
    pos += total;
  }
  return concatBytes(out);
}

function stripWebpChunks(bytes: Uint8Array): Uint8Array {
  if (bytes.length < 12) throw new Error('Invalid WebP file.');
  const riff = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  const webp = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
  if (riff !== 'RIFF' || webp !== 'WEBP') throw new Error('Invalid WebP RIFF container.');

  const kept: Uint8Array[] = [];
  let pos = 12;
  while (pos + 8 <= bytes.length) {
    const fourcc = String.fromCharCode(bytes[pos], bytes[pos + 1], bytes[pos + 2], bytes[pos + 3]);
    const size = readUint32LE(bytes, pos + 4);
    const padded = size + (size % 2);
    const total = Math.min(8 + padded, bytes.length - pos);
    if (fourcc !== 'EXIF' && fourcc !== 'XMP ' && fourcc !== 'C2PA' && fourcc !== 'JUMB') {
      const chunk = new Uint8Array(bytes.subarray(pos, pos + total));
      if (fourcc === 'VP8X' && chunk.length >= 12) {
        // Clear EXIF (bit 3) and XMP (bit 2) flags in VP8X header byte 8
        chunk[8] = chunk[8] & ~0x0c;
      }
      kept.push(chunk);
    }
    pos += total;
  }
  const body = concatBytes(kept);
  const out = new Uint8Array(12 + body.length);
  out.set(bytes.subarray(0, 12), 0);
  const riffSize = 4 + body.length;
  out[4] = riffSize & 0xff;
  out[5] = (riffSize >> 8) & 0xff;
  out[6] = (riffSize >> 16) & 0xff;
  out[7] = (riffSize >> 24) & 0xff;
  out.set(body, 12);
  return out;
}

/**
 * Pure TypeScript lossless JPEG APP1 EXIF writer.
 * Preserves existing EXIF tags outside the edited set? Here we read current EXIF values via exifr,
 * merge the user's patch, serialize a standards-compliant Little-Endian TIFF IFD0 + ExifIFD APP1 segment,
 * strip old APP1 EXIF segment, and inject the updated APP1 right after SOI.
 */
export async function applyJpegExifEdits(bytes: Uint8Array, patch: MetadataEditPatch): Promise<Uint8Array> {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    throw new Error('EXIF tag editing is only supported on valid JPEG images.');
  }

  const current: Record<string, string> = {};
  try {
    const parsed = await exifr.parse(bytes, { tiff: true, exif: true, mergeOutput: true });
    if (parsed && typeof parsed === 'object') {
      for (const def of JPEG_EDITABLE_KEYS) {
        for (const ek of def.exifrKeys) {
          const val = (parsed as Record<string, unknown>)[ek];
          if (val != null) {
            current[def.key] = formatExifValue(val);
            break;
          }
        }
      }
    }
  } catch {
    // Proceed cleanly with patch values
  }

  const removalSet = new Set(patch.removals);
  const merged: Record<string, string> = { ...current };
  for (const key of removalSet) {
    delete merged[key];
  }
  for (const [k, v] of Object.entries(patch.updates)) {
    if (removalSet.has(k)) continue;
    if (v.trim() === '') delete merged[k];
    else merged[k] = v.trim();
  }

  // Strip only existing APP1 EXIF segments while keeping JFIF/ICC/SOF/SOS intact
  const withoutOldExif = stripJpegApp1ExifOnly(bytes);
  const app1 = buildExifApp1Segment(merged);
  if (!app1) return withoutOldExif;

  // Insert new APP1 right after SOI (and after APP0 JFIF if present)
  let insertPos = 2;
  if (
    withoutOldExif.length >= 6 &&
    withoutOldExif[2] === 0xff &&
    withoutOldExif[3] === 0xe0
  ) {
    const app0Len = readUint16BE(withoutOldExif, 4);
    insertPos = 4 + app0Len;
  }

  return concatBytes([
    withoutOldExif.subarray(0, insertPos),
    app1,
    withoutOldExif.subarray(insertPos),
  ]);
}

function stripJpegApp1ExifOnly(bytes: Uint8Array): Uint8Array {
  const chunks: Uint8Array[] = [bytes.subarray(0, 2)];
  let pos = 2;
  while (pos < bytes.length) {
    if (bytes[pos] !== 0xff) {
      chunks.push(bytes.subarray(pos));
      break;
    }
    const marker = bytes[pos + 1];
    if (marker === 0xda) {
      chunks.push(bytes.subarray(pos));
      break;
    }
    if (marker === 0xd9) {
      chunks.push(bytes.subarray(pos, pos + 2));
      break;
    }
    if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd7)) {
      chunks.push(bytes.subarray(pos, pos + 2));
      pos += 2;
      continue;
    }
    const segLen = readUint16BE(bytes, pos + 2);
    if (segLen < 2 || pos + 2 + segLen > bytes.length) {
      chunks.push(bytes.subarray(pos));
      break;
    }
    const isExifApp1 =
      marker === 0xe1 &&
      segLen >= 8 &&
      bytes[pos + 4] === 0x45 &&
      bytes[pos + 5] === 0x78 &&
      bytes[pos + 6] === 0x69 &&
      bytes[pos + 7] === 0x66;
    if (!isExifApp1) {
      chunks.push(bytes.subarray(pos, pos + 2 + segLen));
    }
    pos += 2 + segLen;
  }
  return concatBytes(chunks);
}

function buildExifApp1Segment(values: Record<string, string>): Uint8Array | null {
  const ifd0Tags: Array<{ tag: number; type: number; data: Uint8Array }> = [];
  const exifTags: Array<{ tag: number; type: number; data: Uint8Array }> = [];
  const enc = new TextEncoder();

  const pushAscii = (list: typeof ifd0Tags, tag: number, str: string | undefined) => {
    if (!str) return;
    const raw = enc.encode(str);
    const data = new Uint8Array(raw.length + 1);
    data.set(raw);
    list.push({ tag, type: 2, data }); // ASCII = 2
  };

  pushAscii(ifd0Tags, 0x010e, values['exif.description']);
  pushAscii(ifd0Tags, 0x010f, values['exif.make']);
  pushAscii(ifd0Tags, 0x0110, values['exif.model']);
  pushAscii(ifd0Tags, 0x0131, values['exif.software']);
  pushAscii(ifd0Tags, 0x013b, values['exif.artist']);
  pushAscii(ifd0Tags, 0x8298, values['exif.copyright']);

  pushAscii(exifTags, 0x9003, values['exif.dateTimeOriginal']);
  if (values['exif.userComment']) {
    const commentBytes = enc.encode(values['exif.userComment']);
    const uc = new Uint8Array(8 + commentBytes.length);
    uc.set(enc.encode('ASCII\0\0\0'), 0);
    uc.set(commentBytes, 8);
    exifTags.push({ tag: 0x9286, type: 7, data: uc }); // UNDEFINED = 7
  }

  if (ifd0Tags.length === 0 && exifTags.length === 0) return null;

  const hasExifIfd = exifTags.length > 0;
  // Reserve 0x8769 ExifIFD pointer in IFD0
  const ifd0EntryCount = ifd0Tags.length + (hasExifIfd ? 1 : 0);
  const ifd0Size = 2 + ifd0EntryCount * 12 + 4;
  const ifd0Offset = 8; // TIFF header is 8 bytes

  // Calculate data blob offset after IFD0
  let cursor = ifd0Offset + ifd0Size;
  const ifd0Blobs: Array<{ offset: number; data: Uint8Array }> = [];
  const ifd0InlineOrOffset: Array<{ tag: number; type: number; count: number; valOrOff: number; inlineBytes?: Uint8Array }> = [];

  for (const t of ifd0Tags) {
    if (t.data.length <= 4) {
      ifd0InlineOrOffset.push({ tag: t.tag, type: t.type, count: t.data.length, valOrOff: 0, inlineBytes: t.data });
    } else {
      ifd0InlineOrOffset.push({ tag: t.tag, type: t.type, count: t.data.length, valOrOff: cursor });
      ifd0Blobs.push({ offset: cursor, data: t.data });
      cursor += t.data.length + (t.data.length % 2);
    }
  }

  let exifIfdOffset = 0;
  const exifBlobs: Array<{ offset: number; data: Uint8Array }> = [];
  const exifInlineOrOffset: Array<{ tag: number; type: number; count: number; valOrOff: number; inlineBytes?: Uint8Array }> = [];

  if (hasExifIfd) {
    exifIfdOffset = cursor;
    ifd0InlineOrOffset.push({ tag: 0x8769, type: 4, count: 1, valOrOff: exifIfdOffset }); // LONG pointer
    const exifIfdSize = 2 + exifTags.length * 12 + 4;
    cursor += exifIfdSize;
    for (const t of exifTags) {
      if (t.data.length <= 4) {
        exifInlineOrOffset.push({ tag: t.tag, type: t.type, count: t.data.length, valOrOff: 0, inlineBytes: t.data });
      } else {
        exifInlineOrOffset.push({ tag: t.tag, type: t.type, count: t.data.length, valOrOff: cursor });
        exifBlobs.push({ offset: cursor, data: t.data });
        cursor += t.data.length + (t.data.length % 2);
      }
    }
  }

  ifd0InlineOrOffset.sort((a, b) => a.tag - b.tag);
  exifInlineOrOffset.sort((a, b) => a.tag - b.tag);

  const tiff = new Uint8Array(cursor);
  const view = new DataView(tiff.buffer);
  // Little-endian TIFF header "II", 42, IFD0 offset = 8
  tiff[0] = 0x49;
  tiff[1] = 0x49;
  view.setUint16(2, 42, true);
  view.setUint32(4, ifd0Offset, true);

  const writeIfd = (
    offset: number,
    entries: typeof ifd0InlineOrOffset,
    blobs: typeof ifd0Blobs
  ) => {
    view.setUint16(offset, entries.length, true);
    let p = offset + 2;
    for (const e of entries) {
      view.setUint16(p, e.tag, true);
      view.setUint16(p + 2, e.type, true);
      view.setUint32(p + 4, e.count, true);
      if (e.inlineBytes) {
        tiff.set(e.inlineBytes, p + 8);
      } else {
        view.setUint32(p + 8, e.valOrOff, true);
      }
      p += 12;
    }
    view.setUint32(p, 0, true); // next IFD = 0
    for (const b of blobs) {
      tiff.set(b.data, b.offset);
    }
  };

  writeIfd(ifd0Offset, ifd0InlineOrOffset, ifd0Blobs);
  if (hasExifIfd) {
    writeIfd(exifIfdOffset, exifInlineOrOffset, exifBlobs);
  }

  const exifHeader = new Uint8Array([0x45, 0x78, 0x69, 0x66, 0x00, 0x00]); // "Exif\0\0"
  const segLen = 2 + exifHeader.length + tiff.length;
  const app1 = new Uint8Array(2 + segLen);
  app1[0] = 0xff;
  app1[1] = 0xe1;
  app1[2] = (segLen >> 8) & 0xff;
  app1[3] = segLen & 0xff;
  app1.set(exifHeader, 4);
  app1.set(tiff, 4 + exifHeader.length);
  return app1;
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((acc, p) => acc + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}
