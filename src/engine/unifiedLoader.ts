import { categorizeExtension, formatBytes } from '../core/formatSupport';
import {
  CATEGORY_LABELS,
  type FileMetadataReport,
  type MetadataCategoryGroup,
  type MetadataCategoryType,
  type MetadataField,
  type WorkspaceFile,
} from '../types/metavault';
import { readAudioMetadata } from './audioEngine';
import { readImageMetadata } from './imageEngine';
import { readOfficeMetadata } from './officeEngine';
import { readPdfMetadata } from './pdfEngine';
import { readVideoMetadata } from './videoEngine';

const CATEGORY_ORDER: MetadataCategoryType[] = [
  'EXIF',
  'GPS',
  'XMP',
  'IPTC',
  'C2PA',
  'AUDIO_TAGS',
  'MEDIA_STREAMS',
  'DOCUMENT_PROPS',
  'FILE_SYSTEM',
];

export async function loadUnifiedMetadata(file: WorkspaceFile): Promise<FileMetadataReport> {
  const ext = file.extension.toLowerCase();
  const category = categorizeExtension(ext);
  const fields: MetadataField[] = [
    { key: 'fs.name', label: 'File Name', value: file.name, category: 'FILE_SYSTEM', editable: false, removable: false },
    { key: 'fs.size', label: 'File Size', value: formatBytes(file.sizeBytes), category: 'FILE_SYSTEM', editable: false, removable: false },
    { key: 'fs.folder', label: 'Location', value: file.folder, category: 'FILE_SYSTEM', editable: false, removable: false },
    {
      key: 'fs.modified',
      label: 'Last Modified',
      value: new Date(file.lastModifiedMs).toLocaleString(),
      category: 'FILE_SYSTEM',
      editable: false,
      removable: false,
    },
  ];

  let notes: string[] = [];
  let warnings: string[] = [];

  if (category === 'IMAGE') {
    const res = await readImageMetadata(file.bytes, ext);
    fields.push(...res.fields);
    notes = res.notes;
    warnings = res.warnings;
  } else if (category === 'PDF') {
    const res = await readPdfMetadata(file.bytes);
    fields.push(...res.fields);
    notes = res.notes;
    warnings = res.warnings;
  } else if (category === 'OFFICE') {
    const res = await readOfficeMetadata(file.bytes);
    fields.push(...res.fields);
    notes = res.notes;
    warnings = res.warnings;
  } else if (category === 'AUDIO') {
    const res = await readAudioMetadata(file.bytes, ext);
    fields.push(...res.fields);
    notes = res.notes;
    warnings = res.warnings;
  } else if (category === 'VIDEO') {
    const res = await readVideoMetadata(file.bytes, ext);
    fields.push(...res.fields);
    notes = res.notes;
    warnings = res.warnings;
  } else {
    warnings.push(`Unsupported format .${ext} — limited filesystem inspection only.`);
  }

  const byCat = new Map<MetadataCategoryType, MetadataField[]>();
  for (const f of fields) {
    const list = byCat.get(f.category) ?? [];
    list.push(f);
    byCat.set(f.category, list);
  }

  const groups: MetadataCategoryGroup[] = CATEGORY_ORDER.filter((c) => byCat.has(c)).map((c) => ({
    category: c,
    displayName: CATEGORY_LABELS[c],
    fields: byCat.get(c)!,
  }));

  return {
    fileId: file.id,
    fileName: file.name,
    extension: ext,
    category,
    sizeBytes: file.sizeBytes,
    groups,
    unremovableNotes: notes,
    warnings,
    totalFieldCount: fields.length,
    editableFieldCount: fields.filter((f) => f.editable).length,
    removableFieldCount: fields.filter((f) => f.removable).length,
    hasGps: fields.some((f) => f.category === 'GPS'),
    hasC2pa: fields.some((f) => f.category === 'C2PA'),
  };
}
