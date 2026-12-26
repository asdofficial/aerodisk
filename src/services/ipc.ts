import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { open } from '@tauri-apps/plugin-dialog';

import {
  querySyntheticChildren,
  querySyntheticErrors,
  querySyntheticLargest,
  querySyntheticTreemap,
  SYNTHETIC_DRIVES,
  SYNTHETIC_SCAN_ID,
  SYNTHETIC_SUMMARY,
} from '@/fixtures/syntheticScanFixture';
import {
  SYNTHETIC_OPTIMIZER_SNAPSHOT,
  SYNTHETIC_REPAIR_DIAGNOSTICS,
  SYNTHETIC_SECURITY_REPORT,
} from '@/fixtures/syntheticSecurityOptimizerFixture';
import {
  APP_LICENSE,
  APP_NAME,
  APP_VERSION,
  GITHUB_RELEASES_URL,
  GITHUB_REPO_URL,
} from '@/constants/appMeta';
import type {
  AppInfo,
  AppSettings,
  ApplyTweakRequest,
  UpdateCheckResult,
  AuditLogEntry,
  CancelScanResponse,
  CleanupExecutionReport,
  CleanupPlan,
  CreateCleanupPlanRequest,
  DefenderScanResult,
  DetectionReport,
  DriveInfo,
  ExecuteCleanupRequest,
  FileHashResult,
  LargestItemsQuery,
  NodeChildrenQuery,
  NodeChildrenResponse,
  RepairActionResult,
  RepairDiagnosticsSnapshot,
  RunRepairActionRequest,
  ScanCompletedEvent,
  ScanErrorsPage,
  ScanProgressEvent,
  ScanStartedResponse,
  ScanSummary,
  SecurityAuditReport,
  StartScanRequest,
  StorageNodeDto,
  SystemOptimizerSnapshot,
  TaskProgressEvent,
  TreemapResponse,
  TweakActionResult,
} from '@/types/ipc';

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export const ipcClient = {
  async listDrives(useSynthetic: boolean): Promise<DriveInfo[]> {
    if (isTauriRuntime()) {
      return invoke<DriveInfo[]>('list_drives');
    }
    return useSynthetic ? SYNTHETIC_DRIVES : [];
  },

  async pickDirectory(): Promise<string | null> {
    if (!isTauriRuntime()) return null;
    const selected = await open({ directory: true, multiple: false });
    return typeof selected === 'string' ? selected : null;
  },

  async startScan(request: StartScanRequest): Promise<ScanStartedResponse> {
    if (!isTauriRuntime()) {
      throw new Error('Native Tauri backend is not connected in browser preview mode.');
    }
    return invoke<ScanStartedResponse>('start_scan', { request });
  },

  async cancelScan(scanId: string): Promise<CancelScanResponse> {
    if (!isTauriRuntime()) {
      return { scanId, cancelled: false };
    }
    return invoke<CancelScanResponse>('cancel_scan', { scanId });
  },

  async getScanSummary(scanId: string, useSynthetic: boolean): Promise<ScanSummary> {
    if (isTauriRuntime()) {
      return invoke<ScanSummary>('get_scan_summary', { scanId });
    }
    if (useSynthetic && scanId === SYNTHETIC_SCAN_ID) {
      return SYNTHETIC_SUMMARY;
    }
    throw new Error('Scan summary not available.');
  },

  async getNodeChildren(
    query: NodeChildrenQuery,
    useSynthetic: boolean,
  ): Promise<NodeChildrenResponse> {
    if (isTauriRuntime()) {
      return invoke<NodeChildrenResponse>('get_node_children', { query });
    }
    if (useSynthetic && query.scanId === SYNTHETIC_SCAN_ID) {
      return querySyntheticChildren(query);
    }
    throw new Error('Scan index not available.');
  },

  async getLargestFiles(
    query: LargestItemsQuery,
    useSynthetic: boolean,
  ): Promise<StorageNodeDto[]> {
    if (isTauriRuntime()) {
      return invoke<StorageNodeDto[]>('get_largest_files', { query });
    }
    if (useSynthetic && query.scanId === SYNTHETIC_SCAN_ID) {
      return querySyntheticLargest('file', query);
    }
    return [];
  },

  async getLargestFolders(
    query: LargestItemsQuery,
    useSynthetic: boolean,
  ): Promise<StorageNodeDto[]> {
    if (isTauriRuntime()) {
      return invoke<StorageNodeDto[]>('get_largest_folders', { query });
    }
    if (useSynthetic && query.scanId === SYNTHETIC_SCAN_ID) {
      return querySyntheticLargest('directory', query);
    }
    return [];
  },

  async getTreemapNodes(
    scanId: string,
    nodeId: number,
    maxItems: number,
    useSynthetic: boolean,
  ): Promise<TreemapResponse> {
    if (isTauriRuntime()) {
      return invoke<TreemapResponse>('get_treemap_nodes', { scanId, nodeId, maxItems });
    }
    if (useSynthetic && scanId === SYNTHETIC_SCAN_ID) {
      return querySyntheticTreemap(nodeId, maxItems);
    }
    throw new Error('Treemap data not available.');
  },

  async getScanErrors(
    scanId: string,
    offset: number,
    limit: number,
    useSynthetic: boolean,
  ): Promise<ScanErrorsPage> {
    if (isTauriRuntime()) {
      return invoke<ScanErrorsPage>('get_scan_errors', { scanId, offset, limit });
    }
    if (useSynthetic && scanId === SYNTHETIC_SCAN_ID) {
      return querySyntheticErrors(offset, limit);
    }
    return { scanId, totalCount: 0, items: [] };
  },

  async revealInExplorer(path: string): Promise<void> {
    if (isTauriRuntime()) {
      await invoke('reveal_in_explorer', { path });
    }
  },

  async openContainingFolder(path: string): Promise<void> {
    if (isTauriRuntime()) {
      await invoke('open_containing_folder', { path });
    }
  },

  async getScanDetections(scanId: string, useSynthetic: boolean): Promise<DetectionReport> {
    if (isTauriRuntime()) {
      return invoke<DetectionReport>('get_scan_detections', { scanId });
    }
    if (useSynthetic && scanId === SYNTHETIC_SCAN_ID) {
      return {
        scanId,
        categories: [
          { category: 'development', label: 'Development & Tooling', totalAllocatedBytes: 4.6 * 1024 ** 3, findingCount: 1 },
          { category: 'aiCreative', label: 'AI & Creative Workloads', totalAllocatedBytes: 37 * 1024 ** 3, findingCount: 2 },
          { category: 'windows', label: 'Windows & System', totalAllocatedBytes: 36 * 1024 ** 3, findingCount: 3 },
        ],
        findings: [
          {
            ruleId: 'dev.pkg_caches',
            ruleVersion: '1.0.0',
            displayName: 'JavaScript Package Manager Cache (npm/pnpm/Yarn)',
            category: 'development',
            confidence: 'high',
            safetyLevel: 'lowRisk',
            explanation: 'Regenerable package download cache used by Node.js package managers.',
            recommendedAction: 'Safe to clean when no package install is running.',
            cleanupEligible: true,
            preconditions: ['No active npm/pnpm/yarn install'],
            exclusions: [],
            consequences: 'Packages will be re-downloaded on future installs.',
            requiresAppShutdown: null,
            nodeId: 43,
            path: 'C:\\Users\\dior\\AppData\\Local\\npm-cache',
            allocatedBytes: 4.6 * 1024 ** 3,
            logicalBytes: 4.6 * 1024 ** 3,
            fileCount: 18200,
          },
          {
            ruleId: 'win.winsxs',
            ruleVersion: '1.0.0',
            displayName: 'Windows Component Store (WinSxS)',
            category: 'windows',
            confidence: 'high',
            safetyLevel: 'protected',
            explanation: 'Stores Windows component versions and servicing backups.',
            recommendedAction: 'Use Windows Disk Cleanup or DISM instead of direct deletion.',
            cleanupEligible: false,
            preconditions: [],
            exclusions: ['Never delete directly'],
            consequences: 'Direct deletion can corrupt Windows servicing.',
            requiresAppShutdown: null,
            nodeId: 60,
            path: 'C:\\Windows\\WinSxS',
            allocatedBytes: 14 * 1024 ** 3,
            logicalBytes: 18 * 1024 ** 3,
            fileCount: 41200,
          },
        ],
      };
    }
    return { scanId, findings: [], categories: [] };
  },

  async createCleanupPlan(request: CreateCleanupPlanRequest): Promise<CleanupPlan> {
    if (!isTauriRuntime()) {
      throw new Error('Cleanup planning requires the native Tauri backend.');
    }
    return invoke<CleanupPlan>('create_cleanup_plan_cmd', { request });
  },

  async executeCleanupPlan(request: ExecuteCleanupRequest): Promise<CleanupExecutionReport> {
    if (!isTauriRuntime()) {
      throw new Error('Cleanup execution requires the native Tauri backend.');
    }
    return invoke<CleanupExecutionReport>('execute_cleanup_plan_cmd', { request });
  },

  async getScanHistory(): Promise<ScanSummary[]> {
    if (!isTauriRuntime()) return [];
    return invoke<ScanSummary[]>('get_scan_history');
  },

  async deleteScanHistoryEntry(scanId: string): Promise<void> {
    if (isTauriRuntime()) {
      await invoke('delete_scan_history_entry', { scanId });
    }
  },

  async getAuditLogs(): Promise<AuditLogEntry[]> {
    if (!isTauriRuntime()) return [];
    return invoke<AuditLogEntry[]>('get_audit_logs');
  },

  async getSettings(): Promise<AppSettings | null> {
    if (!isTauriRuntime()) return null;
    return invoke<AppSettings>('get_settings');
  },

  async saveSettings(settings: AppSettings): Promise<void> {
    if (isTauriRuntime()) {
      await invoke('save_settings', { settings });
    }
  },

  async getAppInfo(): Promise<AppInfo> {
    if (isTauriRuntime()) {
      return invoke<AppInfo>('get_app_info');
    }
    return {
      name: APP_NAME,
      version: APP_VERSION,
      repository: GITHUB_REPO_URL,
      license: APP_LICENSE,
      targetOs: 'windows',
      targetArch: 'x86_64',
    };
  },

  async openExternalUrl(url: string): Promise<void> {
    const allowed =
      url === GITHUB_REPO_URL ||
      url.startsWith(`${GITHUB_REPO_URL}/`) ||
      url.startsWith(`${GITHUB_REPO_URL}#`);
    if (!allowed) {
      throw new Error('Only official AeroDisk GitHub URLs are permitted.');
    }
    if (isTauriRuntime()) {
      await invoke('open_external_url', { url });
      return;
    }
    if (typeof window !== 'undefined') {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  },

  async checkForUpdates(): Promise<UpdateCheckResult> {
    if (isTauriRuntime()) {
      return invoke<UpdateCheckResult>('check_for_updates');
    }
    return {
      currentVersion: APP_VERSION,
      latestVersion: APP_VERSION,
      updateAvailable: false,
      releaseUrl: GITHUB_RELEASES_URL,
      downloadUrl: null,
      checksumsUrl: `${GITHUB_RELEASES_URL}/latest/download/SHA256SUMS.txt`,
      expectedSha256: null,
      authenticodeNote:
        'Build open-source GitHub Releases belum ditandatangani sertifikat EV/Authenticode berbayar. Verifikasi SHA-256 terhadap SHA256SUMS.txt sebelum menjalankan file unduhan.',
      publishedAt: null,
      releaseNotes: null,
      checkedAt: new Date().toISOString(),
    };
  },

  async runSecurityAudit(useSynthetic: boolean): Promise<SecurityAuditReport> {
    if (isTauriRuntime()) {
      return invoke<SecurityAuditReport>('run_security_audit');
    }
    if (useSynthetic) {
      return SYNTHETIC_SECURITY_REPORT;
    }
    throw new Error('Security Guard memerlukan aplikasi desktop AeroDisk.');
  },

  async scanFileWithDefender(path: string): Promise<DefenderScanResult> {
    if (!isTauriRuntime()) {
      throw new Error('Windows Defender scan hanya tersedia di aplikasi desktop AeroDisk.');
    }
    return invoke<DefenderScanResult>('scan_file_with_defender', { path });
  },

  async computeFileHash(path: string): Promise<FileHashResult> {
    if (!isTauriRuntime()) {
      throw new Error('Perhitungan SHA-256 hanya tersedia di aplikasi desktop AeroDisk.');
    }
    return invoke<FileHashResult>('compute_file_hash', { path });
  },

  async revealSecurityPath(path: string): Promise<void> {
    if (isTauriRuntime()) {
      await invoke('reveal_security_path', { path });
    }
  },

  async getSystemOptimizerState(useSynthetic: boolean): Promise<SystemOptimizerSnapshot> {
    if (isTauriRuntime()) {
      return invoke<SystemOptimizerSnapshot>('get_system_optimizer_state');
    }
    if (useSynthetic) {
      return SYNTHETIC_OPTIMIZER_SNAPSHOT;
    }
    throw new Error('System Optimizer memerlukan aplikasi desktop AeroDisk.');
  },

  async applySystemTweak(request: ApplyTweakRequest): Promise<TweakActionResult> {
    if (!isTauriRuntime()) {
      throw new Error('Menerapkan tweak Windows hanya tersedia di aplikasi desktop AeroDisk.');
    }
    return invoke<TweakActionResult>('apply_system_tweak', { request });
  },

  async restoreSystemTweak(tweakId: string): Promise<TweakActionResult> {
    if (!isTauriRuntime()) {
      throw new Error('Mengembalikan tweak Windows hanya tersedia di aplikasi desktop AeroDisk.');
    }
    return invoke<TweakActionResult>('restore_system_tweak', { tweakId });
  },

  async getSystemRepairDiagnostics(useSynthetic: boolean): Promise<RepairDiagnosticsSnapshot> {
    if (isTauriRuntime()) {
      return invoke<RepairDiagnosticsSnapshot>('get_system_repair_diagnostics');
    }
    if (useSynthetic) {
      return SYNTHETIC_REPAIR_DIAGNOSTICS;
    }
    throw new Error('System Repair memerlukan aplikasi desktop AeroDisk.');
  },

  async runRepairAction(request: RunRepairActionRequest): Promise<RepairActionResult> {
    if (!isTauriRuntime()) {
      throw new Error('Menjalankan alat perbaikan Windows hanya tersedia di aplikasi desktop AeroDisk.');
    }
    return invoke<RepairActionResult>('run_repair_action', { request });
  },

  async subscribeScanEvents(handlers: {
    onProgress: (ev: ScanProgressEvent) => void;
    onComplete: (ev: ScanCompletedEvent) => void;
    onError: (err: { code: string; message: string }) => void;
  }): Promise<() => void> {
    if (!isTauriRuntime()) {
      return () => {};
    }
    const unsubs: UnlistenFn[] = [];
    unsubs.push(await listen<ScanProgressEvent>('scan:progress', (e) => handlers.onProgress(e.payload)));
    unsubs.push(await listen<ScanCompletedEvent>('scan:complete', (e) => handlers.onComplete(e.payload)));
    unsubs.push(await listen<{ code: string; message: string }>('scan:error', (e) => handlers.onError(e.payload)));
    return () => {
      unsubs.forEach((u) => u());
    };
  },

  async subscribeTaskProgress(
    onProgress: (ev: TaskProgressEvent) => void,
  ): Promise<() => void> {
    if (!isTauriRuntime()) {
      return () => {};
    }
    const unsub = await listen<TaskProgressEvent>('task:progress', (e) => onProgress(e.payload));
    return () => {
      unsub();
    };
  },
};
