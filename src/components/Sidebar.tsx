import {
  Activity,
  Files,
  FolderTree,
  Gauge,
  History,
  Info,
  LayoutDashboard,
  Moon,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Terminal,
  Wrench,
} from 'lucide-react';

import { useAppStore } from '@/store/useAppStore';
import type { NavSection, ThemeMode } from '@/types/ipc';

const NAV_ITEMS: { id: NavSection; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'explorer', label: 'Storage Explorer', icon: FolderTree },
  { id: 'large-files', label: 'Large Files', icon: Files },
  { id: 'cleanup', label: 'Cleanup', icon: ShieldCheck },
  { id: 'security', label: 'Security Guard', icon: ShieldAlert },
  { id: 'optimizer', label: 'System Optimizer', icon: Gauge },
  { id: 'repair', label: 'System Repair', icon: Wrench },
  { id: 'history', label: 'History', icon: History },
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'about', label: 'About', icon: Info },
];

const THEME_BUTTONS: { id: ThemeMode; label: string; icon: typeof Sun; dot: string }[] = [
  { id: 'light', label: 'Light', icon: Sun, dot: 'bg-blue-500' },
  { id: 'dark', label: 'Dark', icon: Moon, dot: 'bg-slate-400' },
  { id: 'telemetry', label: 'Telemetry', icon: Activity, dot: 'bg-emerald-400' },
  { id: 'carbon', label: 'Carbon', icon: Terminal, dot: 'bg-amber-400' },
];

export function Sidebar() {
  const activeSection = useAppStore((s) => s.activeSection);
  const setActiveSection = useAppStore((s) => s.setActiveSection);
  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const scanStatus = useAppStore((s) => s.scanStatus);
  const detectionReport = useAppStore((s) => s.detectionReport);
  const securityReport = useAppStore((s) => s.securityReport);
  const repairDiagnostics = useAppStore((s) => s.repairDiagnostics);

  const eligibleCount =
    detectionReport?.findings.filter(
      (f) => f.cleanupEligible && f.safetyLevel !== 'protected',
    ).length ?? 0;

  const securityAlertCount = securityReport
    ? securityReport.summary.highRiskCount + securityReport.summary.mediumRiskCount
    : 0;

  const repairAlertCount = repairDiagnostics
    ? repairDiagnostics.bsodCount30d +
      repairDiagnostics.unexpectedShutdownCount30d +
      repairDiagnostics.diskErrorCount30d
    : 0;

  return (
    <aside className="w-60 shrink-0 border-r aero-border aero-chrome flex flex-col justify-between select-none">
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
                <span className="ml-auto px-1.5 py-0.5 rounded-full text-[10px] font-semibold tabular-nums aero-accent-badge">
                  {eligibleCount}
                </span>
              )}
              {item.id === 'security' && securityAlertCount > 0 && (
                <span className="ml-auto px-1.5 py-0.5 rounded-full text-[10px] font-semibold tabular-nums bg-red-500/20 text-red-600 dark:text-red-300">
                  {securityAlertCount}
                </span>
              )}
              {item.id === 'repair' && repairAlertCount > 0 && (
                <span className="ml-auto px-1.5 py-0.5 rounded-full text-[10px] font-semibold tabular-nums bg-amber-500/20 text-amber-700 dark:text-amber-300">
                  {repairAlertCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t aero-border">
        <div
          role="group"
          aria-label="Color theme"
          className="grid grid-cols-2 gap-1 p-1 rounded-lg surface-recessed"
        >
          {THEME_BUTTONS.map((btn) => {
            const Icon = btn.icon;
            const active = theme === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                onClick={() => setTheme(btn.id)}
                aria-pressed={active}
                className={`flex items-center justify-center gap-1.5 py-1.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-white text-slate-900 dark:bg-[#1C2330] dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${btn.dot}`} />
                <Icon className="w-3 h-3" />
                <span>{btn.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </aside>
  );
}
