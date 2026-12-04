import { ChevronDown, ChevronRight, Save } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  AdvancedSaveRequest,
  FileMetadataReport,
  MetadataCategoryGroup,
  MetadataCategoryType,
  MetadataEditPatch,
  WorkspaceFile,
} from '../types/metavault';

interface EditMetadataViewProps {
  activeFile: WorkspaceFile | null;
  report: FileMetadataReport | null;
  onRequestSave: (
    source: WorkspaceFile,
    forcedExt: string,
    onConfirm: (req: AdvancedSaveRequest) => void
  ) => void;
  onLaunchEdit: (source: WorkspaceFile, patch: MetadataEditPatch, req: AdvancedSaveRequest) => void;
}

export function EditMetadataView({
  activeFile,
  report,
  onRequestSave,
  onLaunchEdit,
}: EditMetadataViewProps) {
  const editableGroups = useMemo<MetadataCategoryGroup[]>(() => {
    if (!report) return [];
    return report.groups
      .map((g) => ({ ...g, fields: g.fields.filter((f) => f.editable) }))
      .filter((g) => g.fields.length > 0);
  }, [report]);

  // Categories start collapsed by default
  const [expanded, setExpanded] = useState<Set<MetadataCategoryType>>(new Set());
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [removals, setRemovals] = useState<Set<string>>(new Set());

  useEffect(() => {
    setExpanded(new Set());
    const init: Record<string, string> = {};
    editableGroups.flatMap((g) => g.fields).forEach((f) => {
      init[f.key] = f.value;
    });
    setDrafts(init);
    setRemovals(new Set());
  }, [editableGroups, report?.fileId]);

  const handleSave = useCallback(() => {
    if (!activeFile || editableGroups.length === 0) return;
    const patch: MetadataEditPatch = {
      updates: { ...drafts },
      removals: Array.from(removals),
    };
    onRequestSave(activeFile, activeFile.extension, (req) => {
      onLaunchEdit(activeFile, patch, req);
    });
  }, [activeFile, drafts, editableGroups.length, onLaunchEdit, onRequestSave, removals]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSave();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleSave]);

  if (!activeFile || !report) {
    return (
      <div className="glass-panel rounded-2xl p-8 text-sm text-slate-500 dark:text-slate-400">
        Select a file from Dashboard or File Browser to edit genuinely writable metadata tags.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="glass-panel rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
            Edit Metadata — {report.fileName}
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Only genuinely writable fields for .{report.extension.toUpperCase()} are exposed. Categories start collapsed.
          </p>
        </div>

        <button
          type="button"
          disabled={editableGroups.length === 0}
          onClick={handleSave}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold text-white disabled:opacity-40 cursor-pointer whitespace-nowrap"
          style={{ background: 'linear-gradient(135deg, var(--aurora-primary), var(--aurora-secondary))' }}
        >
          <Save className="w-4 h-4" />
          <span>Save Changes (Ctrl+S)</span>
        </button>
      </div>

      {editableGroups.length === 0 ? (
        <div className="glass-panel rounded-2xl p-6 text-sm text-slate-700 dark:text-slate-300">
          Direct tag editing is not supported for .{report.extension.toUpperCase()} files. Use Remove Metadata or Compress & Convert instead.
        </div>
      ) : (
        <div className="space-y-3">
          {editableGroups.map((group) => {
            const isOpen = expanded.has(group.category);
            return (
              <div key={group.category} className="glass-panel rounded-2xl overflow-hidden">
                <button
                  type="button"
                  onClick={() =>
                    setExpanded((prev) => {
                      const next = new Set(prev);
                      if (next.has(group.category)) next.delete(group.category);
                      else next.add(group.category);
                      return next;
                    })
                  }
                  className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-slate-900/5 dark:hover:bg-white/5 cursor-pointer"
                >
                  <span className="font-display text-sm font-semibold text-cyan-700 dark:text-cyan-300">
                    {group.displayName} ({group.fields.length} editable)
                  </span>
                  {isOpen ? (
                    <ChevronDown className="w-4 h-4 text-slate-400" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  )}
                </button>

                {isOpen && (
                  <div className="p-5 space-y-4 border-t border-slate-200/70 dark:border-white/10">
                    {group.fields.map((field) => {
                      const cleared = removals.has(field.key);
                      return (
                        <div key={field.key} className="flex flex-wrap items-end gap-3">
                          <div className="flex-1 min-w-[240px]">
                            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                              {field.label}
                            </label>
                            <input
                              type="text"
                              disabled={cleared}
                              value={cleared ? '' : drafts[field.key] ?? ''}
                              placeholder={cleared ? 'Field will be cleared on save' : field.editHint ?? ''}
                              onChange={(e) => {
                                const val = e.target.value;
                                setRemovals((prev) => {
                                  const next = new Set(prev);
                                  next.delete(field.key);
                                  return next;
                                });
                                setDrafts((prev) => ({ ...prev, [field.key]: val }));
                              }}
                              className="w-full px-3 py-2 rounded-xl text-sm bg-white/75 dark:bg-slate-900/60 border border-slate-300/80 dark:border-white/15 text-slate-900 dark:text-slate-100 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setRemovals((prev) => {
                                const next = new Set(prev);
                                if (next.has(field.key)) next.delete(field.key);
                                else next.add(field.key);
                                return next;
                              })
                            }
                            className="px-3 py-2 rounded-xl text-xs font-medium border border-slate-300 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-900/5 dark:hover:bg-white/5 cursor-pointer whitespace-nowrap"
                          >
                            {cleared ? 'Undo Clear' : 'Clear Field'}
                          </button>
                        </div>
                      );
                    })}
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
