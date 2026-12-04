import { AlertTriangle, Lock } from 'lucide-react';
import { formatBytes, formatDurationMs } from '../core/formatSupport';
import { STAGE_LABELS, type ProcessingProgressState, type ProcessingStage } from '../types/metavault';

interface ProcessingStudioModalProps {
  state: ProcessingProgressState;
  onCancel: () => void;
}

const STAGES: ProcessingStage[] = ['READING', 'PROCESSING', 'VERIFYING', 'SAVING'];

export function ProcessingStudioModal({ state, onCancel }: ProcessingStudioModalProps) {
  if (!state.active) return null;

  const pct = state.progressFraction != null ? Math.round(state.progressFraction * 100) : null;
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = pct != null ? circumference * (1 - pct / 100) : circumference * 0.72;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="processing-studio-title"
    >
      <div className="glass-panel w-full max-w-lg rounded-2xl p-6 space-y-5 shadow-2xl">
        <div className="flex items-center justify-between gap-3">
          <h2 id="processing-studio-title" className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
            {state.jobTitle}
          </h2>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400 shrink-0">
            <Lock className="w-3.5 h-3.5" />
            <span>Running Locally</span>
          </span>
        </div>

        <div className="flex flex-col items-center py-2">
          <div className="relative w-32 h-32 flex items-center justify-center">
            <svg className={`w-32 h-32 -rotate-90 ${pct == null ? 'animate-spin' : ''}`} viewBox="0 0 120 120">
              <circle
                cx="60"
                cy="60"
                r={radius}
                fill="none"
                stroke="currentColor"
                strokeWidth="8"
                className="text-slate-200 dark:text-white/10"
              />
              <circle
                cx="60"
                cy="60"
                r={radius}
                fill="none"
                stroke="url(#auroraRingGrad)"
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
              />
              <defs>
                <linearGradient id="auroraRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="var(--aurora-primary)" />
                  <stop offset="100%" stopColor="var(--aurora-secondary)" />
                </linearGradient>
              </defs>
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-mono tabular-nums text-xl font-bold text-slate-900 dark:text-white">
                {pct != null ? `${pct}%` : 'Working'}
              </span>
            </div>
          </div>

          <div className="mt-3 text-sm font-medium text-slate-900 dark:text-slate-100 truncate max-w-full">
            {state.fileName}
          </div>
          <div className="text-xs font-medium text-cyan-600 dark:text-cyan-400 mt-0.5">
            {STAGE_LABELS[state.stage]}
          </div>
          {state.statusDetail && (
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 text-center">
              {state.statusDetail}
            </div>
          )}
        </div>

        {/* Stage Step Indicators */}
        <div className="grid grid-cols-4 gap-2 text-center text-[11px] font-medium">
          {STAGES.map((st) => {
            const active = st === state.stage;
            return (
              <div
                key={st}
                className={`py-1.5 rounded-lg border ${
                  active
                    ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                    : 'border-slate-200/70 dark:border-white/10 text-slate-400'
                }`}
              >
                {st.charAt(0) + st.slice(1).toLowerCase()}
              </div>
            );
          })}
        </div>

        {/* Real Telemetry Metrics */}
        <div className="pt-3 border-t border-slate-200/70 dark:border-white/10 space-y-1.5 text-xs">
          <div className="flex justify-between">
            <span className="text-slate-500 dark:text-slate-400">Original Size</span>
            <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {formatBytes(state.originalSizeBytes)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500 dark:text-slate-400">Live Output Size</span>
            <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {formatBytes(state.currentOutputSizeBytes)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500 dark:text-slate-400">Elapsed Time</span>
            <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {formatDurationMs(state.elapsedMs)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500 dark:text-slate-400">Estimated Remaining</span>
            <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {state.estimatedRemainingMs != null
                ? formatDurationMs(state.estimatedRemainingMs)
                : 'Calculating / Indeterminate'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2.5 p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-800 dark:text-amber-300">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>Do not close this tab while local processing and verification are underway.</span>
        </div>

        <button
          type="button"
          onClick={onCancel}
          className="w-full py-2.5 rounded-xl text-sm font-semibold bg-rose-600 text-white hover:bg-rose-500 transition-colors cursor-pointer"
        >
          Cancel Operation
        </button>
      </div>
    </div>
  );
}
