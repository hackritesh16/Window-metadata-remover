import {
  FileText,
  FolderOpen,
  Grid,
  Image as ImageIcon,
  Layers,
  List,
  Music,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Video,
} from 'lucide-react';
import { useEffect, useMemo, useState, type DragEvent } from 'react';
import {
  ALL_SUPPORTED_EXTENSIONS,
  categorizeExtension,
  formatBytes,
  formatTimestamp,
} from '../core/formatSupport';
import type { NavPage, WorkspaceFile } from '../types/metavault';

interface FileBrowserViewProps {
  files: WorkspaceFile[];
  selectedFileIds: Set<string>;
  onToggleSelect: (id: string) => void;
  onOpenFile: (id: string, page?: NavPage) => void;
  onDeleteFile: (id: string) => void;
  onSendToBatch: (ids: string[]) => void;
  onImportFiles: (files: FileList | File[], folder?: string) => void;
  onLoadSamples: () => void;
  onShowToast: (msg: string, err?: boolean) => void;
}

export function FileBrowserView({
  files,
  selectedFileIds,
  onToggleSelect,
  onOpenFile,
  onDeleteFile,
  onSendToBatch,
  onImportFiles,
  onLoadSamples,
  onShowToast,
}: FileBrowserViewProps) {
  const [search, setSearch] = useState('');
  const [extFilter, setExtFilter] = useState<string>('ALL');
  const [folderFilter, setFolderFilter] = useState<string>('ALL');
  const [gridMode, setGridMode] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  const folders = useMemo(() => {
    const set = new Set(files.map((f) => f.folder));
    return ['ALL', ...Array.from(set).sort()];
  }, [files]);

  const presentExtensions = useMemo(() => {
    const set = new Set(files.map((f) => f.extension.toLowerCase()).filter(Boolean));
    return ['ALL', ...Array.from(set).sort()];
  }, [files]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return files.filter((f) => {
      if (folderFilter !== 'ALL' && f.folder !== folderFilter) return false;
      if (extFilter !== 'ALL' && f.extension.toLowerCase() !== extFilter) return false;
      if (q && !f.name.toLowerCase().includes(q) && !f.folder.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [extFilter, files, folderFilter, search]);

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onImportFiles(e.dataTransfer.files, '/Dropped Files');
    }
  };

  const handleOpenDiskFolder = async () => {
    const picker = (window as unknown as { showDirectoryPicker?: () => Promise<FileSystemDirectoryHandle> }).showDirectoryPicker;
    if (!picker) {
      onShowToast('Folder picker is not supported in this embedded browser; use Drag & Drop or Add Files instead.', true);
      return;
    }
    try {
      const dirHandle = await picker();
      const collected: File[] = [];
      for await (const [, handle] of (dirHandle as unknown as AsyncIterable<[string, FileSystemHandle]>)) {
        if (handle.kind === 'file') {
          const f = await (handle as FileSystemFileHandle).getFile();
          const ext = f.name.split('.').pop()?.toLowerCase() ?? '';
          if (ALL_SUPPORTED_EXTENSIONS.has(ext)) {
            collected.push(f);
          }
        }
        if (collected.length >= 60) break;
      }
      if (collected.length === 0) {
        onShowToast('No supported media/document files found in selected folder.');
      } else {
        onImportFiles(collected, `/${dirHandle.name}`);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      onShowToast('Browser blocked direct folder picker in this frame; use Drag & Drop or Add Files.', true);
    }
  };

  return (
    <div
      className="space-y-4 h-full flex flex-col"
      onDragOver={(e) => {
        e.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={() => setDragActive(false)}
      onDrop={handleDrop}
    >
      <div
        className={`glass-panel rounded-2xl p-4 space-y-3 transition-colors ${
          dragActive ? 'ring-2 ring-cyan-500' : ''
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {folders.map((folder) => (
              <button
                key={folder}
                type="button"
                onClick={() => setFolderFilter(folder)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  folderFilter === folder
                    ? 'bg-cyan-500/20 text-cyan-700 dark:text-cyan-300'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-900/5 dark:hover:bg-white/5'
                }`}
              >
                {folder === 'ALL' ? 'All Folders' : folder}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleOpenDiskFolder}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-900/5 dark:hover:bg-white/5 cursor-pointer whitespace-nowrap"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>Mount Local Folder</span>
            </button>
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-900 text-white dark:bg-white dark:text-slate-900 hover:opacity-90 cursor-pointer whitespace-nowrap">
              <Upload className="w-3.5 h-3.5" />
              <span>Add Files</span>
              <input
                type="file"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files) onImportFiles(e.target.files);
                  e.target.value = '';
                }}
              />
            </label>
            <button
              type="button"
              onClick={() => setGridMode((v) => !v)}
              aria-label="Toggle grid or list view"
              className="p-2 rounded-lg border border-slate-300 dark:border-white/15 text-slate-600 dark:text-slate-300 hover:bg-slate-900/5 dark:hover:bg-white/5 cursor-pointer"
            >
              {gridMode ? <List className="w-4 h-4" /> : <Grid className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search files in workspace..."
              className="w-full pl-9 pr-3 py-2 rounded-xl text-sm bg-white/70 dark:bg-slate-900/60 border border-slate-300/80 dark:border-white/15 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
            />
          </div>

          <select
            value={extFilter}
            onChange={(e) => setExtFilter(e.target.value)}
            aria-label="Filter by extension"
            className="px-3 py-2 rounded-xl text-sm bg-white/70 dark:bg-slate-900/60 border border-slate-300/80 dark:border-white/15 text-slate-900 dark:text-slate-100 focus:outline-none"
          >
            {presentExtensions.map((ext) => (
              <option key={ext} value={ext}>
                {ext === 'ALL' ? 'All Formats' : `.${ext.toUpperCase()}`}
              </option>
            ))}
          </select>

          {selectedFileIds.size > 0 && (
            <button
              type="button"
              onClick={() => onSendToBatch(Array.from(selectedFileIds))}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold text-white cursor-pointer whitespace-nowrap"
              style={{ background: 'linear-gradient(135deg, var(--aurora-primary), var(--aurora-secondary))' }}
            >
              <Layers className="w-4 h-4" />
              <span>Send {selectedFileIds.size} to Batch</span>
            </button>
          )}
        </div>
      </div>

      <div className="glass-panel rounded-2xl p-4 flex-1 min-h-[360px] overflow-auto">
        {filtered.length === 0 ? (
          <div className="h-full min-h-[280px] flex flex-col items-center justify-center text-center gap-3 p-6 border border-dashed border-slate-300 dark:border-white/15 rounded-xl">
            <Upload className="w-8 h-8 text-cyan-500" />
            <div className="text-sm font-medium text-slate-800 dark:text-slate-200">
              Drag & drop any JPG, PNG, WebP, PDF, DOCX, XLSX, PPTX, MP3, WAV, FLAC, or MP4/MOV file here
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md">
              All files remain strictly inside your browser&apos;s local memory and IndexedDB storage.
            </p>
            <button
              type="button"
              onClick={onLoadSamples}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium border border-slate-300 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-900/5 dark:hover:bg-white/5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Generate Sample Test Files</span>
            </button>
          </div>
        ) : gridMode ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {filtered.map((f) => (
              <FileGridCard
                key={f.id}
                file={f}
                selected={selectedFileIds.has(f.id)}
                onToggleSelect={() => onToggleSelect(f.id)}
                onOpen={() => onOpenFile(f.id, 'VIEW')}
              />
            ))}
          </div>
        ) : (
          <div className="divide-y divide-slate-200/70 dark:divide-white/10">
            {filtered.map((f) => (
              <div
                key={f.id}
                className="py-2.5 px-2 flex items-center justify-between gap-4 hover:bg-slate-900/5 dark:hover:bg-white/5 rounded-lg transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <input
                    type="checkbox"
                    checked={selectedFileIds.has(f.id)}
                    onChange={() => onToggleSelect(f.id)}
                    aria-label={`Select ${f.name}`}
                    className="w-4 h-4 accent-cyan-500 cursor-pointer shrink-0"
                  />
                  <FilePreviewIcon file={f} />
                  <button
                    type="button"
                    onClick={() => onOpenFile(f.id, 'VIEW')}
                    className="text-left min-w-0 cursor-pointer"
                  >
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {f.name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums truncate">
                      {f.extension.toUpperCase()} · {formatBytes(f.sizeBytes)} · {f.folder} · {formatTimestamp(f.lastModifiedMs)}
                    </div>
                  </button>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenFile(f.id, 'VIEW')}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:bg-cyan-500/10 cursor-pointer whitespace-nowrap"
                  >
                    Inspect
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenFile(f.id, 'EDIT')}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-900/5 dark:hover:bg-white/10 cursor-pointer whitespace-nowrap"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenFile(f.id, 'REMOVE')}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-900/5 dark:hover:bg-white/10 cursor-pointer whitespace-nowrap"
                  >
                    Clean
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteFile(f.id)}
                    aria-label={`Delete ${f.name}`}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function FilePreviewIcon({ file }: { file: WorkspaceFile }) {
  const cat = categorizeExtension(file.extension);
  const [thumbUrl, setThumbUrl] = useState<string | null>(null);

  useEffect(() => {
    if (cat !== 'IMAGE') {
      setThumbUrl(null);
      return;
    }
    const copy = file.bytes.buffer.slice(file.bytes.byteOffset, file.bytes.byteOffset + file.bytes.byteLength) as ArrayBuffer;
    const url = URL.createObjectURL(new Blob([copy], { type: file.mimeType }));
    setThumbUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [cat, file.bytes, file.mimeType]);

  if (thumbUrl) {
    return (
      <img
        src={thumbUrl}
        alt={file.name}
        className="w-10 h-10 rounded-lg object-cover shrink-0 border border-slate-200 dark:border-white/10"
      />
    );
  }

  const Icon =
    cat === 'IMAGE'
      ? ImageIcon
      : cat === 'VIDEO'
        ? Video
        : cat === 'AUDIO'
          ? Music
          : FileText;

  return (
    <div className="w-10 h-10 rounded-lg bg-slate-900/5 dark:bg-white/5 flex items-center justify-center shrink-0 text-cyan-600 dark:text-cyan-400">
      <Icon className="w-5 h-5" />
    </div>
  );
}

function FileGridCard({
  file,
  selected,
  onToggleSelect,
  onOpen,
}: {
  file: WorkspaceFile;
  selected: boolean;
  onToggleSelect: () => void;
  onOpen: () => void;
}) {
  const cat = categorizeExtension(file.extension);
  const [thumbUrl, setThumbUrl] = useState<string | null>(null);

  useEffect(() => {
    if (cat !== 'IMAGE') {
      setThumbUrl(null);
      return;
    }
    const copy = file.bytes.buffer.slice(file.bytes.byteOffset, file.bytes.byteOffset + file.bytes.byteLength) as ArrayBuffer;
    const url = URL.createObjectURL(new Blob([copy], { type: file.mimeType }));
    setThumbUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [cat, file.bytes, file.mimeType]);

  return (
    <div className="rounded-xl border border-slate-200/80 dark:border-white/10 bg-white/50 dark:bg-slate-900/40 p-3 flex flex-col justify-between gap-2">
      <div className="flex items-center justify-between">
        <input
          type="checkbox"
          checked={selected}
          onChange={onToggleSelect}
          aria-label={`Select ${file.name}`}
          className="w-4 h-4 accent-cyan-500 cursor-pointer"
        />
        <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
          {file.extension.toUpperCase()}
        </span>
      </div>
      <button type="button" onClick={onOpen} className="text-left space-y-2 cursor-pointer">
        <div className="h-28 rounded-lg overflow-hidden bg-slate-900/5 dark:bg-white/5 flex items-center justify-center">
          {thumbUrl ? (
            <img src={thumbUrl} alt={file.name} className="w-full h-full object-cover" />
          ) : (
            <FileText className="w-8 h-8 text-cyan-500" />
          )}
        </div>
        <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">{file.name}</div>
        <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
          {formatBytes(file.sizeBytes)}
        </div>
      </button>
    </div>
  );
}
