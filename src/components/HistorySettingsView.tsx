import { RotateCcw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { formatBytes, formatTimestamp } from '../core/formatSupport';
import { AURORA_PALETTES, type AppSettings, type BackupRecord, type HistoryEntry } from '../types/metavault';

interface HistorySettingsViewProps {
  settings: AppSettings;
  history: HistoryEntry[];
  backups: BackupRecord[];
  onUpdateSettings: (next: AppSettings) => void;
  onClearHistory: () => void;
  onRestoreBackup: (backup: BackupRecord) => void;
  onDeleteBackup: (id: string) => void;
  onShowToast: (msg: string) => void;
}

export function HistorySettingsView({
  settings,
  history,
  backups,
  onUpdateSettings,
  onClearHistory,
  onRestoreBackup,
  onDeleteBackup,
  onShowToast,
}: HistorySettingsViewProps) {
  const [thresholdMb, setThresholdMb] = useState(String(settings.largeFileThresholdMb));
  const [concurrency, setConcurrency] = useState(String(settings.maxBatchConcurrency));

  return (
    <div className="space-y-5">
      <div className="glass-panel rounded-2xl p-6 space-y-4">
        <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
          Appearance & Aurora Theme
        </h2>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onUpdateSettings({ ...settings, darkMode: !settings.darkMode })}
              className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                settings.darkMode
                  ? 'bg-slate-900 text-white border border-white/15'
                  : 'bg-white text-slate-900 border border-slate-300'
              }`}
            >
              {settings.darkMode ? 'Dark Glass Mode (Active)' : 'Light Glass Mode (Active)'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {AURORA_PALETTES.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onUpdateSettings({ ...settings, palette: p.id })}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer transition-colors ${
                  settings.palette === p.id
                    ? 'bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 border border-cyan-500/40'
                    : 'border border-slate-300 dark:border-white/15 text-slate-600 dark:text-slate-300 hover:bg-slate-900/5 dark:hover:bg-white/5'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="glass-panel rounded-2xl p-6 space-y-4">
        <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
          Processing & Safety Rules
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Large File Studio Threshold (MB)
            </label>
            <input
              type="number"
              min={1}
              value={thresholdMb}
              onChange={(e) => setThresholdMb(e.target.value)}
              className="w-full px-3 py-2 rounded-xl text-sm font-mono tabular-nums bg-white/75 dark:bg-slate-900/60 border border-slate-300/80 dark:border-white/15 text-slate-900 dark:text-slate-100"
            />
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Files above this size trigger the Processing Studio modal and disable direct Overwrite Original.
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Max Batch Concurrency (1–4)
            </label>
            <input
              type="number"
              min={1}
              max={4}
              value={concurrency}
              onChange={(e) => setConcurrency(e.target.value)}
              className="w-full px-3 py-2 rounded-xl text-sm font-mono tabular-nums bg-white/75 dark:bg-slate-900/60 border border-slate-300/80 dark:border-white/15 text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-6 pt-1">
          <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.autoVerifyOutput}
              onChange={(e) => onUpdateSettings({ ...settings, autoVerifyOutput: e.target.checked })}
              className="w-4 h-4 accent-cyan-500"
            />
            <span>Auto-verify output structural integrity after every operation</span>
          </label>

          <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.defaultCleanSuffix}
              onChange={(e) => onUpdateSettings({ ...settings, defaultCleanSuffix: e.target.checked })}
              className="w-4 h-4 accent-cyan-500"
            />
            <span>Append _clean suffix by default</span>
          </label>
        </div>

        <button
          type="button"
          onClick={() => {
            const parsedThresh = Math.max(1, parseInt(thresholdMb, 10) || 149);
            const parsedConc = Math.max(1, Math.min(4, parseInt(concurrency, 10) || 2));
            onUpdateSettings({
              ...settings,
              largeFileThresholdMb: parsedThresh,
              maxBatchConcurrency: parsedConc,
            });
            onShowToast('Processing settings saved.');
          }}
          className="px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer"
          style={{ background: 'linear-gradient(135deg, var(--aurora-primary), var(--aurora-secondary))' }}
        >
          Save Preferences
        </button>
      </div>

      {/* Verified Backup Store */}
      <div className="glass-panel rounded-2xl p-6 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            SHA-256 Verified Backup Store ({backups.length})
          </h2>
        </div>

        {backups.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            No backups stored yet. Verified backups are created automatically whenever you choose Overwrite Original.
          </p>
        ) : (
          <div className="divide-y divide-slate-200/70 dark:divide-white/10">
            {backups.map((bak) => (
              <div key={bak.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                    {bak.originalFileName}
                  </div>
                  <div className="font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
                    {formatBytes(bak.sizeBytes)} · {formatTimestamp(bak.createdAtMs)} · SHA-256: {bak.sha256Hex.slice(0, 16)}...
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onRestoreBackup(bak)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-medium text-cyan-600 dark:text-cyan-400 hover:bg-cyan-500/10 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Restore</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteBackup(bak.id)}
                    aria-label={`Delete backup for ${bak.originalFileName}`}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Full History */}
      <div className="glass-panel rounded-2xl p-6 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            Operation History ({history.length})
          </h2>
          {history.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
            >
              Clear History
            </button>
          )}
        </div>

        {history.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">No operations logged yet.</p>
        ) : (
          <div className="divide-y divide-slate-200/70 dark:divide-white/10 max-h-80 overflow-auto">
            {history.map((h) => (
              <div key={h.id} className="py-2.5 text-xs flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                    {h.operation} · {h.fileName}
                  </div>
                  <div className="text-slate-500 dark:text-slate-400 truncate">{h.details}</div>
                </div>
                <div className="font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                  {formatTimestamp(h.timestampMs)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
