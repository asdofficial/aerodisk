import { Minus, Plus, Shield } from 'lucide-react';

import { ToggleSwitch } from '@/components/ui/ToggleSwitch';
import { useAppStore } from '@/store/useAppStore';
import type { ThemeMode } from '@/types/ipc';

const SPEED_PRESETS = [
  { label: 'Eco', workers: 2 },
  { label: 'Balanced', workers: 4 },
  { label: 'Fast', workers: 8 },
];

const THEME_CARDS: {
  id: ThemeMode;
  name: string;
  desc: string;
  bgPreview: string;
  accentPreview: string;
}[] = [
  {
    id: 'light',
    name: 'Nordic Light',
    desc: 'Clean daylight workspace',
    bgPreview: 'bg-[#F8FAFC] border-slate-300',
    accentPreview: 'bg-blue-600',
  },
  {
    id: 'dark',
    name: 'Graphite Dark',
    desc: 'Balanced low-glare slate',
    bgPreview: 'bg-[#11151C] border-slate-700',
    accentPreview: 'bg-blue-500',
  },
  {
    id: 'telemetry',
    name: 'Telemetry Deck',
    desc: 'Precision grid & signal emerald',
    bgPreview: 'bg-[#0B0E13] border-emerald-500/40',
    accentPreview: 'bg-emerald-500',
  },
  {
    id: 'carbon',
    name: 'Obsidian Carbon',
    desc: 'Pitch carbon & warm amber',
    bgPreview: 'bg-[#08090B] border-amber-500/40',
    accentPreview: 'bg-amber-500',
  },
];

export function SettingsView() {
  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const scanOptions = useAppStore((s) => s.scanOptions);
  const updateScanOptions = useAppStore((s) => s.updateScanOptions);
  const redactUsernameInExports = useAppStore((s) => s.redactUsernameInExports);
  const setRedactUsernameInExports = useAppStore((s) => s.setRedactUsernameInExports);

  return (
    <div className="p-6 space-y-5 max-w-3xl mx-auto">
      <section className="surface-card rounded-xl p-5 space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Appearance</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Choose a precision surface theme for AeroDisk.
          </p>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {THEME_CARDS.map((card) => {
            const active = theme === card.id;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => setTheme(card.id)}
                className={`text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                  active
                    ? 'border-blue-500 dark:border-emerald-500/60 bg-slate-900/[0.03] dark:bg-white/[0.04]'
                    : 'aero-border hover:bg-slate-900/[0.02] dark:hover:bg-white/[0.02]'
                }`}
              >
                <div className={`h-8 rounded-md border mb-2 p-1.5 flex items-center gap-1.5 ${card.bgPreview}`}>
                  <span className={`w-2.5 h-2.5 rounded-full ${card.accentPreview}`} />
                  <span className="h-1.5 w-8 rounded-full bg-slate-400/40" />
                </div>
                <div className="text-xs font-semibold text-slate-900 dark:text-white">{card.name}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{card.desc}</div>
              </button>
            );
          })}
        </div>
      </section>

      <section className="surface-card rounded-xl p-5 space-y-4">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Scanning</h2>

        <ToggleSwitch
          label="Include hidden files and folders"
          description="Show system and hidden items during drive scans."
          checked={scanOptions.includeHidden}
          onChange={(v) => updateScanOptions({ includeHidden: v })}
        />

        <ToggleSwitch
          label="Avoid double-counting linked files"
          description="Turn off for slightly faster scans on very large drives."
          checked={scanOptions.detectHardlinks}
          onChange={(v) => updateScanOptions({ detectHardlinks: v })}
        />

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div>
            <div className="text-[13px] font-medium text-slate-900 dark:text-slate-100">
              Scan speed
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Choose how many folders to scan at once.
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg p-1 surface-recessed">
              {SPEED_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => updateScanOptions({ maxWorkers: p.workers })}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                    scanOptions.maxWorkers === p.workers
                      ? 'bg-white dark:bg-[#1C2330] text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="inline-flex items-center gap-1 rounded-lg surface-recessed px-1.5 py-1">
              <button
                type="button"
                aria-label="Decrease scan workers"
                onClick={() => updateScanOptions({ maxWorkers: scanOptions.maxWorkers - 1 })}
                className="p-1 rounded hover:bg-slate-200 dark:hover:bg-white/[0.08] cursor-pointer"
              >
                <Minus className="w-3 h-3" />
              </button>
              <span className="w-6 text-center text-xs font-semibold tabular-nums">
                {scanOptions.maxWorkers}
              </span>
              <button
                type="button"
                aria-label="Increase scan workers"
                onClick={() => updateScanOptions({ maxWorkers: scanOptions.maxWorkers + 1 })}
                className="p-1 rounded hover:bg-slate-200 dark:hover:bg-white/[0.08] cursor-pointer"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-slate-900/[0.06] dark:border-white/[0.06] text-xs">
          <span className="text-slate-700 dark:text-slate-300 font-medium">
            Skip system shortcuts &amp; links
          </span>
          <span className="text-slate-500 dark:text-slate-400">
            Always on to prevent scan loops
          </span>
        </div>
      </section>

      <section className="surface-card rounded-xl p-5 space-y-4">
        <h2 className="text-sm font-semibold flex items-center gap-2 text-slate-900 dark:text-white">
          <Shield className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          Privacy
        </h2>

        <ToggleSwitch
          label="Hide username in exported reports"
          description="Replaces your Windows account name when saving local reports."
          checked={redactUsernameInExports}
          onChange={setRedactUsernameInExports}
        />

        <p className="text-xs text-slate-500 dark:text-slate-400">
          AeroDisk runs completely offline on your device without telemetry, cloud sync, or
          administrator privileges.
        </p>
      </section>
    </div>
  );
}
