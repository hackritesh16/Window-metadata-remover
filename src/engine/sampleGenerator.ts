import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import { mimeTypeForExtension } from '../core/formatSupport';
import type { WorkspaceFile } from '../types/metavault';

/**
 * Generates genuine binary sample files containing real embedded metadata
 * (EXIF + GPS on JPEG, DocumentInfo on PDF, OpenXML core/app properties on DOCX,
 * and RIFF LIST/INFO on WAV) so users can test every engine immediately or
 * upload/drop their own files.
 */
export async function generateSampleWorkspaceFiles(): Promise<WorkspaceFile[]> {
  const now = Date.now();
  const [jpeg, pdf, docx, wav] = await Promise.all([
    createSampleJpegWithExifAndGps(now),
    createSamplePdfWithMetadata(now),
    createSampleDocxWithMetadata(now),
    createSampleWavWithInfo(now),
  ]);
  return [jpeg, pdf, docx, wav];
}

async function createSampleJpegWithExifAndGps(now: number): Promise<WorkspaceFile> {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 400;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 640, 400);
  grad.addColorStop(0, '#0f172a');
  grad.addColorStop(0.5, '#0e7490');
  grad.addColorStop(1, '#4c1d95');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 640, 400);

  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.arc(320, 200, 45 + i * 28, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText('Alpine Field Survey 04', 44, 72);
  ctx.font = '16px monospace';
  ctx.fillStyle = '#cbd5e1';
  ctx.fillText('640x400 · JPEG Sample with EXIF & GPS', 44, 102);

  const blob = await new Promise<Blob>((res) => canvas.toBlob((b) => res(b!), 'image/jpeg', 0.92));
  const rawJpeg = new Uint8Array(await blob.arrayBuffer());

  // Inject real APP1 EXIF segment (Artist, Copyright, Make, Model, Software, DateTimeOriginal & GPS)
  // AND real APP11 JUMBF / C2PA Content Credentials segment
  const app1 = buildSampleExifWithGps();
  const app11 = buildSampleJpegC2paApp11();
  const out = new Uint8Array(rawJpeg.length + app1.length + app11.length);
  out.set(rawJpeg.subarray(0, 2), 0);
  out.set(app1, 2);
  out.set(app11, 2 + app1.length);
  out.set(rawJpeg.subarray(2), 2 + app1.length + app11.length);

  return {
    id: `sample_jpg_${now}`,
    name: 'field_survey_photo.jpg',
    extension: 'jpg',
    mimeType: mimeTypeForExtension('jpg'),
    sizeBytes: out.byteLength,
    lastModifiedMs: now,
    folder: '/Samples',
    bytes: out,
    origin: 'GENERATED',
  };
}

function buildSampleJpegC2paApp11(): Uint8Array {
  const enc = new TextEncoder();
  const c2paPayload = enc.encode(
    JSON.stringify({
      type: 'c2pa.claim',
      claim_generator: 'Leica Q3 / C2PA Signer 1.4',
      assertions: ['c2pa.actions', 'stds.exif'],
      signature: 'c2pa.signature (ES256)',
    })
  );
  // JPEG APP11 JUMBF header: 'JP' (0x4A 0x50) + En (2B) + Z (4B) + 'jumb' box + 'c2pa' label
  const boxHeader = enc.encode('JP\x00\x01\x00\x00\x00\x01jumbc2pa');
  const segLen = 2 + boxHeader.length + c2paPayload.length;
  const app11 = new Uint8Array(2 + segLen);
  app11[0] = 0xff;
  app11[1] = 0xeb;
  app11[2] = (segLen >> 8) & 0xff;
  app11[3] = segLen & 0xff;
  app11.set(boxHeader, 4);
  app11.set(c2paPayload, 4 + boxHeader.length);
  return app11;
}

