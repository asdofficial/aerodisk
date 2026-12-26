import { useEffect, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Bug,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  GitBranch,
  History,
  Lock,
  Package,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';

import { AeroDiskLogo } from '@/components/AeroDiskLogo';
import {
  APP_AUTHOR,
  APP_LICENSE,
  APP_NAME,
  APP_TAGLINE,
  APP_VERSION,
  GITHUB_CHANGELOG_URL,
  GITHUB_DOCS_URL,
  GITHUB_ISSUES_URL,
  GITHUB_RELEASES_URL,
  GITHUB_REPO_URL,
} from '@/constants/appMeta';
import { ipcClient } from '@/services/ipc';
import { useAppStore } from '@/store/useAppStore';
import type { AppInfo, UpdateCheckResult } from '@/types/ipc';

const LINKS = [
  {
    title: 'Repositori GitHub',
    subtitle: 'asdofficial/aerodisk',
    url: GITHUB_REPO_URL,
    icon: GitBranch,
  },
  {
    title: 'Rilis & Pembaruan',
    subtitle: 'Unduh versi terbaru dan verifikasi hash SHA-256',
    url: GITHUB_RELEASES_URL,
    icon: Package,
  },
  {
    title: 'Dokumentasi',
    subtitle: 'Arsitektur, kebijakan keamanan, dan panduan pakai',
    url: GITHUB_DOCS_URL,
    icon: BookOpen,
  },
  {
    title: 'Catatan Perubahan (Changelog)',
    subtitle: 'Riwayat rilis dan daftar perbaikan per versi',
    url: GITHUB_CHANGELOG_URL,
    icon: History,
  },
  {
    title: 'Laporkan Bug atau Saran Fitur',
    subtitle: 'Buka issue baru di GitHub',
    url: GITHUB_ISSUES_URL,
    icon: Bug,
  },
];

export function AboutView() {
  const showToast = useAppStore((s) => s.showToast);
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);

  useEffect(() => {
    void ipcClient.getAppInfo().then(setAppInfo).catch(() => {});
  }, []);

  const version = appInfo?.version ?? APP_VERSION;
  const archLabel = appInfo?.targetArch === 'x86_64' ? 'Windows x64' : 'Windows';

  const copySystemInfo = async () => {
    const info = `${APP_NAME} v${version} · ${archLabel} · Lisensi ${APP_LICENSE} · ${APP_AUTHOR}`;
    try {
      await navigator.clipboard.writeText(info);
      showToast('Info sistem disalin ke clipboard');
    } catch {
      showToast('Clipboard tidak tersedia');
    }
  };

  const openLink = async (url: string) => {
    try {
      await ipcClient.openExternalUrl(url);
    } catch {
      showToast('Gagal membuka tautan');
    }
  };

  const handleCheckUpdates = async () => {
    setCheckingUpdate(true);
    setUpdateError(null);
    try {
      const res = await ipcClient.checkForUpdates();
      setUpdateResult(res);
    } catch {
      setUpdateResult(null);
      setUpdateError('Gagal memeriksa pembaruan saat ini. Cek koneksi internet lalu coba lagi.');
    } finally {
      setCheckingUpdate(false);
    }
  };

  return (
    <div className="p-6 space-y-5 max-w-3xl mx-auto">
      {/* Identity Header */}
      <section className="surface-card rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <AeroDiskLogo size={48} />
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
                {APP_NAME}
              </h1>
              <span className="px-2 py-0.5 rounded-full text-xs font-semibold tabular-nums aero-accent-badge">
                v{version}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{APP_TAGLINE}</p>
            <div className="flex items-center gap-2 mt-2 text-[11px] text-slate-500 dark:text-slate-400">
              <span>{archLabel}</span>
              <span>·</span>
              <span>Lisensi {APP_LICENSE}</span>
              <span>·</span>
              <span>{APP_AUTHOR}</span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={copySystemInfo}
          className="shrink-0 h-8 px-3 rounded-lg border border-slate-900/[0.1] dark:border-white/[0.1] text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
        >
          <Copy className="w-3.5 h-3.5" />
          Salin Info Sistem
        </button>
      </section>

      {/* Software Updates */}
      <section className="surface-card rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Pembaruan Aplikasi
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              AeroDisk hanya mengecek GitHub Releases saat Anda menekan tombol di samping.
            </p>
          </div>
          <button
            type="button"
            disabled={checkingUpdate}
            onClick={() => void handleCheckUpdates()}
            className="h-8 px-3.5 rounded-lg aero-accent-btn disabled:opacity-60 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdate ? 'animate-spin' : ''}`} />
            {checkingUpdate ? 'Memeriksa…' : 'Cek Update'}
          </button>
        </div>

        {updateError && (
          <div className="rounded-lg border border-red-500/25 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{updateError}</span>
          </div>
        )}

        {updateResult && !updateResult.updateAvailable && (
          <div className="rounded-lg surface-recessed p-3 text-xs space-y-1.5">
            <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 font-medium">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Aplikasi sudah versi terbaru (v{updateResult.currentVersion}).</span>
            </div>
            {updateResult.authenticodeNote && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {updateResult.authenticodeNote}
              </p>
            )}
          </div>
        )}

        {updateResult && updateResult.updateAvailable && (
          <div className="rounded-lg border border-blue-500/30 bg-blue-500/10 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-blue-900 dark:text-blue-200">
                AeroDisk v{updateResult.latestVersion} tersedia
              </div>
              <div className="flex items-center gap-2">
                {updateResult.checksumsUrl && (
                  <button
                    type="button"
                    onClick={() => void openLink(updateResult.checksumsUrl!)}
                    className="h-7 px-2.5 rounded-md border border-blue-600/30 text-[11px] font-medium text-blue-800 dark:text-blue-200 hover:bg-blue-500/10 cursor-pointer"
                  >
                    SHA256SUMS.txt
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void openLink(updateResult.releaseUrl)}
                  className="h-7 px-2.5 rounded-md border border-blue-600/30 text-[11px] font-medium text-blue-800 dark:text-blue-200 hover:bg-blue-500/10 cursor-pointer"
                >
                  Catatan Rilis
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void openLink(updateResult.downloadUrl ?? updateResult.releaseUrl)
                  }
                  className="h-7 px-3 rounded-md aero-accent-btn text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3 h-3" />
                  Unduh Update
                </button>
              </div>
            </div>
            {updateResult.expectedSha256 && (
              <div className="text-[11px] font-mono text-slate-700 dark:text-slate-300 break-all">
                SHA-256 (AeroDisk.exe): {updateResult.expectedSha256}
              </div>
            )}
            {updateResult.releaseNotes && (
              <p className="text-[11px] text-slate-600 dark:text-slate-300 whitespace-pre-line">
                {updateResult.releaseNotes}
              </p>
            )}
            {updateResult.authenticodeNote && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {updateResult.authenticodeNote}
              </p>
            )}
          </div>
        )}
      </section>

      {/* GitHub & Support Links */}
      <section className="surface-card rounded-xl p-5 space-y-3">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
          Tautan &amp; Dukungan
        </h2>
        <div className="divide-y divide-slate-900/[0.06] dark:divide-white/[0.06]">
          {LINKS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.title}
                type="button"
                onClick={() => void openLink(item.url)}
                className="w-full py-3 flex items-center justify-between gap-4 text-left hover:bg-slate-900/[0.02] dark:hover:bg-white/[0.03] px-2 -mx-2 rounded-lg cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-lg surface-recessed flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {item.title}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {item.subtitle}
                    </div>
                  </div>
                </div>
                <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>
            );
          })}
        </div>
      </section>

      {/* Safety & Privacy */}
      <section className="surface-card rounded-xl p-5 space-y-3">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
          Keamanan &amp; Privasi
        </h2>
        <div className="space-y-2.5 text-xs text-slate-600 dark:text-slate-400">
          <div className="flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <span>
              Offline secara default tanpa telemetri. Nama file, path, dan riwayat scan tidak pernah
              dikirim keluar perangkat (akses GitHub hanya saat tombol Cek Update diklik).
            </span>
          </div>
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
            <span>
              Folder sistem Windows, repositori Git, dan dokumen pribadi dilindungi dari pembersihan.
              Hak Administrator (UAC) hanya diminta saat menjalankan fitur Optimizer atau Repair.
            </span>
          </div>
        </div>
      </section>

      <footer className="text-center text-[11px] text-slate-500 dark:text-slate-400 py-1">
        © 2026 {APP_AUTHOR} · Lisensi {APP_LICENSE}
      </footer>
    </div>
  );
}
