import { useEffect, useState } from 'react';
import { getStem } from '../core/formatSupport';
import { isOverwriteAllowed } from '../engine/saveService';
import type {
  AdvancedSaveRequest,
  AppSettings,
  CollisionPolicy,
  SaveTargetMode,
  WorkspaceFile,
} from '../types/metavault';

interface AdvancedSaveModalProps {
  open: boolean;
  sourceFile: WorkspaceFile | null;
  forcedExt: string | null;
  settings: AppSettings;
  onDismiss: () => void;
  onConfirm: (req: AdvancedSaveRequest) => void;
}

export function AdvancedSaveModal({
  open,
  sourceFile,
  forcedExt,
  settings,
  onDismiss,
  onConfirm,
}: AdvancedSaveModalProps) {
  const [stem, setStem] = useState('');
  const [ext, setExt] = useState('');
  const [appendClean, setAppendClean] = useState(settings.defaultCleanSuffix);
  const [targetMode, setTargetMode] = useState<SaveTargetMode>('DOWNLOAD_AND_WORKSPACE');
  const [collision, setCollision] = useState<CollisionPolicy>('RENAME');
  const [overwriteConfirmed, setOverwriteConfirmed] = useState(false);

  useEffect(() => {
    if (!sourceFile) return;
    setStem(getStem(sourceFile.name));
    setExt((forcedExt ?? sourceFile.extension).toLowerCase());
    setAppendClean(settings.defaultCleanSuffix);
    setTargetMode('DOWNLOAD_AND_WORKSPACE');
    setCollision('RENAME');
    setOverwriteConfirmed(false);
  }, [forcedExt, settings.defaultCleanSuffix, sourceFile]);

  if (!open || !sourceFile) return null;

  const allowOverwrite = isOverwriteAllowed(sourceFile, settings);
  const canConfirm = targetMode !== 'OVERWRITE_ORIGINAL' || overwriteConfirmed;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="advanced-save-title"
    >
      <div className="glass-panel w-full max-w-xl rounded-2xl p-6 space-y-5 shadow-2xl">
        <div>
          <h2 id="advanced-save-title" className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
            Advanced Save — {sourceFile.name}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Configure output filename, destination mode, collision policy, and SHA-256 backup protection.
          </p>
        </div>

        <div className="space-y-3">
          <div className="flex items-end gap-3">
            <div className="flex-1">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Output Filename
              </label>
              <input
                type="text"
                value={stem}
                onChange={(e) => setStem(e.target.value)}
                className="w-full px-3 py-2 rounded-xl text-sm bg-white/75 dark:bg-slate-900/60 border border-slate-300/80 dark:border-white/15 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="px-3 py-2 rounded-xl text-sm font-mono bg-slate-900/5 dark:bg-white/5 border border-slate-300/60 dark:border-white/10 text-slate-700 dark:text-slate-200">
              .{ext.toUpperCase()}
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={appendClean}
              onChange={(e) => setAppendClean(e.target.checked)}
              className="w-4 h-4 accent-cyan-500"
            />
            <span>Append _clean suffix</span>
          </label>
        </div>

        <div className="space-y-2 pt-3 border-t border-slate-200/70 dark:border-white/10">
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">Destination Mode</div>

          <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
            <input
              type="radio"
              name="saveTarget"
              checked={targetMode === 'DOWNLOAD_AND_WORKSPACE'}
              onChange={() => setTargetMode('DOWNLOAD_AND_WORKSPACE')}
              className="accent-cyan-500"
            />
            <span>Save to Workspace & Download File</span>
          </label>

          <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
            <input
              type="radio"
              name="saveTarget"
              checked={targetMode === 'WORKSPACE_LIBRARY'}
              onChange={() => setTargetMode('WORKSPACE_LIBRARY')}
              className="accent-cyan-500"
            />
            <span>Save to MetaVault Cleaned Library Only</span>
          </label>

          <label
            className={`flex items-center gap-2.5 text-sm ${
              allowOverwrite ? 'text-slate-700 dark:text-slate-200 cursor-pointer' : 'text-slate-400 cursor-not-allowed'
            }`}
          >
            <input
              type="radio"
              name="saveTarget"
              disabled={!allowOverwrite}
              checked={targetMode === 'OVERWRITE_ORIGINAL'}
              onChange={() => allowOverwrite && setTargetMode('OVERWRITE_ORIGINAL')}
              className="accent-cyan-500"
            />
            <span>
              {allowOverwrite
                ? 'Overwrite Original (SHA-256 verified backup + rollback)'
                : `Overwrite Original disabled (> ${settings.largeFileThresholdMb} MB)`}
            </span>
          </label>

          {targetMode === 'OVERWRITE_ORIGINAL' && (
            <label className="flex items-center gap-2 text-xs text-amber-600 dark:text-amber-400 pl-6 pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={overwriteConfirmed}
                onChange={(e) => setOverwriteConfirmed(e.target.checked)}
                className="w-4 h-4 accent-amber-500"
              />
              <span>I confirm overwriting the original after a verified SHA-256 backup is stored.</span>
            </label>
          )}
        </div>

        {targetMode !== 'OVERWRITE_ORIGINAL' && (
          <div className="space-y-2 pt-3 border-t border-slate-200/70 dark:border-white/10">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              If Destination Exists in Workspace
            </div>
            <div className="flex items-center gap-5">
              {(['RENAME', 'OVERWRITE', 'SKIP'] as CollisionPolicy[]).map((p) => (
                <label key={p} className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="radio"
                    name="collisionPolicy"
                    checked={collision === p}
                    onChange={() => setCollision(p)}
                    className="accent-cyan-500"
                  />
                  <span>{p}</span>
                </label>
              ))}
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onDismiss}
            className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-900/5 dark:hover:bg-white/5 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!canConfirm}
            onClick={() =>
              onConfirm({
                sourceFileId: sourceFile.id,
                outputFileNameWithoutExt: stem,
                outputExtension: ext,
                appendCleanSuffix: appendClean,
                targetMode,
                collisionPolicy: collision,
                overwriteConfirmed,
                triggerDownload: targetMode === 'DOWNLOAD_AND_WORKSPACE',
              })
            }
            className="px-5 py-2 rounded-xl text-sm font-semibold text-white disabled:opacity-40 cursor-pointer"
            style={{ background: 'linear-gradient(135deg, var(--aurora-primary), var(--aurora-secondary))' }}
          >
            Save & Verify
          </button>
        </div>
      </div>
    </div>
  );
}
