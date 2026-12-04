import type { MetadataField } from '../types/metavault';

interface IsoBox {
  type: string;
  start: number;
  headerSize: number;
  end: number;
}

function readUint32BE(b: Uint8Array, off: number): number {
  return ((b[off] << 24) | (b[off + 1] << 16) | (b[off + 2] << 8) | b[off + 3]) >>> 0;
}

function readBoxes(bytes: Uint8Array, start: number, end: number): IsoBox[] {
  const boxes: IsoBox[] = [];
  let pos = start;
  while (pos + 8 <= end) {
    let size = readUint32BE(bytes, pos);
    const type = String.fromCharCode(bytes[pos + 4], bytes[pos + 5], bytes[pos + 6], bytes[pos + 7]);
    let headerSize = 8;
    if (size === 1 && pos + 16 <= end) {
      const hi = readUint32BE(bytes, pos + 8);
      const lo = readUint32BE(bytes, pos + 12);
      size = hi * 4294967296 + lo;
      headerSize = 16;
    } else if (size === 0) {
      size = end - pos;
    }
    if (size < headerSize || pos + size > end) break;
    boxes.push({ type, start: pos, headerSize, end: pos + size });
    pos += size;
  }
  return boxes;
}

const ILST_LABELS: Record<string, string> = {
  '\u00a9nam': 'Title',
  '\u00a9ART': 'Artist',
  '\u00a9alb': 'Album',
  '\u00a9day': 'Creation Date',
  '\u00a9too': 'Encoding Tool',
  '\u00a9cmt': 'Comment',
  '\u00a9xyz': 'GPS Location (©xyz)',
  cprt: 'Copyright',
  desc: 'Description',
};

