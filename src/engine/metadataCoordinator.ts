import { categorizeExtension } from '../core/formatSupport';
import type {
  AdvancedSaveRequest,
  AppSettings,
  CompressionOptions,
  MetadataEditPatch,
  OperationResult,
  ProcessingProgressState,
  WorkspaceFile,
} from '../types/metavault';
import { applyAudioEdits, removeAudioMetadata } from './audioEngine';
import { convertOrCompressMedia } from './conversionEngine';
import { applyJpegExifEdits, stripImageMetadataLossless } from './imageEngine';
import { applyOfficeEdits, removeOfficeMetadata } from './officeEngine';
import { applyPdfEdits, removePdfMetadata } from './pdfEngine';
import { commitProcessedOutput } from './saveService';
import { verifyFileIntegrity } from './verificationEngine';
import { stripVideoMetadataLossless } from './videoEngine';

export async function runRemoveMetadata(params: {
  source: WorkspaceFile;
  request: AdvancedSaveRequest;
  existingFiles: WorkspaceFile[];
  settings: AppSettings;
  signal: AbortSignal;
  onProgress: (state: ProcessingProgressState) => void;
  onWorkspaceUpdated: () => Promise<void>;
}): Promise<OperationResult> {
  const { source, request, existingFiles, settings, signal, onProgress, onWorkspaceUpdated } = params;
  const startMs = Date.now();
  const isLarge = source.sizeBytes > settings.largeFileThresholdMb * 1024 * 1024;
  const category = categorizeExtension(source.extension);

  const emit = (
    stage: ProcessingProgressState['stage'],
    progressFraction: number | null,
    currentOutputSizeBytes: number,
    estimatedRemainingMs: number | null,
    statusDetail: string
  ) => {
    onProgress({
      active: true,
      jobTitle: 'Removing Metadata',
      fileName: source.name,
      stage,
      progressFraction,
      originalSizeBytes: source.sizeBytes,
      currentOutputSizeBytes,
      elapsedMs: Date.now() - startMs,
      estimatedRemainingMs,
      statusDetail,
      isLargeFileWindow: isLarge,
    });
  };

  try {
    emit('READING', null, 0, null, `Inspecting ${category} container structure...`);
    if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');

    emit('PROCESSING', null, 0, null, `Stripping metadata from .${source.extension.toUpperCase()} locally...`);
    let outBytes: Uint8Array;
    let unremovableNotes: string[] = [];

    if (category === 'IMAGE') {
      const res = stripImageMetadataLossless(source.bytes, source.extension);
      outBytes = res.bytes;
      unremovableNotes = res.notes;
    } else if (category === 'PDF') {
      const res = await removePdfMetadata(source.bytes);
      outBytes = res.bytes;
      unremovableNotes = res.notes;
    } else if (category === 'OFFICE') {
      const res = await removeOfficeMetadata(source.bytes);
      outBytes = res.bytes;
      unremovableNotes = res.notes;
    } else if (category === 'AUDIO') {
      const res = removeAudioMetadata(source.bytes, source.extension);
      outBytes = res.bytes;
      unremovableNotes = res.notes;
    } else if (category === 'VIDEO') {
      const res = stripVideoMetadataLossless(source.bytes, source.extension);
      outBytes = res.bytes;
      unremovableNotes = res.notes;
    } else {
      throw new Error(`Unsupported format: .${source.extension}`);
    }

    if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
    emit('VERIFYING', 0.9, outBytes.byteLength, null, 'Verifying structural integrity...');
    const ok = await verifyFileIntegrity(outBytes, request.outputExtension);
    if (!ok) throw new Error('Cleaned output failed structural verification.');

    emit('SAVING', 0.98, outBytes.byteLength, 0, 'Committing output & backup checks...');
    return await commitProcessedOutput({
      source,
      processedBytes: outBytes,
      request,
      existingFiles,
      settings,
      unremovableNotes,
      onWorkspaceUpdated,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { success: false, message: 'Operation cancelled by user.', unremovableReport: [], verificationPassed: false };
    }
    return {
      success: false,
      message: err instanceof Error ? err.message : 'Metadata removal failed.',
      unremovableReport: [],
      verificationPassed: false,
    };
  }
}

export async function runEditMetadata(params: {
  source: WorkspaceFile;
  patch: MetadataEditPatch;
  request: AdvancedSaveRequest;
  existingFiles: WorkspaceFile[];
  settings: AppSettings;
  signal: AbortSignal;
  onProgress: (state: ProcessingProgressState) => void;
  onWorkspaceUpdated: () => Promise<void>;
}): Promise<OperationResult> {
  const { source, patch, request, existingFiles, settings, signal, onProgress, onWorkspaceUpdated } = params;
  const startMs = Date.now();
  const isLarge = source.sizeBytes > settings.largeFileThresholdMb * 1024 * 1024;
  const category = categorizeExtension(source.extension);

  try {
    onProgress({
      active: true,
      jobTitle: 'Applying Metadata Edits',
      fileName: source.name,
      stage: 'PROCESSING',
      progressFraction: null,
      originalSizeBytes: source.sizeBytes,
      currentOutputSizeBytes: 0,
      elapsedMs: Date.now() - startMs,
      estimatedRemainingMs: null,
      statusDetail: 'Writing updated metadata fields...',
      isLargeFileWindow: isLarge,
    });

    if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
    let outBytes: Uint8Array;

    if (category === 'IMAGE') {
      outBytes = await applyJpegExifEdits(source.bytes, patch);
    } else if (category === 'PDF') {
      outBytes = await applyPdfEdits(source.bytes, patch);
    } else if (category === 'OFFICE') {
      outBytes = await applyOfficeEdits(source.bytes, patch);
    } else if (category === 'AUDIO') {
      outBytes = applyAudioEdits(source.bytes, source.extension, patch);
    } else {
      throw new Error(`Direct tag editing is not supported for .${source.extension.toUpperCase()} files.`);
    }

    if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
    onProgress({
      active: true,
      jobTitle: 'Verifying Output',
      fileName: source.name,
      stage: 'VERIFYING',
      progressFraction: 0.94,
      originalSizeBytes: source.sizeBytes,
      currentOutputSizeBytes: outBytes.byteLength,
      elapsedMs: Date.now() - startMs,
      estimatedRemainingMs: null,
      statusDetail: 'Checking file structure...',
      isLargeFileWindow: isLarge,
    });

    return await commitProcessedOutput({
      source,
      processedBytes: outBytes,
      request,
      existingFiles,
      settings,
      onWorkspaceUpdated,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { success: false, message: 'Edit cancelled.', unremovableReport: [], verificationPassed: false };
    }
    return {
      success: false,
      message: err instanceof Error ? err.message : 'Failed to apply metadata edits.',
      unremovableReport: [],
      verificationPassed: false,
    };
  }
}

export async function runCompression(params: {
  source: WorkspaceFile;
  options: CompressionOptions;
  request: AdvancedSaveRequest;
  existingFiles: WorkspaceFile[];
  settings: AppSettings;
  signal: AbortSignal;
  onProgress: (state: ProcessingProgressState) => void;
  onWorkspaceUpdated: () => Promise<void>;
}): Promise<OperationResult> {
  const { source, options, request, existingFiles, settings, signal, onProgress, onWorkspaceUpdated } = params;
  const startMs = Date.now();
  const category = categorizeExtension(source.extension);
  const isLarge = source.sizeBytes > settings.largeFileThresholdMb * 1024 * 1024 || category === 'VIDEO';

  try {
    const outBytes = await convertOrCompressMedia(
      source.bytes,
      source.extension,
      category,
      options,
      signal,
      (frac, outSize, detail) => {
        const elapsed = Date.now() - startMs;
        const eta = frac != null && frac > 0.05 ? Math.max(0, Math.round((elapsed / frac) * (1 - frac))) : null;
        onProgress({
          active: true,
          jobTitle: `Converting to ${options.outputFormat.toUpperCase()}`,
          fileName: source.name,
          stage: 'PROCESSING',
          progressFraction: frac,
          originalSizeBytes: source.sizeBytes,
          currentOutputSizeBytes: outSize,
          elapsedMs: elapsed,
          estimatedRemainingMs: eta,
          statusDetail: detail,
          isLargeFileWindow: isLarge,
        });
      }
    );

    onProgress({
      active: true,
      jobTitle: `Verifying ${options.outputFormat.toUpperCase()}`,
      fileName: source.name,
      stage: 'VERIFYING',
      progressFraction: 0.96,
      originalSizeBytes: source.sizeBytes,
      currentOutputSizeBytes: outBytes.byteLength,
      elapsedMs: Date.now() - startMs,
      estimatedRemainingMs: 0,
      statusDetail: 'Validating output integrity...',
      isLargeFileWindow: isLarge,
    });

    return await commitProcessedOutput({
      source,
      processedBytes: outBytes,
      request: { ...request, outputExtension: options.outputFormat },
      existingFiles,
      settings,
      unremovableNotes: options.stripMetadata
        ? ['Canvas/audio re-encoding naturally strips all EXIF, GPS, XMP, and IPTC metadata.']
        : [],
      onWorkspaceUpdated,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { success: false, message: 'Conversion cancelled.', unremovableReport: [], verificationPassed: false };
    }
    return {
      success: false,
      message: err instanceof Error ? err.message : 'Compression/conversion failed.',
      unremovableReport: [],
      verificationPassed: false,
    };
  }
}
