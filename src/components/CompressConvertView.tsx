import { Minimize2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { categorizeExtension, conversionTargetsFor, formatBytes } from '../core/formatSupport';
import type { AdvancedSaveRequest, CompressionOptions, WorkspaceFile } from '../types/metavault';

interface CompressConvertViewProps {
  activeFile: WorkspaceFile | null;
  onRequestSave: (
    source: WorkspaceFile,
    forcedExt: string,
    onConfirm: (req: AdvancedSaveRequest) => void
  ) => void;
  onLaunchCompression: (
    source: WorkspaceFile,
    options: CompressionOptions,
    req: AdvancedSaveRequest
  ) => void;
}

export function CompressConvertView({
  activeFile,
  onRequestSave,
  onLaunchCompression,
}: CompressConvertViewProps) {
  const category = activeFile ? categorizeExtension(activeFile.extension) : 'UNSUPPORTED';
  const targets = conversionTargetsFor(category);

  const [targetFormat, setTargetFormat] = useState(targets[0] ?? '');
  const [quality, setQuality] = useState(82);
  const [widthText, setWidthText] = useState('');
  const [heightText, setHeightText] = useState('');
  const [stripMeta, setStripMeta] = useState(true);

  useEffect(() => {
    setTargetFormat(targets[0] ?? '');
    setWidthText('');
    setHeightText('');
  }, [activeFile?.id]);

  if (!activeFile) {
    return (
      <div className="glass-panel rounded-2xl p-8 text-sm text-slate-500 dark:text-slate-400">
        Open an image, audio, or video file first to compress or convert its format locally.
      </div>
    );
  }

  if (targets.length === 0) {
    return (
      <div className="glass-panel rounded-2xl p-8 text-sm text-slate-500 dark:text-slate-400">
        Compression and format conversion are available for Image (JPG, PNG, WebP), Audio (to PCM WAV), and Video (to WebM) files.
      </div>
    );
  }

  return (
    <div className="glass-panel rounded-2xl p-6 space-y-5">
      <div>
        <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
          Compress & Convert — {activeFile.name}
        </h1>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
          Source: {activeFile.extension.toUpperCase()} · {formatBytes(activeFile.sizeBytes)}
        </p>
      </div>

      <div>
        <div className="text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">Target Format</div>
        <div className="flex flex-wrap gap-2">
          {targets.map((ext) => (
            <button
              key={ext}
              type="button"
              onClick={() => setTargetFormat(ext)}
              className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                targetFormat === ext
                  ? 'bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 border border-cyan-500/40'
                  : 'border border-slate-300 dark:border-white/15 text-slate-600 dark:text-slate-300 hover:bg-slate-900/5 dark:hover:bg-white/5'
              }`}
            >
              .{ext.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      {category !== 'AUDIO' && (
        <>
          <div>
            <div className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              <span>Encoding Quality</span>
              <span className="font-mono tabular-nums text-cyan-600 dark:text-cyan-400">{quality}%</span>
            </div>
            <input
              type="range"
              min={20}
              max={100}
              value={quality}
              onChange={(e) => setQuality(Number(e.target.value))}
              className="w-full accent-cyan-500 cursor-pointer"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Target Width (px, optional)
              </label>
              <input
                type="number"
                min={1}
                value={widthText}
                onChange={(e) => setWidthText(e.target.value)}
                placeholder="Original width"
                className="w-full px-3 py-2 rounded-xl text-sm bg-white/75 dark:bg-slate-900/60 border border-slate-300/80 dark:border-white/15 text-slate-900 dark:text-slate-100 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Target Height (px, optional)
              </label>
              <input
                type="number"
                min={1}
                value={heightText}
                onChange={(e) => setHeightText(e.target.value)}
                placeholder="Original height"
                className="w-full px-3 py-2 rounded-xl text-sm bg-white/75 dark:bg-slate-900/60 border border-slate-300/80 dark:border-white/15 text-slate-900 dark:text-slate-100 focus:outline-none"
              />
            </div>
          </div>
        </>
      )}

      <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
        <input
          type="checkbox"
          checked={stripMeta}
          onChange={(e) => setStripMeta(e.target.checked)}
          className="w-4 h-4 accent-cyan-500"
        />
        <span>Strip metadata during local transcoding</span>
      </label>

      <div className="pt-2">
        <button
          type="button"
          onClick={() => {
            const opts: CompressionOptions = {
              outputFormat: targetFormat,
              qualityPercent: quality,
              targetWidth: widthText ? parseInt(widthText, 10) : undefined,
              targetHeight: heightText ? parseInt(heightText, 10) : undefined,
              stripMetadata: stripMeta,
            };
            onRequestSave(activeFile, targetFormat, (req) => {
              onLaunchCompression(activeFile, opts, req);
            });
          }}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white cursor-pointer"
          style={{ background: 'linear-gradient(135deg, var(--aurora-primary), var(--aurora-secondary))' }}
        >
          <Minimize2 className="w-4 h-4" />
          <span>Convert & Save...</span>
        </button>
      </div>
    </div>
  );
}
