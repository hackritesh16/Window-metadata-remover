import { PDFDocument, PDFName, PDFRef } from 'pdf-lib';
import type { MetadataEditPatch, MetadataField } from '../types/metavault';

export async function readPdfMetadata(
  bytes: Uint8Array
): Promise<{ fields: MetadataField[]; notes: string[]; warnings: string[] }> {
  const fields: MetadataField[] = [];
  const notes: string[] = [];
  const warnings: string[] = [];

  try {
    const doc = await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true });
    fields.push(
      { key: 'pdf.title', label: 'Title', value: doc.getTitle() ?? '', category: 'DOCUMENT_PROPS', editable: true, removable: true },
      { key: 'pdf.author', label: 'Author', value: doc.getAuthor() ?? '', category: 'DOCUMENT_PROPS', editable: true, removable: true },
      { key: 'pdf.subject', label: 'Subject', value: doc.getSubject() ?? '', category: 'DOCUMENT_PROPS', editable: true, removable: true },
      { key: 'pdf.keywords', label: 'Keywords', value: doc.getKeywords() ?? '', category: 'DOCUMENT_PROPS', editable: true, removable: true },
      { key: 'pdf.creator', label: 'Creator Application', value: doc.getCreator() ?? '', category: 'DOCUMENT_PROPS', editable: true, removable: true },
      { key: 'pdf.producer', label: 'PDF Producer', value: doc.getProducer() ?? '', category: 'DOCUMENT_PROPS', editable: true, removable: true },
      { key: 'pdf.pageCount', label: 'Page Count', value: String(doc.getPageCount()), category: 'MEDIA_STREAMS', editable: false, removable: false }
    );

    const creation = doc.getCreationDate();
    if (creation) {
      fields.push({
        key: 'pdf.creationDate',
        label: 'Creation Date',
        value: creation.toISOString(),
        category: 'DOCUMENT_PROPS',
        editable: false,
        removable: true,
      });
    }
    const mod = doc.getModificationDate();
    if (mod) {
      fields.push({
        key: 'pdf.modDate',
        label: 'Modification Date',
        value: mod.toISOString(),
        category: 'DOCUMENT_PROPS',
        editable: false,
        removable: true,
      });
    }

    const xmpRef = doc.catalog.get(PDFName.of('Metadata'));
    if (xmpRef) {
      fields.push({
        key: 'pdf.xmp',
        label: 'Embedded XMP Metadata Stream',
        value: 'Present in PDF Document Catalog',
        category: 'XMP',
        editable: false,
        removable: true,
      });
    }

    const afRef = doc.catalog.get(PDFName.of('AF'));
    const rawAscii = new TextDecoder('latin1').decode(bytes);
    const hasC2paSig = rawAscii.toLowerCase().includes('c2pa') || rawAscii.toLowerCase().includes('jumb');
    if (afRef || hasC2paSig) {
      fields.push({
        key: 'pdf.c2pa',
        label: 'C2PA / Content Credentials Manifest',
        value: afRef ? 'Embedded in PDF Catalog (/AF Associated File)' : 'Detected C2PA / JUMBF stream',
        category: 'C2PA',
        editable: false,
        removable: true,
      });
    }
  } catch (err) {
    warnings.push(`PDF metadata warning: ${err instanceof Error ? err.message : String(err)}`);
  }

  notes.push('PDF page geometry, vector paths, fonts, and embedded raster images remain preserved.');
  return { fields, notes, warnings };
}

export async function applyPdfEdits(bytes: Uint8Array, patch: MetadataEditPatch): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const removals = new Set(patch.removals);

  const resolve = (key: string, current: string | undefined): string => {
    if (removals.has(key)) return '';
    if (key in patch.updates) return patch.updates[key] ?? '';
    return current ?? '';
  };

  doc.setTitle(resolve('pdf.title', doc.getTitle()));
  doc.setAuthor(resolve('pdf.author', doc.getAuthor()));
  doc.setSubject(resolve('pdf.subject', doc.getSubject()));
  const kw = resolve('pdf.keywords', doc.getKeywords());
  doc.setKeywords(kw ? kw.split(',').map((s) => s.trim()).filter(Boolean) : []);
  doc.setCreator(resolve('pdf.creator', doc.getCreator()));
  doc.setProducer(resolve('pdf.producer', doc.getProducer()));

  return doc.save();
}

export async function removePdfMetadata(bytes: Uint8Array): Promise<{ bytes: Uint8Array; notes: string[] }> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  doc.setTitle('');
  doc.setAuthor('');
  doc.setSubject('');
  doc.setKeywords([]);
  doc.setCreator('');
  doc.setProducer('');

  // Clear Info dictionary entries, Catalog XMP Metadata stream, and /AF Associated Files (C2PA)
  const infoRef = doc.context.trailerInfo.Info;
  if (infoRef instanceof PDFRef) {
    doc.context.delete(infoRef);
    delete doc.context.trailerInfo.Info;
  }
  doc.catalog.delete(PDFName.of('Metadata'));
  doc.catalog.delete(PDFName.of('AF'));

  const out = await doc.save();
  return {
    bytes: out,
    notes: ['PDF internal document body and page streams preserved; Info dictionary and XMP Metadata stream cleared.'],
  };
}
