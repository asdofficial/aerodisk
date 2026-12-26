import { Minus, Plus, Shield } from 'lucide-react';

import { ToggleSwitch } from '@/components/ui/ToggleSwitch';
import { useAppStore } from '@/store/useAppStore';
import type { ThemeMode } from '@/types/ipc';

const SPEED_PRESETS = [
  { label: 'Hemat', workers: 2 },
  { label: 'Seimbang', workers: 4 },
  { label: 'Cepat', workers: 8 },
];

const THEME_CARDS: {
  id: ThemeMode;
  name: string;
  desc: string;
  bgPreview: string;
  accentPreview: string;
}[] = [
  {
    id: 'system',
    name: 'Ikuti Sistem',
    desc: 'Otomatis ikut Windows (fallback Dark Mode)',
    bgPreview: 'bg-gradient-to-r from-[#101319] via-[#101319] to-[#F6F8FB] border-slate-500/40',
    accentPreview: 'bg-blue-500',
  },
  {
    id: 'dark',
    name: 'Dark Mode',
    desc: 'Graphite netral nyaman di mata',
    bgPreview: 'bg-[#101319] border-slate-700',
    accentPreview: 'bg-blue-500',
  },
  {
    id: 'light',
    name: 'Light Mode',
    desc: 'Terang bersih untuk siang hari',
    bgPreview: 'bg-[#F6F8FB] border-slate-300',
    accentPreview: 'bg-blue-600',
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
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Tampilan</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Atur tema AeroDisk dengan aksen khas Cobalt Blue.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {THEME_CARDS.map((card) => {
            const active = theme === card.id;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => setTheme(card.id)}
                className={`text-left p-3 rounded-xl border cursor-pointer ${
                  active
                    ? 'border-blue-600 dark:border-blue-500 bg-blue-500/[0.06] dark:bg-blue-500/[0.1]'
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
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Pemindaian (Scan)</h2>

        <ToggleSwitch
          label="Sertakan file & folder tersembunyi"
          description="Menampilkan item sistem dan tersembunyi saat scan drive."
          checked={scanOptions.includeHidden}
          onChange={(v) => updateScanOptions({ includeHidden: v })}
        />

        <ToggleSwitch
          label="Hindari hitung ganda pada hard-link"
          description="Matikan untuk scan sedikit lebih cepat pada drive sangat besar."
          checked={scanOptions.detectHardlinks}
          onChange={(v) => updateScanOptions({ detectHardlinks: v })}
        />

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div>
            <div className="text-[13px] font-medium text-slate-900 dark:text-slate-100">
              Kecepatan scan
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Jumlah thread pemindai yang berjalan bersamaan.
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg p-1 surface-recessed">
              {SPEED_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => updateScanOptions({ maxWorkers: p.workers })}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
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
                aria-label="Kurangi worker scan"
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
                aria-label="Tambah worker scan"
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
            Lewati shortcut &amp; tautan sistem (reparse point)
          </span>
          <span className="text-slate-500 dark:text-slate-400">
            Selalu aktif demi mencegah loop scan
          </span>
        </div>
      </section>

      <section className="surface-card rounded-xl p-5 space-y-4">
        <h2 className="text-sm font-semibold flex items-center gap-2 text-slate-900 dark:text-white">
          <Shield className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          Privasi &amp; Hak Akses
        </h2>

        <ToggleSwitch
          label="Sembunyikan nama pengguna di laporan ekspor"
          description="Menyamarkan nama akun Windows Anda saat menyimpan laporan lokal."
          checked={redactUsernameInExports}
          onChange={setRedactUsernameInExports}
        />

        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
          AeroDisk bekerja <strong>offline secara default</strong> tanpa telemetri atau sinkronisasi
          cloud; koneksi internet hanya digunakan saat Anda menekan <strong>Cek Update</strong> di
          halaman Tentang (menghubungi GitHub Releases). Pemindaian dan Jelajah Folder berjalan tanpa
          hak Administrator — permintaan UAC hanya muncul saat menjalankan fitur{' '}
          <strong>System Optimizer</strong> atau <strong>System Repair</strong> tingkat sistem.
        </p>
      </section>
    </div>
  );
}