function buildSampleExifWithGps(): Uint8Array {
  // Build Little-Endian TIFF with IFD0 (Make, Model, Software, Artist, Copyright, ExifIFD ptr, GPSIFD ptr), ExifIFD, and GPSIFD
  const enc = new TextEncoder();
  const strBytes = (s: string) => enc.encode(`${s}\0`);

  const ifd0Offset = 8;
  const ifd0Count = 7; // Make, Model, Software, Artist, Copyright, ExifPtr, GpsPtr
  const ifd0Size = 2 + ifd0Count * 12 + 4;

  const exifIfdOffset = ifd0Offset + ifd0Size;
  const exifCount = 1; // DateTimeOriginal
  const exifSize = 2 + exifCount * 12 + 4;

  const gpsIfdOffset = exifIfdOffset + exifSize;
  const gpsCount = 4; // LatRef, Lat, LonRef, Lon
  const gpsSize = 2 + gpsCount * 12 + 4;

  let cursor = gpsIfdOffset + gpsSize;
  const blobs: Array<{ off: number; data: Uint8Array }> = [];
  const alloc = (data: Uint8Array): number => {
    const o = cursor;
    blobs.push({ off: o, data });
    cursor += data.length + (data.length % 2);
    return o;
  };

  const makeData = strBytes('Leica Camera AG');
  const modelData = strBytes('Q3 Monochrome');
  const swData = strBytes('Capture Firmware 2.1');
  const artistData = strBytes('Elena Vance');
  const copyData = strBytes('Copyright 2026 Field Archive');
  const dateData = strBytes('2026:03:18 14:22:09');

  // GPS rationals: 37 deg 46 min 29.64 sec N; 122 deg 25 min 9.84 sec W
  const makeRational3 = (d: number, m: number, sNum: number, sDen: number) => {
    const b = new Uint8Array(24);
    const v = new DataView(b.buffer);
    v.setUint32(0, d, true); v.setUint32(4, 1, true);
    v.setUint32(8, m, true); v.setUint32(12, 1, true);
    v.setUint32(16, sNum, true); v.setUint32(20, sDen, true);
    return b;
  };
  const latOff = alloc(makeRational3(37, 46, 2964, 100));
  const lonOff = alloc(makeRational3(122, 25, 984, 100));

  const ifd0Entries = [
    { tag: 0x010f, type: 2, count: makeData.length, val: alloc(makeData) },
    { tag: 0x0110, type: 2, count: modelData.length, val: alloc(modelData) },
    { tag: 0x0131, type: 2, count: swData.length, val: alloc(swData) },
    { tag: 0x013b, type: 2, count: artistData.length, val: alloc(artistData) },
    { tag: 0x8298, type: 2, count: copyData.length, val: alloc(copyData) },
    { tag: 0x8769, type: 4, count: 1, val: exifIfdOffset },
    { tag: 0x8825, type: 4, count: 1, val: gpsIfdOffset },
  ];

  const dateOff = alloc(dateData);
  const exifEntries = [{ tag: 0x9003, type: 2, count: dateData.length, val: dateOff }];

  const tiff = new Uint8Array(cursor);
  const dv = new DataView(tiff.buffer);
  tiff[0] = 0x49;
  tiff[1] = 0x49;
  dv.setUint16(2, 42, true);
  dv.setUint32(4, ifd0Offset, true);

  const writeEntries = (base: number, list: Array<{ tag: number; type: number; count: number; val: number; inlineAscii?: string }>) => {
    dv.setUint16(base, list.length, true);
    let p = base + 2;
    for (const e of list) {
      dv.setUint16(p, e.tag, true);
      dv.setUint16(p + 2, e.type, true);
      dv.setUint32(p + 4, e.count, true);
      if (e.inlineAscii) {
        tiff[p + 8] = e.inlineAscii.charCodeAt(0);
        tiff[p + 9] = 0;
      } else {
        dv.setUint32(p + 8, e.val, true);
      }
      p += 12;
    }
    dv.setUint32(p, 0, true);
  };

  writeEntries(ifd0Offset, ifd0Entries);
  writeEntries(exifIfdOffset, exifEntries);
  writeEntries(gpsIfdOffset, [
    { tag: 0x0001, type: 2, count: 2, val: 0, inlineAscii: 'N' },
    { tag: 0x0002, type: 5, count: 3, val: latOff },
    { tag: 0x0003, type: 2, count: 2, val: 0, inlineAscii: 'W' },
    { tag: 0x0004, type: 5, count: 3, val: lonOff },
  ]);

  for (const b of blobs) {
    tiff.set(b.data, b.off);
  }

  const hdr = new Uint8Array([0x45, 0x78, 0x69, 0x66, 0x00, 0x00]);
  const segLen = 2 + hdr.length + tiff.length;
  const app1 = new Uint8Array(2 + segLen);
  app1[0] = 0xff;
  app1[1] = 0xe1;
  app1[2] = (segLen >> 8) & 0xff;
  app1[3] = segLen & 0xff;
  app1.set(hdr, 4);
  app1.set(tiff, 4 + hdr.length);
  return app1;
}

async function createSamplePdfWithMetadata(now: number): Promise<WorkspaceFile> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  page.drawText('MetaVault Sample Confidential Report', { x: 56, y: 760, size: 18 });
  page.drawText('Inspect, edit, or strip embedded PDF DocumentInfo properties.', { x: 56, y: 730, size: 12 });

  doc.setTitle('Q1 Architecture & Privacy Audit');
  doc.setAuthor('Marcus Chen');
  doc.setSubject('Internal Security Review');
  doc.setKeywords(['confidential', 'audit', 'q1-2026']);
  doc.setCreator('Internal Authoring Suite');
  doc.setProducer('PDF Engine Sample');

  const bytes = await doc.save();
  return {
    id: `sample_pdf_${now}`,
    name: 'architecture_audit.pdf',
    extension: 'pdf',
    mimeType: mimeTypeForExtension('pdf'),
    sizeBytes: bytes.byteLength,
    lastModifiedMs: now,
    folder: '/Samples',
    bytes,
    origin: 'GENERATED',
  };
}

