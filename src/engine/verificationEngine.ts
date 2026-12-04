import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import { categorizeExtension, mimeTypeForExtension } from '../core/formatSupport';

export async function verifyFileIntegrity(bytes: Uint8Array, ext: string): Promise<boolean> {
  if (!bytes || bytes.byteLength === 0) return false;
  const lower = ext.toLowerCase();
  const cat = categorizeExtension(lower);

  try {
    if (cat === 'IMAGE') {
      const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
        type: mimeTypeForExtension(lower),
      });
      const bmp = await createImageBitmap(blob);
      const valid = bmp.width > 0 && bmp.height > 0;
      bmp.close();
      return valid;
    }
    if (cat === 'PDF') {
      const doc = await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true });
      return doc.getPageCount() >= 0;
    }
    if (cat === 'OFFICE') {
      const zip = await JSZip.loadAsync(bytes);
      return Object.keys(zip.files).length > 0;
    }
    if (cat === 'AUDIO') {
      if (lower === 'wav') {
        return (
          bytes.length >= 44 &&
          String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) === 'RIFF' &&
          String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]) === 'WAVE'
        );
      }
      if (lower === 'flac') {
        return bytes.length >= 42 && String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) === 'fLaC';
      }
      return bytes.length > 64;
    }
    if (cat === 'VIDEO') {
      if (lower === 'mp4' || lower === 'mov' || lower === 'm4v') {
        const ascii = new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(bytes.length, 4096)));
        return ascii.includes('ftyp') || ascii.includes('moov');
      }
      if (lower === 'webm') {
        return bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
      }
      return bytes.length > 0;
    }
    return bytes.byteLength > 0;
  } catch {
    return false;
  }
}
