import {
  Clock,
  Eraser,
  Eye,
  FileSliders,
  FolderOpen,
  Layers,
  LayoutDashboard,
  Minimize2,
  Shield,
} from 'lucide-react';
import { formatBytes } from '../core/formatSupport';
import { NAV_ITEMS, type NavPage, type WorkspaceFile } from '../types/metavault';

interface SidebarProps {
  currentPage: NavPage;
  onSelectPage: (page: NavPage) => void;
  activeFile: WorkspaceFile | null;
  batchCount: number;
}

const ICONS: Record<NavPage, typeof LayoutDashboard> = {
  DASHBOARD: LayoutDashboard,
  BROWSER: FolderOpen,
  VIEW: Eye,
  EDIT: FileSliders,
  REMOVE: Eraser,
  COMPRESS: Minimize2,
  BATCH: Layers,
  SETTINGS: Clock,
};

export function Sidebar({ currentPage, onSelectPage, activeFile, batchCount }: SidebarProps) {
  return (
    <aside className="glass-panel w-64 shrink-0 rounded-2xl p-4 flex flex-col justify-between h-full">
      <div>
        <div className="flex items-center gap-3 px-2 pt-1 pb-5 border-b border-slate-200/70 dark:border-white/10">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0"
            style={{ background: 'linear-gradient(135deg, var(--aurora-primary), var(--aurora-secondary))' }}
          >
            <Shield className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="font-editorial font-bold text-base tracking-tight text-slate-900 dark:text-slate-100 truncate">
              MetaVault
            </div>
            <div className="font-compact text-xs text-slate-500 dark:text-slate-400 truncate">
              Local Privacy Studio
            </div>
          </div>
        </div>

        <nav className="mt-4 space-y-1" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = ICONS[item.id];
            const active = currentPage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectPage(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-900/5 dark:hover:bg-white/5 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.title}</span>
                </span>
                <span className="font-compact text-[11px] text-slate-400 dark:text-slate-500 shrink-0">
                  {item.id === 'BATCH' && batchCount > 0 ? batchCount : item.shortcut}
                </span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="pt-4 mt-4 border-t border-slate-200/70 dark:border-white/10 px-2">
        {activeFile ? (
          <div className="space-y-0.5">
            <div className="text-xs text-slate-500 dark:text-slate-400">Active File</div>
            <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate" title={activeFile.name}>
              {activeFile.name}
            </div>
            <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {activeFile.extension.toUpperCase()} · {formatBytes(activeFile.sizeBytes)}
            </div>
          </div>
        ) : (
          <div className="text-xs text-slate-500 dark:text-slate-400">
            No file loaded. Press Ctrl+O or drop a file to inspect.
          </div>
        )}
      </div>
    </aside>
  );
}
