import { Eraser, ShieldCheck } from 'lucide-react';
import { formatBytes } from '../core/formatSupport';
import type { AdvancedSaveRequest, FileMetadataReport, WorkspaceFile } from '../types/metavault';

interface RemoveMetadataViewProps {
  activeFile: WorkspaceFile | null;
  report: FileMetadataReport | null;
  onRequestSave: (
    source: WorkspaceFile,
    forcedExt: string,
    onConfirm: (req: AdvancedSaveRequest) => void
  ) => void;
  onLaunchRemoval: (source: WorkspaceFile, req: AdvancedSaveRequest) => void;
}

export function RemoveMetadataView({
  activeFile,
  report,
  onRequestSave,
  onLaunchRemoval,
}: RemoveMetadataViewProps) {
  if (!activeFile || !report) {
    return (
      <div className="glass-panel rounded-2xl p-8 text-sm text-slate-500 dark:text-slate-400">
        Select a supported file (JPG, PNG, WebP, PDF, DOCX/XLSX/PPTX, MP3/WAV/FLAC, MP4/MOV) to strip embedded metadata.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="glass-panel rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
              Remove Metadata — {report.fileName}
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              <span>Engine: {report.category} (.{report.extension.toUpperCase()})</span>
              <span aria-hidden="true">·</span>
              <span>{formatBytes(report.sizeBytes)}</span>
              <span aria-hidden="true">·</span>
              <span className="text-cyan-600 dark:text-cyan-400 font-medium">
                {report.removableFieldCount} removable metadata fields detected
              </span>
            </div>
          </div>

          <button
            type="button"
            disabled={report.category === 'UNSUPPORTED'}
            onClick={() =>
              onRequestSave(activeFile, activeFile.extension, (req) => {
                onLaunchRemoval(activeFile, req);
              })
            }
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white disabled:opacity-40 cursor-pointer whitespace-nowrap"
            style={{ background: 'linear-gradient(135deg, var(--aurora-primary), var(--aurora-secondary))' }}
          >
            <Eraser className="w-4 h-4" />
            <span>Clean Metadata & Save...</span>
          </button>
        </div>

        <div className="pt-3 border-t border-slate-200/70 dark:border-white/10 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
          <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
          <span>
            Output integrity is verified after stripping; Overwrite Original creates a SHA-256 verified backup first.
          </span>
        </div>
      </div>

      {report.unremovableNotes.length > 0 && (
        <div className="glass-panel rounded-2xl p-5 space-y-2">
          <h2 className="font-display text-sm font-semibold text-violet-600 dark:text-violet-400">
            Structural & Non-Removable Data Report
          </h2>
          <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-disc list-inside">
            {report.unremovableNotes.map((note, idx) => (
              <li key={idx}>{note}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
