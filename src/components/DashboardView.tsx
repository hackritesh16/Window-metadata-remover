import { FolderOpen, Layers, Plus, Sparkles, Upload } from 'lucide-react';
import { formatBytes, formatTimestamp } from '../core/formatSupport';
import type { BackupRecord, HistoryEntry, NavPage, WorkspaceFile } from '../types/metavault';

interface DashboardViewProps {
  files: WorkspaceFile[];
  history: HistoryEntry[];
  backups: BackupRecord[];
  onOpenPicker: () => void;
  onLoadSamples: () => void;
  onNavigate: (page: NavPage) => void;
  onOpenFile: (fileId: string, page?: NavPage) => void;
  onPickBatchFiles: () => void;
}

export function DashboardView({
  files,
  history,
  backups,
  onOpenPicker,
  onLoadSamples,
  onNavigate,
  onOpenFile,
  onPickBatchFiles,
}: DashboardViewProps) {
  const successCount = history.filter((h) => h.success).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
            Local Metadata & Media Workbench
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Inspect, edit, strip, and convert images, documents, audio, and video locally inside your browser.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onLoadSamples}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium border border-slate-300 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-900/5 dark:hover:bg-white/5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4" />
            <span>Load Sample Files</span>
          </button>
          <button
            type="button"
            onClick={onOpenPicker}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold text-white transition-opacity hover:opacity-90 cursor-pointer whitespace-nowrap"
            style={{ background: 'linear-gradient(135deg, var(--aurora-primary), var(--aurora-secondary))' }}
          >
            <Upload className="w-4 h-4" />
            <span>Inspect Local File</span>
          </button>
        </div>
      </div>

      {/* 3-Column Metrics Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="glass-panel rounded-2xl p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Workspace Files</div>
          <div className="mt-2 font-mono tabular-nums text-3xl font-bold text-slate-900 dark:text-white">
            {files.length}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {formatBytes(files.reduce((acc, f) => acc + f.sizeBytes, 0))} stored in local IndexedDB
          </div>
        </div>

        <div className="glass-panel rounded-2xl p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Operations Completed</div>
          <div className="mt-2 font-mono tabular-nums text-3xl font-bold text-cyan-600 dark:text-cyan-400">
            {history.length}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {successCount} verified successful
          </div>
        </div>

        <div className="glass-panel rounded-2xl p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">SHA-256 Verified Backups</div>
          <div className="mt-2 font-mono tabular-nums text-3xl font-bold text-violet-600 dark:text-violet-400">
            {backups.length}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Zero cloud uploads · Client-side engines
          </div>
        </div>
      </div>

      {/* Quick Workflows */}
      <div className="glass-panel rounded-2xl p-5">
        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
          Quick Workflows
        </h2>
        <div className="mt-3 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={onOpenPicker}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium bg-slate-900 text-white dark:bg-white dark:text-slate-900 hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Open File (Ctrl+O)</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('BROWSER')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium border border-slate-300 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-900/5 dark:hover:bg-white/5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <FolderOpen className="w-4 h-4" />
            <span>Browse Workspace & Folders</span>
          </button>
          <button
            type="button"
            onClick={onPickBatchFiles}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium border border-slate-300 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-900/5 dark:hover:bg-white/5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Layers className="w-4 h-4" />
            <span>Queue Batch Files</span>
          </button>
        </div>
      </div>

      {/* Recent Operations Table */}
      <div className="glass-panel rounded-2xl p-5">
        <div className="flex items-center justify-between gap-4 mb-4">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Recent Operations
          </h2>
          {history.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('SETTINGS')}
              className="text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:underline cursor-pointer"
            >
              View full log
            </button>
          )}
        </div>

        {history.length === 0 ? (
          <div className="py-10 text-center space-y-3">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              No operations recorded yet. Open a JPEG, PNG, WebP, PDF, DOCX/XLSX/PPTX, MP3/WAV/FLAC, or MP4/MOV file—or load the built-in sample set to inspect real embedded metadata.
            </p>
            <button
              type="button"
              onClick={onLoadSamples}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium border border-slate-300 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-900/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
            >
              Generate Sample Files (JPG, PDF, DOCX, WAV)
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-200/70 dark:divide-white/10">
            {history.slice(0, 12).map((entry) => {
              const targetId = entry.outputFileId ?? entry.fileId;
              const existsInWorkspace = files.some((f) => f.id === targetId);
              return (
                <div key={entry.id} className="py-3 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      <span>{entry.operation}</span>
                      <span aria-hidden="true" className="text-slate-400">·</span>
                      <span className="truncate">{entry.outputFileName ?? entry.fileName}</span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono tabular-nums">{formatTimestamp(entry.timestampMs)}</span>
                      <span aria-hidden="true">·</span>
                      <span className={entry.success ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                        {entry.success ? 'Verified' : 'Attention'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate max-w-xl">{entry.details}</span>
                    </div>
                  </div>
                  {existsInWorkspace && (
                    <button
                      type="button"
                      onClick={() => onOpenFile(targetId, 'VIEW')}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:bg-cyan-500/10 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                    >
                      Inspect
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
