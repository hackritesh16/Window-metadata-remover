export type NavPage =
  | 'DASHBOARD'
  | 'BROWSER'
  | 'VIEW'
  | 'EDIT'
  | 'REMOVE'
  | 'COMPRESS'
  | 'BATCH'
  | 'SETTINGS';

export const NAV_ITEMS: ReadonlyArray<{
  id: NavPage;
  title: string;
  shortcut: string;
}> = [
  { id: 'DASHBOARD', title: 'Dashboard', shortcut: 'Ctrl+1' },
  { id: 'BROWSER', title: 'File Browser', shortcut: 'Ctrl+2' },
  { id: 'VIEW', title: 'View Metadata', shortcut: 'Ctrl+3' },
  { id: 'EDIT', title: 'Edit Metadata', shortcut: 'Ctrl+4' },
  { id: 'REMOVE', title: 'Remove Metadata', shortcut: 'Ctrl+5' },
  { id: 'COMPRESS', title: 'Compress & Convert', shortcut: 'Ctrl+6' },
  { id: 'BATCH', title: 'Batch Processing', shortcut: 'Ctrl+7' },
  { id: 'SETTINGS', title: 'History & Settings', shortcut: 'Ctrl+8' },
];

export type AuroraPalette = 'CYAN_PURPLE' | 'EMERALD_TEAL' | 'ROSE_VIOLET';

export const AURORA_PALETTES: ReadonlyArray<{ id: AuroraPalette; label: string }> = [
  { id: 'CYAN_PURPLE', label: 'Aurora Cyan & Purple' },
  { id: 'EMERALD_TEAL', label: 'Emerald Aurora' },
  { id: 'ROSE_VIOLET', label: 'Nebula Rose & Violet' },
];

export type FileCategory = 'IMAGE' | 'VIDEO' | 'AUDIO' | 'PDF' | 'OFFICE' | 'UNSUPPORTED';

export interface AppSettings {
  darkMode: boolean;
  palette: AuroraPalette;
  largeFileThresholdMb: number;
  maxBatchConcurrency: number;
  autoVerifyOutput: boolean;
  defaultCleanSuffix: boolean;
}

export interface HistoryEntry {
  id: string;
  timestampMs: number;
  operation: string;
  fileName: string;
  fileId: string;
  outputFileName?: string;
  outputFileId?: string;
  success: boolean;
  details: string;
  backupId?: string;
}

export type MetadataCategoryType =
  | 'EXIF'
  | 'GPS'
  | 'XMP'
  | 'IPTC'
  | 'C2PA'
  | 'AUDIO_TAGS'
  | 'MEDIA_STREAMS'
  | 'DOCUMENT_PROPS'
  | 'FILE_SYSTEM';

export const CATEGORY_LABELS: Record<MetadataCategoryType, string> = {
  EXIF: 'EXIF Camera & Capture',
  GPS: 'GPS & Location',
  XMP: 'XMP / Dublin Core',
  IPTC: 'IPTC Press & Copyright',
  C2PA: 'C2PA / Content Credentials',
  AUDIO_TAGS: 'Audio Tags (ID3 / Vorbis / RIFF)',
  MEDIA_STREAMS: 'Audio / Video Stream Properties',
  DOCUMENT_PROPS: 'Document & Office Properties',
  FILE_SYSTEM: 'File Info',
};

export interface MetadataField {
  key: string;
  label: string;
  value: string;
  category: MetadataCategoryType;
  editable: boolean;
  removable: boolean;
  editHint?: string;
}

export interface MetadataCategoryGroup {
  category: MetadataCategoryType;
  displayName: string;
  fields: MetadataField[];
}

export interface FileMetadataReport {
  fileId: string;
  fileName: string;
  extension: string;
  category: FileCategory;
  sizeBytes: number;
  groups: MetadataCategoryGroup[];
  unremovableNotes: string[];
  warnings: string[];
  totalFieldCount: number;
  editableFieldCount: number;
  removableFieldCount: number;
  hasGps: boolean;
  hasC2pa: boolean;
}

export interface MetadataEditPatch {
  updates: Record<string, string>;
  removals: string[];
}

export type ProcessingStage = 'READING' | 'PROCESSING' | 'VERIFYING' | 'SAVING';

export const STAGE_LABELS: Record<ProcessingStage, string> = {
  READING: 'Reading source & inspecting structure',
  PROCESSING: 'Processing metadata / media stream',
  VERIFYING: 'Verifying output integrity',
  SAVING: 'Finalizing destination & backup',
};

export interface ProcessingProgressState {
  active: boolean;
  jobTitle: string;
  fileName: string;
  stage: ProcessingStage;
  progressFraction: number | null;
  originalSizeBytes: number;
  currentOutputSizeBytes: number;
  elapsedMs: number;
  estimatedRemainingMs: number | null;
  statusDetail: string;
  isLargeFileWindow: boolean;
}

export type SaveTargetMode = 'DOWNLOAD_AND_WORKSPACE' | 'WORKSPACE_LIBRARY' | 'OVERWRITE_ORIGINAL';

export type CollisionPolicy = 'RENAME' | 'OVERWRITE' | 'SKIP';

export interface AdvancedSaveRequest {
  sourceFileId: string;
  outputFileNameWithoutExt: string;
  outputExtension: string;
  appendCleanSuffix: boolean;
  targetMode: SaveTargetMode;
  collisionPolicy: CollisionPolicy;
  overwriteConfirmed: boolean;
  triggerDownload: boolean;
}

export interface OperationResult {
  success: boolean;
  outputFileId?: string;
  outputFileName?: string;
  backupId?: string;
  message: string;
  unremovableReport: string[];
  verificationPassed: boolean;
}

export interface CompressionOptions {
  outputFormat: string;
  qualityPercent: number;
  targetWidth?: number;
  targetHeight?: number;
  stripMetadata: boolean;
}

export interface BatchItemState {
  id: string;
  fileId: string;
  fileName: string;
  extension: string;
  sizeBytes: number;
  status: string;
  progress: number | null;
  done: boolean;
  success: boolean;
  outputFileId?: string;
  outputFileName?: string;
}

export interface WorkspaceFile {
  id: string;
  name: string;
  extension: string;
  mimeType: string;
  sizeBytes: number;
  lastModifiedMs: number;
  folder: string;
  bytes: Uint8Array;
  origin: 'UPLOADED' | 'GENERATED' | 'PROCESSED' | 'DISK_HANDLE';
}

export interface BackupRecord {
  id: string;
  originalFileId: string;
  originalFileName: string;
  mimeType: string;
  sizeBytes: number;
  sha256Hex: string;
  createdAtMs: number;
  bytes: Uint8Array;
}
