import JSZip from 'jszip';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ALL_SUPPORTED_EXTENSIONS, getExtension, mimeTypeForExtension } from '../core/formatSupport';
import {
  deleteBackupRecord,
  deleteWorkspaceFile,
  getAllBackups,
  getAllWorkspaceFiles,
  loadHistory,
  loadSettings,
  putWorkspaceFile,
  saveHistory,
  saveSettings,
} from '../core/storage';
import { runCompression, runEditMetadata, runRemoveMetadata } from '../engine/metadataCoordinator';
import { generateSampleWorkspaceFiles } from '../engine/sampleGenerator';
import { triggerBrowserDownload } from '../engine/saveService';
import { loadUnifiedMetadata } from '../engine/unifiedLoader';
import {
  NAV_ITEMS,
  type AdvancedSaveRequest,
  type AppSettings,
  type BackupRecord,
  type BatchItemState,
  type CompressionOptions,
  type FileMetadataReport,
  type HistoryEntry,
  type MetadataEditPatch,
  type NavPage,
  type OperationResult,
  type ProcessingProgressState,
  type WorkspaceFile,
} from '../types/metavault';

const EMPTY_PROGRESS: ProcessingProgressState = {
  active: false,
  jobTitle: '',
  fileName: '',
  stage: 'READING',
  progressFraction: null,
  originalSizeBytes: 0,
  currentOutputSizeBytes: 0,
  elapsedMs: 0,
  estimatedRemainingMs: null,
  statusDetail: '',
  isLargeFileWindow: false,
};

