import { ChevronDown, ChevronRight, Copy, Download, Eraser, FileSliders, Upload } from 'lucide-react';
import { useState } from 'react';
import { formatBytes } from '../core/formatSupport';
import { triggerBrowserDownload } from '../engine/saveService';
import type { FileMetadataReport, MetadataCategoryType, NavPage, WorkspaceFile } from '../types/metavault';

interface ViewMetadataViewProps {
  activeFile: WorkspaceFile | null;
  report: FileMetadataReport | null;
  loading: boolean;
  onOpenPicker: () => void;
  onNavigate: (page: NavPage) => void;
  onCopySuccess: (msg: string) => void;
}

export function ViewMetadataView({
  activeFile,
  report,
  loading,
  onOpenPicker,
  onNavigate,
  onCopySuccess,
}: ViewMetadataViewProps) {
  const [collapsed, setCollapsed] = useState<Set<MetadataCategoryType>>(new Set());

  const toggleGroup = (cat: MetadataCategoryType) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(cat)) next.delete(cat);
      else next.add(cat);
      return next;
    });
  };

  if (!activeFile || !report) {
    return (
      <div className="glass-panel rounded-2xl p-10 text-center space-y-4">
        <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
          No File Loaded for Inspection
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
          Open a local image, PDF, Office document, audio, or video file to inspect its embedded EXIF, GPS, XMP, IPTC, C2PA, ID3, or container metadata.
        </p>
        <button
          type="button"
          onClick={onOpenPicker}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold text-white cursor-pointer"
          style={{ background: 'linear-gradient(135deg, var(--aurora-primary), var(--aurora-secondary))' }}
        >
          <Upload className="w-4 h-4" />
          <span>Open Local File</span>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="glass-panel rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100 truncate">
            {report.fileName}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            <span>{report.totalFieldCount} detected fields</span>
            <span aria-hidden="true">·</span>
            <span>{formatBytes(report.sizeBytes)}</span>
            <span aria-hidden="true">·</span>
            <span className={report.hasGps ? 'text-amber-600 dark:text-amber-400 font-medium' : ''}>
              GPS: {report.hasGps ? 'Present' : 'None'}
            </span>
            <span aria-hidden="true">·</span>
            <span className={report.hasC2pa ? 'text-cyan-600 dark:text-cyan-400 font-medium' : ''}>
              C2PA: {report.hasC2pa ? 'Present' : 'None'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => triggerBrowserDownload(activeFile.bytes, activeFile.name, activeFile.mimeType)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border border-slate-300 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-900/5 dark:hover:bg-white/5 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('EDIT')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border border-slate-300 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-900/5 dark:hover:bg-white/5 cursor-pointer whitespace-nowrap"
          >
            <FileSliders className="w-3.5 h-3.5" />
            <span>Edit Fields</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('REMOVE')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
            style={{ background: 'linear-gradient(135deg, var(--aurora-primary), var(--aurora-secondary))' }}
          >
            <Eraser className="w-3.5 h-3.5" />
            <span>Remove All</span>
          </button>
        </div>
      </div>

      {report.warnings.length > 0 && (
        <div className="glass-panel rounded-2xl p-4 text-xs text-amber-700 dark:text-amber-300 space-y-1">
          {report.warnings.map((w, idx) => (
            <div key={idx}>{w}</div>
          ))}
        </div>
      )}

      {loading ? (
        <div className="glass-panel rounded-2xl p-6 text-sm text-slate-500 dark:text-slate-400">
          Inspecting binary metadata structures...
        </div>
      ) : (
        <div className="space-y-3">
          {report.groups.map((group) => {
            const isExpanded = !collapsed.has(group.category);
            return (
              <div key={group.category} className="glass-panel rounded-2xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => toggleGroup(group.category)}
                  className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-slate-900/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
                >
                  <span className="font-display text-sm font-semibold text-cyan-700 dark:text-cyan-300">
                    {group.displayName} ({group.fields.length})
                  </span>
                  {isExpanded ? (
                    <ChevronDown className="w-4 h-4 text-slate-400" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  )}
                </button>

                {isExpanded && (
                  <div className="divide-y divide-slate-200/70 dark:divide-white/10 border-t border-slate-200/70 dark:border-white/10">
                    {group.fields.map((field) => (
                      <div
                        key={field.key}
                        className="px-5 py-2.5 flex items-center justify-between gap-4 text-xs hover:bg-slate-900/[0.02] dark:hover:bg-white/[0.02]"
                      >
                        <div className="w-1/3 min-w-[140px] text-slate-500 dark:text-slate-400 truncate" title={field.label}>
                          {field.label}
                        </div>
                        <div className="flex-1 font-mono text-slate-900 dark:text-slate-100 break-all">
                          {field.value || <span className="text-slate-400 italic">(empty)</span>}
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await navigator.clipboard.writeText(`${field.label}: ${field.value}`);
                            onCopySuccess(`Copied ${field.label}`);
                          }}
                          aria-label={`Copy ${field.label}`}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-500 hover:bg-cyan-500/10 cursor-pointer shrink-0"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
