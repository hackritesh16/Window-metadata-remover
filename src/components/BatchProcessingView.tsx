import { Download, Layers, Plus, Trash2, XCircle } from 'lucide-react';
import { useState } from 'react';
import { formatBytes } from '../core/formatSupport';
import type { BatchItemState, CollisionPolicy, NavPage, SaveTargetMode, WorkspaceFile } from '../types/metavault';

interface BatchProcessingViewProps {
  queue: BatchItemState[];
  workspaceFiles: WorkspaceFile[];
  batchRunning: boolean;
  onAddWorkspaceFiles: (ids: string[]) => void;
  onImportForBatch: (files: FileList | File[]) => void;
  onClearQueue: () => void;
  onRemoveItem: (id: string) => void;
  onRunBatch: (targetMode: SaveTargetMode, collision: CollisionPolicy) => void;
  onCancelBatch: () => void;
  onDownloadZip: () => void;
  onInspectOutput: (fileId: string, page?: NavPage) => void;
}

export function BatchProcessingView({
  queue,
  workspaceFiles,
  batchRunning,
  onAddWorkspaceFiles,
  onImportForBatch,
  onClearQueue,
  onRemoveItem,
  onRunBatch,
  onCancelBatch,
  onDownloadZip,
  onInspectOutput,
}: BatchProcessingViewProps) {
  const [targetMode, setTargetMode] = useState<SaveTargetMode>('WORKSPACE_LIBRARY');
  const [collision, setCollision] = useState<CollisionPolicy>('RENAME');

  const completedSuccessCount = queue.filter((q) => q.success && q.outputFileId).length;

  return (
    <div className="space-y-4 h-full flex flex-col">
      <div className="glass-panel rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
              Batch Metadata Cleaning
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Queue multiple local files, strip metadata concurrently, verify outputs, and export as a single ZIP archive.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border border-slate-300 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-900/5 dark:hover:bg-white/5 cursor-pointer whitespace-nowrap">
              <Plus className="w-3.5 h-3.5" />
              <span>Add Local Files</span>
              <input
                type="file"
                multiple
                disabled={batchRunning}
                className="hidden"
                onChange={(e) => {
                  if (e.target.files) onImportForBatch(e.target.files);
                  e.target.value = '';
                }}
              />
            </label>

            {workspaceFiles.length > 0 && (
              <button
                type="button"
                disabled={batchRunning}
                onClick={() => onAddWorkspaceFiles(workspaceFiles.map((f) => f.id))}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border border-slate-300 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-900/5 dark:hover:bg-white/5 disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Add All Workspace ({workspaceFiles.length})</span>
              </button>
            )}

            <button
              type="button"
              disabled={batchRunning || queue.length === 0}
              onClick={onClearQueue}
              className="px-3 py-2 rounded-xl text-xs font-medium border border-slate-300 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-900/5 dark:hover:bg-white/5 disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              Clear Queue
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-200/70 dark:border-white/10">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <div className="flex items-center gap-2">
              <span className="text-slate-500 dark:text-slate-400">Destination:</span>
              <button
                type="button"
                onClick={() => setTargetMode('WORKSPACE_LIBRARY')}
                className={`px-3 py-1.5 rounded-lg font-medium cursor-pointer ${
                  targetMode === 'WORKSPACE_LIBRARY'
                    ? 'bg-cyan-500/20 text-cyan-700 dark:text-cyan-300'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-900/5 dark:hover:bg-white/5'
                }`}
              >
                Cleaned Library
              </button>
              <button
                type="button"
                onClick={() => setTargetMode('DOWNLOAD_AND_WORKSPACE')}
                className={`px-3 py-1.5 rounded-lg font-medium cursor-pointer ${
                  targetMode === 'DOWNLOAD_AND_WORKSPACE'
                    ? 'bg-cyan-500/20 text-cyan-700 dark:text-cyan-300'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-900/5 dark:hover:bg-white/5'
                }`}
              >
                Save & Download Each
              </button>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-slate-500 dark:text-slate-400">Collision:</span>
              {(['RENAME', 'OVERWRITE', 'SKIP'] as CollisionPolicy[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setCollision(p)}
                  className={`px-2.5 py-1 rounded-lg font-medium cursor-pointer ${
                    collision === p
                      ? 'bg-violet-500/20 text-violet-700 dark:text-violet-300'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-900/5 dark:hover:bg-white/5'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {completedSuccessCount > 0 && !batchRunning && (
              <button
                type="button"
                onClick={onDownloadZip}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-500 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Cleaned ZIP ({completedSuccessCount})</span>
              </button>
            )}

            {batchRunning ? (
              <button
                type="button"
                onClick={onCancelBatch}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-rose-600 text-white hover:bg-rose-500 cursor-pointer whitespace-nowrap"
              >
                <XCircle className="w-3.5 h-3.5" />
                <span>Cancel Batch</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={queue.length === 0}
                onClick={() => onRunBatch(targetMode, collision)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-white disabled:opacity-40 cursor-pointer whitespace-nowrap"
                style={{ background: 'linear-gradient(135deg, var(--aurora-primary), var(--aurora-secondary))' }}
              >
                Clean All ({queue.length})
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="glass-panel rounded-2xl p-4 flex-1 min-h-[280px] overflow-auto">
        {queue.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
            Batch queue is empty. Add files directly or select multiple files in File Browser.
          </div>
        ) : (
          <div className="divide-y divide-slate-200/70 dark:divide-white/10">
            {queue.map((item) => (
              <div key={item.id} className="py-3 px-2 space-y-2">
                <div className="flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {item.fileName}
                    </div>
                    <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {item.extension.toUpperCase()} · {formatBytes(item.sizeBytes)} ·{' '}
                      <span
                        className={
                          item.done
                            ? item.success
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                            : 'text-cyan-600 dark:text-cyan-400'
                        }
                      >
                        {item.status}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {item.success && item.outputFileId && (
                      <button
                        type="button"
                        onClick={() => onInspectOutput(item.outputFileId!, 'VIEW')}
                        className="px-2.5 py-1 rounded-lg text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:bg-cyan-500/10 cursor-pointer"
                      >
                        Inspect Output
                      </button>
                    )}
                    {!batchRunning && (
                      <button
                        type="button"
                        onClick={() => onRemoveItem(item.id)}
                        aria-label={`Remove ${item.fileName} from queue`}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {!item.done && item.status !== 'Queued' && (
                  <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-cyan-500 transition-all"
                      style={{ width: `${Math.round((item.progress ?? 0.4) * 100)}%` }}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