async function createSampleDocxWithMetadata(now: number): Promise<WorkspaceFile> {
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
      '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
      '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>' +
      '</Types>'
  );
  zip.file(
    '_rels/.rels',
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
      '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>' +
      '</Relationships>'
  );
  zip.file(
    'word/document.xml',
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
      '<w:body><w:p><w:r><w:t>MetaVault Sample DOCX Document</w:t></w:r></w:p></w:body></w:document>'
  );
  zip.file(
    'docProps/core.xml',
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ' +
      'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
      '<dc:title>Vendor Agreement Draft</dc:title>' +
      '<dc:creator>Priya Nair</dc:creator>' +
      '<dc:subject>Procurement Contract</dc:subject>' +
      '<cp:keywords>legal, draft, vendor</cp:keywords>' +
      '<dc:description>Contains author and company metadata for MetaVault inspection.</dc:description>' +
      '<cp:lastModifiedBy>Legal Review Desk</cp:lastModifiedBy>' +
      '</cp:coreProperties>'
  );
  zip.file(
    'docProps/app.xml',
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">' +
      '<Application>Microsoft Office Word</Application><Company>Northstar Systems</Company></Properties>'
  );

  const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  return {
    id: `sample_docx_${now}`,
    name: 'vendor_agreement.docx',
    extension: 'docx',
    mimeType: mimeTypeForExtension('docx'),
    sizeBytes: bytes.byteLength,
    lastModifiedMs: now,
    folder: '/Samples',
    bytes,
    origin: 'GENERATED',
  };
}

async function createSampleWavWithInfo(now: number): Promise<WorkspaceFile> {
  const sampleRate = 22050;
  const seconds = 1;
  const numSamples = sampleRate * seconds;
  const dataSize = numSamples * 2;
  const pcmHeaderAndData = new Uint8Array(44 + dataSize);
  const dv = new DataView(pcmHeaderAndData.buffer);

  const putStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) pcmHeaderAndData[off + i] = s.charCodeAt(i);
  };
  putStr(0, 'RIFF');
  dv.setUint32(4, 36 + dataSize, true);
  putStr(8, 'WAVE');
  putStr(12, 'fmt ');
  dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true);
  dv.setUint16(22, 1, true);
  dv.setUint32(24, sampleRate, true);
  dv.setUint32(28, sampleRate * 2, true);
  dv.setUint16(32, 2, true);
  dv.setUint16(34, 16, true);
  putStr(36, 'data');
  dv.setUint32(40, dataSize, true);

  for (let i = 0; i < numSamples; i++) {
    const sample = Math.round(Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 8000);
    dv.setInt16(44 + i * 2, sample, true);
  }

  // Append LIST/INFO chunk
  const enc = new TextEncoder();
  const makeSub = (id: string, val: string) => {
    const txt = enc.encode(`${val}\0`);
    const pad = txt.length + (txt.length % 2);
    const buf = new Uint8Array(8 + pad);
    for (let i = 0; i < 4; i++) buf[i] = id.charCodeAt(i);
    new DataView(buf.buffer).setUint32(4, txt.length, true);
    buf.set(txt, 8);
    return buf;
  };
  const subs = [makeSub('INAM', 'Studio Calibration Tone'), makeSub('IART', 'Acoustic Lab'), makeSub('ISFT', 'MetaVault Audio Gen')];
  const subTotal = subs.reduce((s, b) => s + b.length, 0);
  const listBuf = new Uint8Array(12 + subTotal);
  listBuf.set([0x4c, 0x49, 0x53, 0x54], 0);
  new DataView(listBuf.buffer).setUint32(4, 4 + subTotal, true);
  listBuf.set([0x49, 0x4e, 0x46, 0x4f], 8);
  let p = 12;
  for (const s of subs) {
    listBuf.set(s, p);
    p += s.length;
  }

  const out = new Uint8Array(pcmHeaderAndData.length + listBuf.length);
  out.set(pcmHeaderAndData, 0);
  out.set(listBuf, pcmHeaderAndData.length);
  new DataView(out.buffer).setUint32(4, out.length - 8, true);

  return {
    id: `sample_wav_${now}`,
    name: 'calibration_tone.wav',
    extension: 'wav',
    mimeType: mimeTypeForExtension('wav'),
    sizeBytes: out.byteLength,
    lastModifiedMs: now,
    folder: '/Samples',
    bytes: out,
    origin: 'GENERATED',
  };
}