export async function readVideoMetadata(
  bytes: Uint8Array,
  ext: string
): Promise<{ fields: MetadataField[]; notes: string[]; warnings: string[] }> {
  const fields: MetadataField[] = [];
  const notes: string[] = [];
  const warnings: string[] = [];
  const lower = ext.toLowerCase();

  fields.push({
    key: 'vid.container',
    label: 'Video Container',
    value: lower.toUpperCase(),
    category: 'MEDIA_STREAMS',
    editable: false,
    removable: false,
  });

  if (lower === 'mp4' || lower === 'mov' || lower === 'm4v') {
    const topBoxes = readBoxes(bytes, 0, bytes.length);
    const moov = topBoxes.find((b) => b.type === 'moov');
    if (moov) {
      const moovChildren = readBoxes(bytes, moov.start + moov.headerSize, moov.end);
      let trackIdx = 0;

      for (const child of moovChildren) {
        if (child.type === 'mvhd' && child.end - child.start >= 28) {
          const p = child.start + child.headerSize;
          const version = bytes[p];
          const timescale = version === 1 ? readUint32BE(bytes, p + 20) : readUint32BE(bytes, p + 12);
          const dur = version === 1 ? readUint32BE(bytes, p + 28) : readUint32BE(bytes, p + 16);
          if (timescale > 0) {
            fields.push({
              key: 'vid.duration',
              label: 'Duration',
              value: `${(dur / timescale).toFixed(2)} sec`,
              category: 'MEDIA_STREAMS',
              editable: false,
              removable: false,
            });
          }
        } else if (child.type === 'trak') {
          const trakChildren = readBoxes(bytes, child.start + child.headerSize, child.end);
          let handler = 'track';
          let dims = '';
          const tkhd = trakChildren.find((b) => b.type === 'tkhd');
          if (tkhd && tkhd.end - tkhd.start >= 84) {
            const p = tkhd.start + tkhd.headerSize;
            const ver = bytes[p];
            const wOff = ver === 1 ? p + 88 : p + 76;
            const hOff = wOff + 4;
            if (hOff + 4 <= tkhd.end) {
              const w = readUint32BE(bytes, wOff) >>> 16;
              const h = readUint32BE(bytes, hOff) >>> 16;
              if (w > 0 && h > 0) dims = ` ${w}×${h}`;
            }
          }
          const mdia = trakChildren.find((b) => b.type === 'mdia');
          if (mdia) {
            const hdlr = readBoxes(bytes, mdia.start + mdia.headerSize, mdia.end).find((b) => b.type === 'hdlr');
            if (hdlr && hdlr.end - hdlr.start >= 20) {
              const hp = hdlr.start + hdlr.headerSize + 8;
              handler = String.fromCharCode(bytes[hp], bytes[hp + 1], bytes[hp + 2], bytes[hp + 3]);
            }
          }
          fields.push({
            key: `vid.stream.${trackIdx}`,
            label: `Stream #${trackIdx}`,
            value: `${handler}${dims}`,
            category: 'MEDIA_STREAMS',
            editable: false,
            removable: false,
          });
          trackIdx++;

          // Check track-level udta / meta
          for (const tc of trakChildren) {
            if (tc.type === 'udta' || tc.type === 'meta') {
              fields.push({
                key: `vid.trak${trackIdx}.${tc.type}`,
                label: `Track #${trackIdx} Metadata Box (${tc.type})`,
                value: `${tc.end - tc.start} bytes`,
                category: 'MEDIA_STREAMS',
                editable: false,
                removable: true,
              });
            }
          }
        } else if (child.type === 'udta') {
          parseUdtaOrMeta(bytes, child, fields);
        } else if (child.type === 'meta') {
          parseMetaBox(bytes, child, fields);
        } else if (child.type === 'uuid') {
          const raw = new TextDecoder('utf-8', { fatal: false }).decode(
            bytes.subarray(child.start + child.headerSize, Math.min(child.end, child.start + 512))
          );
          const isC2pa = raw.toLowerCase().includes('c2pa') || raw.toLowerCase().includes('jumb');
          fields.push({
            key: `vid.uuid.${child.start}`,
            label: isC2pa ? 'C2PA / JUMBF UUID Box' : 'Embedded UUID / XMP Box',
            value: `${child.end - child.start} bytes`,
            category: isC2pa ? 'C2PA' : 'XMP',
            editable: false,
            removable: true,
          });
        }
      }
    }

    // Also scan top-level uuid / meta / jumb boxes
    for (const tb of topBoxes) {
      if (tb.type === 'jumb' || tb.type === 'uuid') {
        const raw = new TextDecoder('utf-8', { fatal: false }).decode(
          bytes.subarray(tb.start + tb.headerSize, Math.min(tb.end, tb.start + 512))
        );
        const isC2pa = tb.type === 'jumb' || raw.toLowerCase().includes('c2pa');
        fields.push({
          key: `vid.top.${tb.type}.${tb.start}`,
          label: isC2pa ? 'C2PA / JUMBF Manifest Box' : `Top-level ${tb.type} Box`,
          value: `${tb.end - tb.start} bytes`,
          category: isC2pa ? 'C2PA' : 'XMP',
          editable: false,
          removable: true,
        });
      }
    }

    notes.push('Video/audio codec streams and chunk offsets (`stco`/`co64`) are preserved losslessly by converting metadata boxes into `free` padding boxes without re-encoding.');
  } else if (lower === 'webm') {
    const isEbml = bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
    fields.push({
      key: 'vid.ebml',
      label: 'WebM / Matroska EBML Header',
      value: isEbml ? 'Valid EBML Stream' : 'Unrecognized EBML signature',
      category: 'MEDIA_STREAMS',
      editable: false,
      removable: false,
    });
    notes.push('WebM VP8/VP9/AV1 stream can be re-muxed/transcoded via Compress & Convert.');
  }

  return { fields, notes, warnings };
}

function parseUdtaOrMeta(bytes: Uint8Array, udta: IsoBox, fields: MetadataField[]) {
  const children = readBoxes(bytes, udta.start + udta.headerSize, udta.end);
  for (const c of children) {
    if (c.type === 'meta') {
      parseMetaBox(bytes, c, fields);
    } else if (c.type === '\u00a9xyz') {
      const val = new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(c.start + c.headerSize + 4, c.end)).replace(/\0+/g, '').trim();
      fields.push({
        key: 'vid.gps.xyz',
        label: 'GPS Location (©xyz)',
        value: val || `${c.end - c.start} bytes`,
        category: 'GPS',
        editable: false,
        removable: true,
      });
    } else if (c.type === 'XMP_') {
      const val = new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(c.start + c.headerSize, Math.min(c.end, c.start + 400)));
      fields.push({
        key: 'vid.xmp',
        label: 'Embedded XMP Box',
        value: val.trim(),
        category: 'XMP',
        editable: false,
        removable: true,
      });
    } else {
      fields.push({
        key: `vid.udta.${c.type}`,
        label: ILST_LABELS[c.type] ?? `udta:${c.type}`,
        value: decodeAtomText(bytes, c),
        category: c.type === '\u00a9xyz' ? 'GPS' : 'MEDIA_STREAMS',
        editable: false,
        removable: true,
      });
    }
  }
}

