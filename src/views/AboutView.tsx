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
    title: 'GitHub Repository',
    subtitle: 'asdofficial/aerodisk',
    url: GITHUB_REPO_URL,
    icon: GitBranch,
  },
  {
    title: 'Releases & Updates',
    subtitle: 'Download latest builds and verify SHA-256 checksums',
    url: GITHUB_RELEASES_URL,
    icon: Package,
  },
  {
    title: 'Documentation',
    subtitle: 'Architecture, safety policy, and usage guide',
    url: GITHUB_DOCS_URL,
    icon: BookOpen,
  },
  {
    title: 'Changelog',
    subtitle: 'Release history and version notes',
    url: GITHUB_CHANGELOG_URL,
    icon: History,
  },
  {
    title: 'Report a Bug or Request Feature',
    subtitle: 'Open an issue on GitHub',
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
    const info = `${APP_NAME} v${version} · ${archLabel} · ${APP_LICENSE} License · Offline Local Build`;
    try {
      await navigator.clipboard.writeText(info);
      showToast('Copied system info to clipboard');
    } catch {
      showToast('Clipboard unavailable');
    }
  };

  const openLink = async (url: string) => {
    try {
      await ipcClient.openExternalUrl(url);
    } catch {
      showToast('Could not open link');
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
      setUpdateError('Could not check for updates right now. Check your connection and try again.');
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
              <span className="px-2 py-0.5 rounded-full text-xs font-semibold tabular-nums bg-blue-600/15 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300">
                v{version}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{APP_TAGLINE}</p>
            <div className="flex items-center gap-2 mt-2 text-[11px] text-slate-500 dark:text-slate-400">
              <span>{archLabel}</span>
              <span>·</span>
              <span>{APP_LICENSE} License</span>
              <span>·</span>
              <span>by {APP_AUTHOR}</span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={copySystemInfo}
          className="shrink-0 h-8 px-3 rounded-lg border border-slate-900/[0.1] dark:border-white/[0.1] text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
        >
          <Copy className="w-3.5 h-3.5" />
          Copy System Info
        </button>
      </section>

      {/* Software Updates */}
      <section className="surface-card rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Software Updates
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              AeroDisk only checks GitHub Releases when you ask.
            </p>
          </div>
          <button
            type="button"
            disabled={checkingUpdate}
            onClick={() => void handleCheckUpdates()}
            className="h-8 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdate ? 'animate-spin' : ''}`} />
            {checkingUpdate ? 'Checking…' : 'Check for Updates'}
          </button>
        </div>

        {updateError && (
          <div className="rounded-lg border border-red-500/25 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{updateError}</span>
          </div>
        )}

        {updateResult && !updateResult.updateAvailable && (
          <div className="rounded-lg surface-recessed p-3 text-xs flex items-center gap-2 text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>You&apos;re up to date (v{updateResult.currentVersion}).</span>
          </div>
        )}

        {updateResult && updateResult.updateAvailable && (
          <div className="rounded-lg border border-blue-500/30 bg-blue-500/10 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-blue-900 dark:text-blue-200">
                AeroDisk v{updateResult.latestVersion} is available
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void openLink(updateResult.releaseUrl)}
                  className="h-7 px-2.5 rounded-md border border-blue-600/30 text-[11px] font-medium text-blue-800 dark:text-blue-200 hover:bg-blue-500/10 cursor-pointer"
                >
                  Release Notes
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void openLink(updateResult.downloadUrl ?? updateResult.releaseUrl)
                  }
                  className="h-7 px-3 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3 h-3" />
                  Download Update
                </button>
              </div>
            </div>
            {updateResult.releaseNotes && (
              <p className="text-[11px] text-slate-600 dark:text-slate-300 whitespace-pre-line">
                {updateResult.releaseNotes}
              </p>
            )}
          </div>
        )}
      </section>

      {/* GitHub & Support Links */}
      <section className="surface-card rounded-xl p-5 space-y-3">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
          Links &amp; Support
        </h2>
        <div className="divide-y divide-slate-900/[0.06] dark:divide-white/[0.06]">
          {LINKS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.title}
                type="button"
                onClick={() => void openLink(item.url)}
                className="w-full py-3 flex items-center justify-between gap-4 text-left hover:bg-slate-900/[0.02] dark:hover:bg-white/[0.03] px-2 -mx-2 rounded-lg transition-colors cursor-pointer"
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
          Built for Safety &amp; Privacy
        </h2>
        <div className="space-y-2.5 text-xs text-slate-600 dark:text-slate-400">
          <div className="flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <span>
              100% offline execution. Your file names, paths, and scan history never leave your
              device.
            </span>
          </div>
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
            <span>
              Protected Windows system folders, Git repositories, and personal documents are blocked
              from cleanup.
            </span>
          </div>
        </div>
      </section>

      <footer className="text-center text-[11px] text-slate-500 dark:text-slate-400 py-1">
        © 2026 {APP_AUTHOR} · Licensed under the {APP_LICENSE} License
      </footer>
    </div>
  );
}