export function useMetaVault() {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [history, setHistory] = useState<HistoryEntry[]>(() => loadHistory());
  const [files, setFiles] = useState<WorkspaceFile[]>([]);
  const [backups, setBackups] = useState<BackupRecord[]>([]);
  const [currentPage, setCurrentPage] = useState<NavPage>('DASHBOARD');

  const [activeFileId, setActiveFileId] = useState<string | null>(null);
  const [activeReport, setActiveReport] = useState<FileMetadataReport | null>(null);
  const [loadingReport, setLoadingReport] = useState(false);

  const [selectedFileIds, setSelectedFileIds] = useState<Set<string>>(new Set());
  const [batchQueue, setBatchQueue] = useState<BatchItemState[]>([]);
  const [batchRunning, setBatchRunning] = useState(false);

  const [progressState, setProgressState] = useState<ProcessingProgressState>(EMPTY_PROGRESS);
  const [toast, setToast] = useState<{ message: string; isError?: boolean } | null>(null);

  const [saveDialogState, setSaveDialogState] = useState<{
    open: boolean;
    sourceFile: WorkspaceFile | null;
    forcedExt: string | null;
    onConfirm: ((req: AdvancedSaveRequest) => void) | null;
  }>({ open: false, sourceFile: null, forcedExt: null, onConfirm: null });

  const abortRef = useRef<AbortController | null>(null);
  const filePickerRef = useRef<HTMLInputElement | null>(null);
  const filesRef = useRef<WorkspaceFile[]>([]);
  filesRef.current = files;

  const activeFile = files.find((f) => f.id === activeFileId) ?? null;

  useEffect(() => {
    document.documentElement.classList.toggle('dark', settings.darkMode);
    document.documentElement.dataset.palette = settings.palette;
  }, [settings.darkMode, settings.palette]);

  const reloadStores = useCallback(async () => {
    const [loadedFiles, loadedBackups] = await Promise.all([getAllWorkspaceFiles(), getAllBackups()]);
    setFiles(loadedFiles);
    setBackups(loadedBackups);
  }, []);

  useEffect(() => {
    reloadStores();
  }, [reloadStores]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  const showToast = useCallback((message: string, isError = false) => {
    setToast({ message, isError });
  }, []);

  const updateSettings = useCallback((next: AppSettings) => {
    setSettings(next);
    saveSettings(next);
  }, []);

  const appendHistory = useCallback((entry: Omit<HistoryEntry, 'id' | 'timestampMs'>) => {
    setHistory((prev) => {
      const next: HistoryEntry[] = [
        { ...entry, id: `hist_${crypto.randomUUID()}`, timestampMs: Date.now() },
        ...prev,
      ].slice(0, 300);
      saveHistory(next);
      return next;
    });
  }, []);

  const clearHistory = useCallback(() => {
    setHistory([]);
    saveHistory([]);
    showToast('Operation history cleared.');
  }, [showToast]);

  const openFileById = useCallback(
    async (fileId: string, targetPage?: NavPage, overrideFiles?: WorkspaceFile[]) => {
      const list = overrideFiles ?? filesRef.current;
      const target = list.find((f) => f.id === fileId);
      if (!target) return;
      setActiveFileId(target.id);
      if (targetPage) setCurrentPage(targetPage);
      setLoadingReport(true);
      try {
        const report = await loadUnifiedMetadata(target);
        setActiveReport(report);
      } catch (err) {
        showToast(`Metadata inspection failed: ${err instanceof Error ? err.message : String(err)}`, true);
      } finally {
        setLoadingReport(false);
      }
    },
    [showToast]
  );

  const importNativeFiles = useCallback(
    async (nativeFiles: FileList | File[], options?: { openFirst?: NavPage; addToBatch?: boolean; folder?: string }) => {
      const list = Array.from(nativeFiles);
      if (list.length === 0) return;

      const imported: WorkspaceFile[] = [];
      for (const nf of list) {
        const buf = new Uint8Array(await nf.arrayBuffer());
        const ext = getExtension(nf.name);
        const entry: WorkspaceFile = {
          id: `ws_${crypto.randomUUID()}`,
          name: nf.name,
          extension: ext,
          mimeType: nf.type || mimeTypeForExtension(ext),
          sizeBytes: buf.byteLength,
          lastModifiedMs: nf.lastModified || Date.now(),
          folder: options?.folder ?? '/Local Imports',
          bytes: buf,
          origin: 'UPLOADED',
        };
        await putWorkspaceFile(entry);
        imported.push(entry);
      }

      const all = await getAllWorkspaceFiles();
      setFiles(all);
      await reloadStores();

      if (options?.addToBatch) {
        setBatchQueue((prev) => {
          const existingIds = new Set(prev.map((p) => p.fileId));
          const additions: BatchItemState[] = imported
            .filter((f) => !existingIds.has(f.id) && ALL_SUPPORTED_EXTENSIONS.has(f.extension))
            .map((f) => ({
              id: `batch_${crypto.randomUUID()}`,
              fileId: f.id,
              fileName: f.name,
              extension: f.extension,
              sizeBytes: f.sizeBytes,
              status: 'Queued',
              progress: null,
              done: false,
              success: false,
            }));
          return [...prev, ...additions];
        });
      }

      if (options?.openFirst && imported[0]) {
        await openFileById(imported[0].id, options.openFirst, all);
      }
      showToast(`Imported ${imported.length} file${imported.length === 1 ? '' : 's'} into local workspace.`);
    },
    [openFileById, reloadStores, showToast]
  );

  const loadSampleSet = useCallback(async () => {
    const samples = await generateSampleWorkspaceFiles();
    for (const s of samples) {
      await putWorkspaceFile(s);
    }
    const all = await getAllWorkspaceFiles();
    setFiles(all);
    if (samples[0]) {
      await openFileById(samples[0].id, 'VIEW', all);
    }
    showToast(`Generated ${samples.length} real sample files (JPG with EXIF+GPS, PDF, DOCX, WAV).`);
  }, [openFileById, showToast]);

  const removeWorkspaceEntry = useCallback(
    async (fileId: string) => {
      await deleteWorkspaceFile(fileId);
      if (activeFileId === fileId) {
        setActiveFileId(null);
        setActiveReport(null);
      }
      setSelectedFileIds((prev) => {
        const next = new Set(prev);
        next.delete(fileId);
        return next;
      });
      await reloadStores();
    },
    [activeFileId, reloadStores]
  );

  const requestAdvancedSave = useCallback(
    (source: WorkspaceFile, forcedExt: string | null, onConfirm: (req: AdvancedSaveRequest) => void) => {
      setSaveDialogState({ open: true, sourceFile: source, forcedExt, onConfirm });
    },
    []
  );

  const closeSaveDialog = useCallback(() => {
    setSaveDialogState({ open: false, sourceFile: null, forcedExt: null, onConfirm: null });
  }, []);

  const cancelActiveOperation = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setProgressState(EMPTY_PROGRESS);
    setBatchRunning(false);
    showToast('Operation cancelled.');
  }, [showToast]);

  const handleResult = useCallback(
    async (opLabel: string, source: WorkspaceFile, res: OperationResult) => {
      appendHistory({
        operation: opLabel,
        fileName: source.name,
        fileId: source.id,
        outputFileName: res.outputFileName,
        outputFileId: res.outputFileId,
        success: res.success,
        details: res.message,
        backupId: res.backupId,
      });
      showToast(res.message, !res.success);
      if (res.success && res.outputFileId) {
        const latest = await getAllWorkspaceFiles();
        setFiles(latest);
        await openFileById(res.outputFileId, undefined, latest);
      }
    },
    [appendHistory, openFileById, showToast]
  );

  const launchRemoval = useCallback(
    async (source: WorkspaceFile, req: AdvancedSaveRequest) => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;

      const res = await runRemoveMetadata({
        source,
        request: req,
        existingFiles: filesRef.current,
        settings,
        signal: ctrl.signal,
        onProgress: setProgressState,
        onWorkspaceUpdated: reloadStores,
      });
      setProgressState(EMPTY_PROGRESS);
      await handleResult('Remove Metadata', source, res);
    },
    [handleResult, reloadStores, settings]
  );

  const launchEdit = useCallback(
    async (source: WorkspaceFile, patch: MetadataEditPatch, req: AdvancedSaveRequest) => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;

      const res = await runEditMetadata({
        source,
        patch,
        request: req,
        existingFiles: filesRef.current,
        settings,
        signal: ctrl.signal,
        onProgress: setProgressState,
        onWorkspaceUpdated: reloadStores,
      });
      setProgressState(EMPTY_PROGRESS);
      await handleResult('Edit Metadata', source, res);
    },
    [handleResult, reloadStores, settings]
  );

  const launchCompression = useCallback(
    async (source: WorkspaceFile, options: CompressionOptions, req: AdvancedSaveRequest) => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;

      const res = await runCompression({
        source,
        options,
        request: req,
        existingFiles: filesRef.current,
        settings,
        signal: ctrl.signal,
        onProgress: setProgressState,
        onWorkspaceUpdated: reloadStores,
      });
      setProgressState(EMPTY_PROGRESS);
      await handleResult(`Convert (${options.outputFormat.toUpperCase()})`, source, res);
    },
    [handleResult, reloadStores, settings]
  );

  const addFileIdsToBatch = useCallback((ids: Iterable<string>) => {
    const idSet = new Set(ids);
    const matches = filesRef.current.filter((f) => idSet.has(f.id) && ALL_SUPPORTED_EXTENSIONS.has(f.extension));
    setBatchQueue((prev) => {
      const existing = new Set(prev.map((p) => p.fileId));
      const additions: BatchItemState[] = matches
        .filter((m) => !existing.has(m.id))
        .map((m) => ({
          id: `batch_${crypto.randomUUID()}`,
          fileId: m.id,
          fileName: m.name,
          extension: m.extension,
          sizeBytes: m.sizeBytes,
          status: 'Queued',
          progress: null,
          done: false,
          success: false,
        }));
      return [...prev, ...additions];
    });
  }, []);

  const runBatchClean = useCallback(
    async (targetMode: AdvancedSaveRequest['targetMode'], collisionPolicy: AdvancedSaveRequest['collisionPolicy']) => {
      if (batchRunning || batchQueue.length === 0) return;
      setBatchRunning(true);
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      const concurrency = Math.max(1, Math.min(4, settings.maxBatchConcurrency));
      let nextIdx = 0;

      const worker = async () => {
        while (nextIdx < batchQueue.length && !ctrl.signal.aborted) {
          const idx = nextIdx++;
          const item = batchQueue[idx];
          const source = filesRef.current.find((f) => f.id === item.fileId);
          if (!source) {
            setBatchQueue((prev) =>
              prev.map((p, i) => (i === idx ? { ...p, done: true, success: false, status: 'Source missing' } : p))
            );
            continue;
          }

          setBatchQueue((prev) =>
            prev.map((p, i) => (i === idx ? { ...p, status: 'Processing...', progress: 0.2 } : p))
          );

          const req: AdvancedSaveRequest = {
            sourceFileId: source.id,
            outputFileNameWithoutExt: source.name.replace(/\.[^/.]+$/, ''),
            outputExtension: source.extension,
            appendCleanSuffix: true,
            targetMode,
            collisionPolicy,
            overwriteConfirmed: false,
            triggerDownload: false,
          };

          const res = await runRemoveMetadata({
            source,
            request: req,
            existingFiles: filesRef.current,
            settings,
            signal: ctrl.signal,
            onProgress: (prog) => {
              setBatchQueue((prev) =>
                prev.map((p, i) =>
                  i === idx ? { ...p, status: prog.statusDetail || prog.stage, progress: prog.progressFraction } : p
                )
              );
            },
            onWorkspaceUpdated: reloadStores,
          });

          appendHistory({
            operation: 'Batch Clean',
            fileName: source.name,
            fileId: source.id,
            outputFileName: res.outputFileName,
            outputFileId: res.outputFileId,
            success: res.success,
            details: res.message,
          });

          setBatchQueue((prev) =>
            prev.map((p, i) =>
              i === idx
                ? {
                    ...p,
                    done: true,
                    success: res.success,
                    progress: 1,
                    status: res.success ? 'Verified & Saved' : res.message,
                    outputFileId: res.outputFileId,
                    outputFileName: res.outputFileName,
                  }
                : p
            )
          );
        }
      };

      await Promise.all(Array.from({ length: concurrency }, () => worker()));
      setBatchRunning(false);
      await reloadStores();
      showToast(ctrl.signal.aborted ? 'Batch stopped.' : 'Batch cleaning completed.');
    },
    [appendHistory, batchQueue, batchRunning, reloadStores, settings, showToast]
  );

  const downloadBatchZip = useCallback(async () => {
    const completed = batchQueue.filter((b) => b.success && b.outputFileId);
    if (completed.length === 0) return;
    const zip = new JSZip();
    for (const item of completed) {
      const f = filesRef.current.find((wf) => wf.id === item.outputFileId);
      if (f) zip.file(f.name, f.bytes);
    }
    const zipBytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
    triggerBrowserDownload(zipBytes, `metavault_cleaned_${Date.now()}.zip`, 'application/zip');
    showToast(`Downloaded ${completed.length} cleaned files as ZIP.`);
  }, [batchQueue, showToast]);

  const restoreBackup = useCallback(
    async (backup: BackupRecord) => {
      const existing = filesRef.current.find((f) => f.id === backup.originalFileId);
      const restored: WorkspaceFile = {
        id: existing ? existing.id : backup.originalFileId,
        name: backup.originalFileName,
        extension: getExtension(backup.originalFileName),
        mimeType: backup.mimeType,
        sizeBytes: backup.sizeBytes,
        lastModifiedMs: Date.now(),
        folder: existing?.folder ?? '/Restored',
        bytes: new Uint8Array(backup.bytes),
        origin: 'PROCESSED',
      };
      await putWorkspaceFile(restored);
      const all = await getAllWorkspaceFiles();
      setFiles(all);
      await openFileById(restored.id, 'VIEW', all);
      showToast(`Restored ${backup.originalFileName} from verified SHA-256 backup.`);
    },
    [openFileById, showToast]
  );

  const removeBackup = useCallback(
    async (backupId: string) => {
      await deleteBackupRecord(backupId);
      await reloadStores();
      showToast('Backup removed.');
    },
    [reloadStores, showToast]
  );

  // Global keyboard shortcuts (Ctrl+O, Ctrl+1..8)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      if (key === 'o') {
        e.preventDefault();
        filePickerRef.current?.click();
      } else if (key >= '1' && key <= '8') {
        e.preventDefault();
        const idx = parseInt(key, 10) - 1;
        if (NAV_ITEMS[idx]) setCurrentPage(NAV_ITEMS[idx].id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return {
    settings,
    updateSettings,
    history,
    clearHistory,
    files,
    backups,
    currentPage,
    setCurrentPage,
    activeFile,
    activeReport,
    loadingReport,
    openFileById,
    selectedFileIds,
    setSelectedFileIds,
    batchQueue,
    setBatchQueue,
    batchRunning,
    addFileIdsToBatch,
    runBatchClean,
    downloadBatchZip,
    progressState,
    toast,
    dismissToast: () => setToast(null),
    saveDialogState,
    requestAdvancedSave,
    closeSaveDialog,
    launchRemoval,
    launchEdit,
    launchCompression,
    cancelActiveOperation,
    importNativeFiles,
    loadSampleSet,
    removeWorkspaceEntry,
    restoreBackup,
    removeBackup,
    filePickerRef,
    showToast,
  };
}