function parseMetaBox(bytes: Uint8Array, meta: IsoBox, fields: MetadataField[]) {
  // meta can be fullbox (4 extra bytes) or plain box
  const firstChildOff = meta.start + meta.headerSize + 4;
  let children = readBoxes(bytes, firstChildOff, meta.end);
  if (children.length === 0) {
    children = readBoxes(bytes, meta.start + meta.headerSize, meta.end);
  }
  const ilst = children.find((c) => c.type === 'ilst');
  if (!ilst) return;
  const items = readBoxes(bytes, ilst.start + ilst.headerSize, ilst.end);
  for (const item of items) {
    const val = decodeAtomText(bytes, item);
    const isGps = item.type === '\u00a9xyz' || val.toLowerCase().includes('iso6709');
    fields.push({
      key: `vid.ilst.${item.type}`,
      label: ILST_LABELS[item.type] ?? `Tag ${item.type}`,
      value: val,
      category: isGps ? 'GPS' : 'MEDIA_STREAMS',
      editable: false,
      removable: true,
    });
  }
}

function decodeAtomText(bytes: Uint8Array, box: IsoBox): string {
  const inner = readBoxes(bytes, box.start + box.headerSize, box.end);
  const dataBox = inner.find((b) => b.type === 'data');
  if (dataBox && dataBox.end - dataBox.start > 16) {
    return new TextDecoder('utf-8', { fatal: false })
      .decode(bytes.subarray(dataBox.start + 16, dataBox.end))
      .replace(/\0+/g, '')
      .trim();
  }
  const text = new TextDecoder('utf-8', { fatal: false })
    .decode(bytes.subarray(box.start + box.headerSize, Math.min(box.end, box.start + 256)))
    .replace(/[^\x20-\x7E]/g, ' ')
    .trim();
  return text || `${box.end - box.start} bytes`;
}

/**
 * Losslessly removes MP4/MOV/M4V metadata boxes (`udta`, `meta`, `uuid`, `jumb`)
 * by overwriting them in-place with `free` padding boxes of identical byte length.
 * Because container byte offsets never shift, `stco`/`co64` chunk pointers remain 100% valid!
 */
export function stripVideoMetadataLossless(bytes: Uint8Array, ext: string): { bytes: Uint8Array; notes: string[] } {
  const lower = ext.toLowerCase();
  if (lower !== 'mp4' && lower !== 'mov' && lower !== 'm4v') {
    throw new Error(`Lossless container metadata stripping is supported for MP4/MOV/M4V. For .${ext}, use Compress & Convert.`);
  }

  const out = new Uint8Array(bytes);
  let replacedBoxes = 0;

  const zeroBoxAsFree = (box: IsoBox) => {
    // Write 'free' at type offset (pos + 4) and zero out payload
    out[box.start + 4] = 0x66; // f
    out[box.start + 5] = 0x72; // r
    out[box.start + 6] = 0x65; // e
    out[box.start + 7] = 0x65; // e
    out.fill(0, box.start + box.headerSize, box.end);
    replacedBoxes++;
  };

  const topBoxes = readBoxes(out, 0, out.length);
  for (const tb of topBoxes) {
    if (tb.type === 'uuid' || tb.type === 'jumb' || tb.type === 'meta') {
      zeroBoxAsFree(tb);
    } else if (tb.type === 'moov') {
      const moovChildren = readBoxes(out, tb.start + tb.headerSize, tb.end);
      for (const mc of moovChildren) {
        if (mc.type === 'udta' || mc.type === 'meta' || mc.type === 'uuid') {
          zeroBoxAsFree(mc);
        } else if (mc.type === 'trak') {
          const trakChildren = readBoxes(out, mc.start + mc.headerSize, mc.end);
          for (const tc of trakChildren) {
            if (tc.type === 'udta' || tc.type === 'meta' || tc.type === 'uuid') {
              zeroBoxAsFree(tc);
            }
          }
        }
      }
    }
  }

  return {
    bytes: out,
    notes: [
      `Replaced ${replacedBoxes} metadata box(es) with zeroed \`free\` padding boxes.`,
      'Video/audio codec streams and chunk offset tables (`stco`/`co64`) preserved 100% losslessly.',
    ],
  };
}
