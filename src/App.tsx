import { useEffect } from 'react';

import { ErrorsDrawer } from '@/components/ErrorsDrawer';
import { Sidebar } from '@/components/Sidebar';
import { TitleBar } from '@/components/TitleBar';
import { useAppStore } from '@/store/useAppStore';
import { CleanupView } from '@/views/CleanupView';
import { ExplorerView } from '@/views/ExplorerView';
import { HistoryView } from '@/views/HistoryView';
import { LargeFilesView } from '@/views/LargeFilesView';
import { OptimizerView } from '@/views/OptimizerView';
import { OverviewView } from '@/views/OverviewView';
import { RepairView } from '@/views/RepairView';
import { SecurityView } from '@/views/SecurityView';
import { SettingsView } from '@/views/SettingsView';
import { AboutView } from '@/views/AboutView';

export function App() {
  const activeSection = useAppStore((s) => s.activeSection);
  const initApp = useAppStore((s) => s.initApp);
  const toastMessage = useAppStore((s) => s.toastMessage);
  const activeTaskProgress = useAppStore((s) => s.activeTaskProgress);
  const openErrorsDrawer = useAppStore((s) => s.openErrorsDrawer);

  useEffect(() => {
    void initApp();
  }, [initApp]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        void openErrorsDrawer(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openErrorsDrawer]);

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col aero-shell text-slate-900 dark:text-slate-100">
      <TitleBar />
      <div className="flex-1 min-h-0 flex">
        <Sidebar />
        <main className="flex-1 min-w-0 min-h-0 overflow-y-auto aero-canvas">
          {activeSection === 'overview' && <OverviewView />}
          {activeSection === 'explorer' && <ExplorerView />}
          {activeSection === 'large-files' && <LargeFilesView />}
          {activeSection === 'cleanup' && <CleanupView />}
          {activeSection === 'security' && <SecurityView />}
          {activeSection === 'optimizer' && <OptimizerView />}
          {activeSection === 'repair' && <RepairView />}
          {activeSection === 'history' && <HistoryView />}
          {activeSection === 'settings' && <SettingsView />}
          {activeSection === 'about' && <AboutView />}
        </main>
      </div>
      <ErrorsDrawer />
      {activeTaskProgress && (
        <div
          role="status"
          className="fixed bottom-4 left-64 z-40 px-3.5 py-2 rounded-lg surface-card text-xs font-medium flex items-center gap-2 text-slate-800 dark:text-slate-100 shadow-lg max-w-md"
        >
          <span className="w-2 h-2 rounded-full bg-blue-500 animate-pulse shrink-0" />
          <span className="truncate">{activeTaskProgress.message}</span>
          {activeTaskProgress.percent !== null && (
            <span className="tabular-nums text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
              {activeTaskProgress.percent}%
            </span>
          )}
        </div>
      )}
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-4 right-4 z-50 px-3.5 py-2 rounded-lg bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 text-xs font-medium shadow-lg"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}

export default App;
