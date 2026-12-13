import {
  Files,
  FolderTree,
  History,
  Info,
  LayoutDashboard,
  Moon,
  Settings,
  ShieldCheck,
  Sun,
} from 'lucide-react';

import { useAppStore } from '@/store/useAppStore';
import type { NavSection } from '@/types/ipc';

const NAV_ITEMS: { id: NavSection; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'explorer', label: 'Storage Explorer', icon: FolderTree },
  { id: 'large-files', label: 'Large Files', icon: Files },
  { id: 'cleanup', label: 'Cleanup', icon: ShieldCheck },
  { id: 'history', label: 'History', icon: History },
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'about', label: 'About', icon: Info },
];

export function Sidebar() {
  const activeSection = useAppStore((s) => s.activeSection);
  const setActiveSection = useAppStore((s) => s.setActiveSection);
  const theme = useAppStore((s) => s.theme);
  const toggleTheme = useAppStore((s) => s.toggleTheme);
  const scanStatus = useAppStore((s) => s.scanStatus);
  const detectionReport = useAppStore((s) => s.detectionReport);

  const eligibleCount =
    detectionReport?.findings.filter(
      (f) => f.cleanupEligible && f.safetyLevel !== 'protected',
    ).length ?? 0;

  return (
    <aside className="w-60 shrink-0 border-r border-slate-900/[0.08] dark:border-white/[0.07] bg-[#F3F5F8] dark:bg-[#0E1117] flex flex-col justify-between select-none">
      <nav className="p-3 space-y-1" aria-label="Primary navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveSection(item.id)}
              className={`group relative w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-600 ${
                active
                  ? 'bg-white text-slate-900 shadow-xs border border-slate-900/[0.06] dark:bg-white/[0.08] dark:text-white dark:border-white/[0.08]'
                  : 'text-slate-600 hover:bg-slate-900/[0.04] hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.04] dark:hover:text-slate-100 border border-transparent'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${
                  active ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'
                }`}
              />
              <span className="truncate">{item.label}</span>
              {item.id === 'overview' && scanStatus === 'running' && (
                <span className="ml-auto w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
              )}
              {item.id === 'cleanup' && eligibleCount > 0 && (
                <span className="ml-auto px-1.5 py-0.5 rounded-full text-[10px] font-semibold tabular-nums bg-blue-600/15 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300">
                  {eligibleCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-900/[0.08] dark:border-white/[0.07]">
        <div
          role="group"
          aria-label="Color theme"
          className="grid grid-cols-2 gap-1 p-1 rounded-lg surface-recessed"
        >
          <button
            type="button"
            onClick={() => theme !== 'light' && toggleTheme()}
            aria-pressed={theme === 'light'}
            className={`flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
              theme === 'light'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <Sun className="w-3.5 h-3.5" />
            Light
          </button>
          <button
            type="button"
            onClick={() => theme !== 'dark' && toggleTheme()}
            aria-pressed={theme === 'dark'}
            className={`flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
              theme === 'dark'
                ? 'bg-[#1C2330] text-slate-100 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Moon className="w-3.5 h-3.5" />
            Dark
          </button>
        </div>
      </div>
    </aside>
  );
}
