import { ChevronDown, ChevronRight, Eraser, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatBytes } from '../core/formatSupport';
import type {
  AdvancedSaveRequest,
  FileMetadataReport,
  MetadataCategoryGroup,
  MetadataCategoryType,
  WorkspaceFile,
} from '../types/metavault';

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
  const [collapsed, setCollapsed] = useState<Set<MetadataCategoryType>>(new Set());

  const removableGroups = useMemo<MetadataCategoryGroup[]>(() => {
    if (!report) return [];
    return report.groups
      .map((g) => ({
        ...g,
        fields: g.fields.filter((f) => f.removable && f.value.trim() !== ''),
      }))
      .filter((g) => g.fields.length > 0);
  }, [report]);

  const c2paGroup = removableGroups.find((g) => g.category === 'C2PA');

  if (!activeFile || !report) {
    return (
      <div className="glass-panel rounded-2xl p-8 text-sm text-slate-500 dark:text-slate-400">
        Select a supported file (JPG, PNG, WebP, PDF, DOCX/XLSX/PPTX, MP3/WAV/FLAC, MP4/MOV) to inspect and strip embedded metadata, including C2PA Content Credentials.
      </div>
    );
  }

  const toggleGroup = (cat: MetadataCategoryType) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(cat)) next.delete(cat);
      else next.add(cat);
      return next;
    });
  };

  return (
    <div className="space-y-4">
      {/* Top Action & Summary Card */}
      <div className="glass-panel rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100 truncate">
              Remove Metadata — {report.fileName}
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              <span>Engine: {report.category} (.{report.extension.toUpperCase()})</span>
              <span aria-hidden="true">·</span>
              <span>{formatBytes(report.sizeBytes)}</span>
              <span aria-hidden="true">·</span>
              <span className="text-cyan-600 dark:text-cyan-400 font-medium">
                {removableGroups.reduce((s, g) => s + g.fields.length, 0)} populated removable fields
              </span>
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

          <button
            type="button"
            disabled={report.category === 'UNSUPPORTED'}
            onClick={() =>
              onRequestSave(activeFile, activeFile.extension, (req) => {
                onLaunchRemoval(activeFile, req);
              })
            }
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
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

      {/* Explicit C2PA / Content Credentials Inspection Panel on Remove Page */}
      <div className="glass-panel rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldAlert className={`w-4 h-4 shrink-0 ${c2paGroup ? 'text-cyan-500' : 'text-slate-400'}`} />
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              C2PA / Content Credentials
            </h2>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {c2paGroup
              ? `${c2paGroup.fields.length} manifest item${c2paGroup.fields.length === 1 ? '' : 's'} · Will be removed`
              : 'None detected in this file'}
          </span>
        </div>

        {c2paGroup ? (
          <div className="divide-y divide-slate-200/70 dark:divide-white/10 border-t border-slate-200/70 dark:border-white/10">
            {c2paGroup.fields.map((field) => (
              <div key={field.key} className="py-2.5 flex flex-wrap items-center justify-between gap-4 text-xs">
                <div className="w-1/3 min-w-[160px] text-slate-500 dark:text-slate-400">
                  {field.label}
                </div>
                <div className="flex-1 font-mono text-slate-900 dark:text-slate-100 break-all">
                  {field.value}
                </div>
                <span className="text-[11px] font-medium text-rose-600 dark:text-rose-400 shrink-0">
                  Will remove
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            No JUMBF / APP11 / caBX / XMP Content Credentials manifest was found in this file.
          </p>
        )}
      </div>

      {/* All Other Removable Metadata Categories */}
      {removableGroups.filter((g) => g.category !== 'C2PA').length > 0 ? (
        <div className="space-y-3">
          {removableGroups
            .filter((g) => g.category !== 'C2PA')
            .map((group) => {
              const isExpanded = !collapsed.has(group.category);
              return (
                <div key={group.category} className="glass-panel rounded-2xl overflow-hidden">
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.category)}
                    className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-slate-900/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
                  >
                    <span className="font-display text-sm font-semibold text-cyan-700 dark:text-cyan-300">
                      {group.displayName} ({group.fields.length} removable)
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
                          className="px-5 py-2.5 flex flex-wrap items-center justify-between gap-4 text-xs"
                        >
                          <div className="w-1/3 min-w-[150px] text-slate-500 dark:text-slate-400 truncate" title={field.label}>
                            {field.label}
                          </div>
                          <div className="flex-1 font-mono text-slate-900 dark:text-slate-100 break-all">
                            {field.value}
                          </div>
                          <span className="text-[11px] font-medium text-rose-600 dark:text-rose-400 shrink-0">
                            Will remove
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
        </div>
      ) : (
        !c2paGroup && (
          <div className="glass-panel rounded-2xl p-5 text-xs text-slate-500 dark:text-slate-400">
            No removable metadata tags remain in this file.
          </div>
        )
      )}

      {/* Structural & Non-Removable Data Report */}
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
