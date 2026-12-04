import { mimeTypeForExtension } from '../core/formatSupport';
import {
  createVerifiedBackup,
  deleteWorkspaceFile,
  putWorkspaceFile,
} from '../core/storage';
import type {
  AdvancedSaveRequest,
  AppSettings,
  BackupRecord,
  OperationResult,
  WorkspaceFile,
} from '../types/metavault';
import { verifyFileIntegrity } from './verificationEngine';

export function isOverwriteAllowed(source: WorkspaceFile, settings: AppSettings): boolean {
  return source.sizeBytes <= settings.largeFileThresholdMb * 1024 * 1024;
}

export function buildTargetFileName(request: AdvancedSaveRequest, sourceName: string): string {
  const ext = request.outputExtension.toLowerCase().replace(/^\./, '');
  const rawStem = request.outputFileNameWithoutExt.trim() || sourceName.replace(/\.[^/.]+$/, '');
  const stem = request.appendCleanSuffix && !rawStem.endsWith('_clean') ? `${rawStem}_clean` : rawStem;
  return `${stem}.${ext}`;
}

function uniqueWorkspaceName(desiredName: string, folder: string, existing: WorkspaceFile[]): string {
  const used = new Set(existing.filter((f) => f.folder === folder).map((f) => f.name.toLowerCase()));
  if (!used.has(desiredName.toLowerCase())) return desiredName;
  const dot = desiredName.lastIndexOf('.');
  const stem = dot >= 0 ? desiredName.slice(0, dot) : desiredName;
  const ext = dot >= 0 ? desiredName.slice(dot) : '';
  let idx = 1;
  while (used.has(`${stem}_(${idx})${ext}`.toLowerCase())) {
    idx++;
  }
  return `${stem}_(${idx})${ext}`;
}

export function triggerBrowserDownload(bytes: Uint8Array, fileName: string, mimeType: string): void {
  const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const blob = new Blob([copy], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function commitProcessedOutput(params: {
  source: WorkspaceFile;
  processedBytes: Uint8Array;
  request: AdvancedSaveRequest;
  existingFiles: WorkspaceFile[];
  settings: AppSettings;
  unremovableNotes?: string[];
  onWorkspaceUpdated: () => Promise<void>;
}): Promise<OperationResult> {
  const { source, processedBytes, request, existingFiles, settings, unremovableNotes = [], onWorkspaceUpdated } = params;
  const ext = request.outputExtension.toLowerCase().replace(/^\./, '');
  const mime = mimeTypeForExtension(ext);

  if (processedBytes.byteLength === 0) {
    return {
      success: false,
      message: 'Processed output buffer is empty.',
      unremovableReport: unremovableNotes,
      verificationPassed: false,
    };
  }

  if (request.targetMode === 'OVERWRITE_ORIGINAL') {
    if (!isOverwriteAllowed(source, settings)) {
      return {
        success: false,
        message: `Overwrite Original is disabled for files over ${settings.largeFileThresholdMb} MB. Please save as a new file.`,
        unremovableReport: unremovableNotes,
        verificationPassed: false,
      };
    }
    if (!request.overwriteConfirmed) {
      return {
        success: false,
        message: 'Explicit confirmation is required to overwrite the original file.',
        unremovableReport: unremovableNotes,
        verificationPassed: false,
      };
    }

    let backup: BackupRecord;
    try {
      backup = await createVerifiedBackup(source);
    } catch (err) {
      return {
        success: false,
        message: err instanceof Error ? err.message : 'Failed to create SHA-256 verified backup.',
        unremovableReport: unremovableNotes,
        verificationPassed: false,
      };
    }

    const verified = settings.autoVerifyOutput ? await verifyFileIntegrity(processedBytes, ext) : true;
    if (!verified) {
      // Rollback: keep original untouched and return backup info
      return {
        success: false,
        backupId: backup.id,
        message: 'Output integrity verification failed; original file kept intact and SHA-256 backup retained.',
        unremovableReport: unremovableNotes,
        verificationPassed: false,
      };
    }

    const updatedName = source.extension === ext ? source.name : buildTargetFileName({ ...request, appendCleanSuffix: false }, source.name);
    const updated: WorkspaceFile = {
      ...source,
      name: updatedName,
      extension: ext,
      mimeType: mime,
      sizeBytes: processedBytes.byteLength,
      lastModifiedMs: Date.now(),
      bytes: processedBytes,
      origin: 'PROCESSED',
    };
    await putWorkspaceFile(updated);
    if (request.triggerDownload) {
      triggerBrowserDownload(processedBytes, updatedName, mime);
    }
    await onWorkspaceUpdated();

    return {
      success: true,
      outputFileId: updated.id,
      outputFileName: updated.name,
      backupId: backup.id,
      message: `Original file safely updated & verified (SHA-256 backup stored).`,
      unremovableReport: unremovableNotes,
      verificationPassed: true,
    };
  }

  const targetFolder = request.targetMode === 'WORKSPACE_LIBRARY' ? '/MetaVault/Cleaned' : source.folder;
  let desiredName = buildTargetFileName(request, source.name);
  const existingSame = existingFiles.find(
    (f) => f.folder === targetFolder && f.name.toLowerCase() === desiredName.toLowerCase()
  );

  if (existingSame) {
    if (request.collisionPolicy === 'SKIP') {
      return {
        success: false,
        message: `Skipped: ${desiredName} already exists in ${targetFolder}.`,
        unremovableReport: unremovableNotes,
        verificationPassed: false,
      };
    }
    if (request.collisionPolicy === 'RENAME') {
      desiredName = uniqueWorkspaceName(desiredName, targetFolder, existingFiles);
    } else if (request.collisionPolicy === 'OVERWRITE') {
      await deleteWorkspaceFile(existingSame.id);
    }
  }

  const verified = settings.autoVerifyOutput ? await verifyFileIntegrity(processedBytes, ext) : true;
  if (!verified) {
    return {
      success: false,
      message: 'Processed output failed structural verification and was not saved.',
      unremovableReport: unremovableNotes,
      verificationPassed: false,
    };
  }

  const savedFile: WorkspaceFile = {
    id: `mv_${crypto.randomUUID()}`,
    name: desiredName,
    extension: ext,
    mimeType: mime,
    sizeBytes: processedBytes.byteLength,
    lastModifiedMs: Date.now(),
    folder: targetFolder,
    bytes: processedBytes,
    origin: 'PROCESSED',
  };

  await putWorkspaceFile(savedFile);
  if (request.triggerDownload || request.targetMode === 'DOWNLOAD_AND_WORKSPACE') {
    triggerBrowserDownload(processedBytes, desiredName, mime);
  }
  await onWorkspaceUpdated();

  return {
    success: true,
    outputFileId: savedFile.id,
    outputFileName: savedFile.name,
    message: `Saved & verified: ${desiredName}`,
    unremovableReport: unremovableNotes,
    verificationPassed: true,
  };
}
