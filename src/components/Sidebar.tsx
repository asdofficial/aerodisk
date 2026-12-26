import {
  Files,
  FolderTree,
  Gauge,
  History,
  Info,
  LayoutDashboard,
  Monitor,
  Moon,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Wrench,
} from 'lucide-react';

import { useAppStore } from '@/store/useAppStore';
import type { NavSection, ThemeMode } from '@/types/ipc';

const NAV_ITEMS: { id: NavSection; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Ringkasan', icon: LayoutDashboard },
  { id: 'explorer', label: 'Jelajah Folder', icon: FolderTree },
  { id: 'large-files', label: 'File Besar', icon: Files },
  { id: 'cleanup', label: 'Pembersihan', icon: ShieldCheck },
  { id: 'security', label: 'Security Guard', icon: ShieldAlert },
  { id: 'optimizer', label: 'System Optimizer', icon: Gauge },
  { id: 'repair', label: 'System Repair', icon: Wrench },
  { id: 'history', label: 'Riwayat', icon: History },
  { id: 'settings', label: 'Pengaturan', icon: Settings },
  { id: 'about', label: 'Tentang', icon: Info },
];

const THEME_BUTTONS: { id: ThemeMode; label: string; icon: typeof Sun }[] = [
  { id: 'system', label: 'Sistem', icon: Monitor },
  { id: 'dark', label: 'Gelap', icon: Moon },
  { id: 'light', label: 'Terang', icon: Sun },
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
    <aside className="w-56 shrink-0 border-r aero-border aero-chrome flex flex-col justify-between select-none">
      <nav className="p-2.5 space-y-0.5" aria-label="Navigasi utama">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveSection(item.id)}
              className={`group relative w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[13px] font-medium cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-600 ${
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

      <div className="p-2.5 border-t aero-border">
        <div
          role="group"
          aria-label="Pilih tema warna"
          className="grid grid-cols-3 gap-1 p-1 rounded-lg surface-recessed"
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
                className={`flex items-center justify-center gap-1 py-1.5 rounded-md text-[11px] font-medium cursor-pointer ${
                  active
                    ? 'bg-white text-slate-900 dark:bg-[#1C2330] dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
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
