import JSZip from 'jszip';
import type { MetadataEditPatch, MetadataField } from '../types/metavault';

const OFFICE_FIELDS = [
  { key: 'office.title', xmlTag: 'dc:title', label: 'Title' },
  { key: 'office.creator', xmlTag: 'dc:creator', label: 'Author / Creator' },
  { key: 'office.subject', xmlTag: 'dc:subject', label: 'Subject' },
  { key: 'office.keywords', xmlTag: 'cp:keywords', label: 'Keywords' },
  { key: 'office.description', xmlTag: 'dc:description', label: 'Comments / Description' },
  { key: 'office.category', xmlTag: 'cp:category', label: 'Category' },
  { key: 'office.lastModifiedBy', xmlTag: 'cp:lastModifiedBy', label: 'Last Modified By' },
] as const;

function readXmlTag(xml: string, tagName: string): string {
  const escaped = tagName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`<${escaped}[^>]*>([\\s\\S]*?)<\\/${escaped}>`, 'i');
  const match = xml.match(re);
  if (!match) return '';
  return decodeXmlEntities(match[1].trim());
}

function decodeXmlEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function encodeXmlEntities(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function setOrRemoveXmlTag(xml: string, tagName: string, value: string | null): string {
  const escaped = tagName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`<${escaped}[^>]*>[\\s\\S]*?<\\/${escaped}>|<${escaped}[^>]*\\/>`, 'gi');
  const cleaned = xml.replace(re, '');
  if (!value) return cleaned;
  const insert = `<${tagName}>${encodeXmlEntities(value)}</${tagName}>`;
  return cleaned.replace(/<\/cp:coreProperties>/i, `${insert}</cp:coreProperties>`);
}

export async function readOfficeMetadata(
  bytes: Uint8Array
): Promise<{ fields: MetadataField[]; notes: string[]; warnings: string[] }> {
  const fields: MetadataField[] = [];
  const notes: string[] = [];
  const warnings: string[] = [];

  try {
    const zip = await JSZip.loadAsync(bytes);
    const coreEntry = zip.file('docProps/core.xml');
    const coreXml = coreEntry ? await coreEntry.async('string') : '';

    for (const def of OFFICE_FIELDS) {
      fields.push({
        key: def.key,
        label: def.label,
        value: coreXml ? readXmlTag(coreXml, def.xmlTag) : '',
        category: 'DOCUMENT_PROPS',
        editable: Boolean(coreEntry),
        removable: true,
      });
    }

    if (coreXml) {
      const created = readXmlTag(coreXml, 'dcterms:created');
      if (created) {
        fields.push({ key: 'office.created', label: 'Created Date', value: created, category: 'DOCUMENT_PROPS', editable: false, removable: true });
      }
      const modified = readXmlTag(coreXml, 'dcterms:modified');
      if (modified) {
        fields.push({ key: 'office.modified', label: 'Modified Date', value: modified, category: 'DOCUMENT_PROPS', editable: false, removable: true });
      }
    }

    const appEntry = zip.file('docProps/app.xml');
    if (appEntry) {
      const appXml = await appEntry.async('string');
      const appName = readXmlTag(appXml, 'Application');
      const company = readXmlTag(appXml, 'Company');
      if (appName) {
        fields.push({ key: 'office.application', label: 'Creating Application', value: appName, category: 'DOCUMENT_PROPS', editable: false, removable: true });
      }
      if (company) {
        fields.push({ key: 'office.company', label: 'Company', value: company, category: 'DOCUMENT_PROPS', editable: false, removable: true });
      }
    }

    if (zip.file('docProps/custom.xml')) {
      fields.push({
        key: 'office.customProps',
        label: 'Custom XML Properties',
        value: 'Present (docProps/custom.xml)',
        category: 'DOCUMENT_PROPS',
        editable: false,
        removable: true,
      });
    }
  } catch (err) {
    warnings.push(`Office archive warning: ${err instanceof Error ? err.message : String(err)}`);
  }

  notes.push('Document body text, tables, and embedded media inside Office archives remain preserved.');
  return { fields, notes, warnings };
}

export async function applyOfficeEdits(bytes: Uint8Array, patch: MetadataEditPatch): Promise<Uint8Array> {
  const zip = await JSZip.loadAsync(bytes);
  const coreEntry = zip.file('docProps/core.xml');
  if (!coreEntry) throw new Error('Office file is missing docProps/core.xml.');
  let xml = await coreEntry.async('string');
  const removals = new Set(patch.removals);

  for (const def of OFFICE_FIELDS) {
    if (removals.has(def.key)) {
      xml = setOrRemoveXmlTag(xml, def.xmlTag, null);
    } else if (def.key in patch.updates) {
      const val = patch.updates[def.key]?.trim() ?? '';
      xml = setOrRemoveXmlTag(xml, def.xmlTag, val || null);
    }
  }
  zip.file('docProps/core.xml', xml);
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

export async function removeOfficeMetadata(bytes: Uint8Array): Promise<{ bytes: Uint8Array; notes: string[] }> {
  const zip = await JSZip.loadAsync(bytes);

  const emptyCore =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ' +
    'xmlns:dc="http://purl.org/dc/elements/1.1/" ' +
    'xmlns:dcterms="http://purl.org/dc/terms/" ' +
    'xmlns:dcmitype="http://purl.org/dc/dcmitype/" ' +
    'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"></cp:coreProperties>';

  if (zip.file('docProps/core.xml')) {
    zip.file('docProps/core.xml', emptyCore);
  }
  if (zip.file('docProps/app.xml')) {
    zip.file(
      'docProps/app.xml',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"></Properties>'
    );
  }
  if (zip.file('docProps/custom.xml')) {
    zip.remove('docProps/custom.xml');
  }

  const out = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  return {
    bytes: out,
    notes: ['Office document body content preserved; core, extended (app.xml), and custom property parts cleared.'],
  };
}
