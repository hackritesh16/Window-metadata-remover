/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Upload, X } from 'lucide-react';
import { useRef } from 'react';
import { AdvancedSaveModal } from './components/AdvancedSaveModal';
import { BatchProcessingView } from './components/BatchProcessingView';
import { CompressConvertView } from './components/CompressConvertView';
import { DashboardView } from './components/DashboardView';
import { EditMetadataView } from './components/EditMetadataView';
import { FileBrowserView } from './components/FileBrowserView';
import { HistorySettingsView } from './components/HistorySettingsView';
import { ProcessingStudioModal } from './components/ProcessingStudioModal';
import { RemoveMetadataView } from './components/RemoveMetadataView';
import { Sidebar } from './components/Sidebar';
import { ViewMetadataView } from './components/ViewMetadataView';
import { useMetaVault } from './state/useMetaVault';
import { NAV_ITEMS } from './types/metavault';

export default function App() {
  const mv = useMetaVault();
  const batchPickerRef = useRef<HTMLInputElement | null>(null);
  const currentItem = NAV_ITEMS.find((n) => n.id === mv.currentPage) ?? NAV_ITEMS[0];

  return (
    <div className="aurora-canvas min-h-screen w-full text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Hidden native file inputs for Ctrl+O and Dashboard Batch queue */}
      <input
        ref={mv.filePickerRef}
        type="file"
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            mv.importNativeFiles(e.target.files, { openFirst: 'VIEW' });
          }
          e.target.value = '';
        }}
      />
      <input
        ref={batchPickerRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            mv.importNativeFiles(e.target.files, { addToBatch: true });
            mv.setCurrentPage('BATCH');
          }
          e.target.value = '';
        }}
      />

      <div className="flex-1 flex gap-4 p-4 max-w-[1600px] w-full mx-auto h-screen overflow-hidden">
        <div className="hidden lg:block h-full">
          <Sidebar
            currentPage={mv.currentPage}
            onSelectPage={mv.setCurrentPage}
            activeFile={mv.activeFile}
            batchCount={mv.batchQueue.length}
          />
        </div>

        <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
          {/* Top Bar */}
          <header className="glass-panel rounded-2xl px-5 py-3 mb-4 flex items-center justify-between gap-8 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <span className="font-display font-bold text-base text-slate-900 dark:text-white whitespace-nowrap shrink-0 lg:hidden">
                MetaVault
              </span>
              <span className="text-sm text-slate-500 dark:text-slate-400 truncate">
                Workspace / <span className="text-slate-900 dark:text-slate-100 font-medium">{currentItem.title}</span>
              </span>
            </div>

            <nav className="flex lg:hidden items-center gap-2 overflow-x-auto">
              <select
                value={mv.currentPage}
                onChange={(e) => mv.setCurrentPage(e.target.value as typeof mv.currentPage)}
                aria-label="Select workspace view"
                className="px-2.5 py-1.5 rounded-lg text-xs bg-white/80 dark:bg-slate-900/70 border border-slate-300 dark:border-white/15"
              >
                {NAV_ITEMS.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title}
                  </option>
                ))}
              </select>
            </nav>

            <button
              type="button"
              onClick={() => mv.filePickerRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer whitespace-nowrap shrink-0"
              style={{ background: 'linear-gradient(135deg, var(--aurora-primary), var(--aurora-secondary))' }}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Open File</span>
            </button>
          </header>

          {/* Main Scrollable Workspace */}
          <main className="flex-1 overflow-y-auto pr-1 pb-4">
            {mv.currentPage === 'DASHBOARD' && (
              <DashboardView
                files={mv.files}
                history={mv.history}
                backups={mv.backups}
                onOpenPicker={() => mv.filePickerRef.current?.click()}
                onLoadSamples={mv.loadSampleSet}
                onNavigate={mv.setCurrentPage}
                onOpenFile={mv.openFileById}
                onPickBatchFiles={() => batchPickerRef.current?.click()}
              />
            )}

            {mv.currentPage === 'BROWSER' && (
              <FileBrowserView
                files={mv.files}
                selectedFileIds={mv.selectedFileIds}
                onToggleSelect={(id) =>
                  mv.setSelectedFileIds((prev) => {
                    const next = new Set(prev);
                    if (next.has(id)) next.delete(id);
                    else next.add(id);
                    return next;
                  })
                }
                onOpenFile={mv.openFileById}
                onDeleteFile={mv.removeWorkspaceEntry}
                onSendToBatch={(ids) => {
                  mv.addFileIdsToBatch(ids);
                  mv.setCurrentPage('BATCH');
                }}
                onImportFiles={(list, folder) => mv.importNativeFiles(list, { folder })}
                onLoadSamples={mv.loadSampleSet}
                onShowToast={mv.showToast}
              />
            )}

            {mv.currentPage === 'VIEW' && (
              <ViewMetadataView
                activeFile={mv.activeFile}
                report={mv.activeReport}
                loading={mv.loadingReport}
                onOpenPicker={() => mv.filePickerRef.current?.click()}
                onNavigate={mv.setCurrentPage}
                onCopySuccess={(msg) => mv.showToast(msg)}
              />
            )}

            {mv.currentPage === 'EDIT' && (
              <EditMetadataView
                activeFile={mv.activeFile}
                report={mv.activeReport}
                onRequestSave={mv.requestAdvancedSave}
                onLaunchEdit={mv.launchEdit}
              />
            )}

            {mv.currentPage === 'REMOVE' && (
              <RemoveMetadataView
                activeFile={mv.activeFile}
                report={mv.activeReport}
                onRequestSave={mv.requestAdvancedSave}
                onLaunchRemoval={mv.launchRemoval}
              />
            )}

            {mv.currentPage === 'COMPRESS' && (
              <CompressConvertView
                activeFile={mv.activeFile}
                onRequestSave={mv.requestAdvancedSave}
                onLaunchCompression={mv.launchCompression}
              />
            )}

            {mv.currentPage === 'BATCH' && (
              <BatchProcessingView
                queue={mv.batchQueue}
                workspaceFiles={mv.files}
                batchRunning={mv.batchRunning}
                onAddWorkspaceFiles={mv.addFileIdsToBatch}
                onImportForBatch={(list) => mv.importNativeFiles(list, { addToBatch: true })}
                onClearQueue={() => mv.setBatchQueue([])}
                onRemoveItem={(id) => mv.setBatchQueue((prev) => prev.filter((item) => item.id !== id))}
                onRunBatch={mv.runBatchClean}
                onCancelBatch={mv.cancelActiveOperation}
                onDownloadZip={mv.downloadBatchZip}
                onInspectOutput={mv.openFileById}
              />
            )}

            {mv.currentPage === 'SETTINGS' && (
              <HistorySettingsView
                settings={mv.settings}
                history={mv.history}
                backups={mv.backups}
                onUpdateSettings={mv.updateSettings}
                onClearHistory={mv.clearHistory}
                onRestoreBackup={mv.restoreBackup}
                onDeleteBackup={mv.removeBackup}
                onShowToast={mv.showToast}
              />
            )}
          </main>
        </div>
      </div>

      {/* Dedicated Processing Studio Modal */}
      <ProcessingStudioModal
        state={mv.progressState}
        onCancel={mv.cancelActiveOperation}
      />

      {/* Advanced Save Workflow Modal */}
      <AdvancedSaveModal
        open={mv.saveDialogState.open}
        sourceFile={mv.saveDialogState.sourceFile}
        forcedExt={mv.saveDialogState.forcedExt}
        settings={mv.settings}
        onDismiss={mv.closeSaveDialog}
        onConfirm={(req) => {
          const cb = mv.saveDialogState.onConfirm;
          mv.closeSaveDialog();
          cb?.(req);
        }}
      />

      {/* Toast Notification */}
      {mv.toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-3 px-4 py-3 rounded-xl shadow-xl text-xs font-medium border ${
            mv.toast.isError
              ? 'bg-rose-950/90 border-rose-500/40 text-rose-100'
              : 'bg-slate-900/90 border-white/15 text-slate-100'
          }`}
        >
          <span>{mv.toast.message}</span>
          <button
            type="button"
            onClick={mv.dismissToast}
            aria-label="Dismiss message"
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
