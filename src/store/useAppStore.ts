import { create } from 'zustand';

import { SYNTHETIC_SCAN_ID, SYNTHETIC_SUMMARY } from '@/fixtures/syntheticScanFixture';
import { ipcClient, isTauriRuntime } from '@/services/ipc';
import type {
  AuditLogEntry,
  BreadcrumbItem,
  CleanupExecutionReport,
  CleanupMode,
  CleanupPlan,
  DefenderScanResult,
  DetectionReport,
  DriveInfo,
  NavSection,
  RepairActionResult,
  RepairDiagnosticsSnapshot,
  ResolvedTheme,
  RuntimeMode,
  ScanErrorEntry,
  ScanOptions,
  ScanProgressEvent,
  ScanStatus,
  ScanSummary,
  SecurityAuditReport,
  SortDirection,
  SortField,
  StorageNodeDto,
  SystemOptimizerSnapshot,
  TaskProgressEvent,
  ThemeMode,
  TreemapNodeDto,
} from '@/types/ipc';

interface AppState {
  runtimeMode: RuntimeMode;
  isSyntheticFixtureActive: boolean;
  theme: ThemeMode;
  resolvedTheme: ResolvedTheme;
  activeSection: NavSection;
  activeTaskProgress: TaskProgressEvent | null;

  drives: DriveInfo[];
  drivesLoading: boolean;
  drivesError: string | null;
  selectedDriveId: string | null;
  customTargetPath: string;

  scanOptions: ScanOptions;
  activeScanId: string | null;
  scanStatus: ScanStatus | null;
  scanProgress: ScanProgressEvent | null;
  scanSummary: ScanSummary | null;
  scanError: string | null;

  explorerNodeId: number;
  explorerNode: StorageNodeDto | null;
  explorerBreadcrumbs: BreadcrumbItem[];
  explorerChildren: StorageNodeDto[];
  explorerTotalCount: number;
  explorerExtensions: string[];
  explorerSortBy: SortField;
  explorerSortDir: SortDirection;
  explorerSearch: string;
  explorerExtension: string;
  explorerSelectedNode: StorageNodeDto | null;
  explorerLoading: boolean;

  largestFiles: StorageNodeDto[];
  largestFolders: StorageNodeDto[];
  treemapNodes: TreemapNodeDto[];
  scanErrors: ScanErrorEntry[];
  scanErrorsTotal: number;
  scanErrorsOpen: boolean;

  scanHistory: ScanSummary[];
  detectionReport: DetectionReport | null;
  cleanupPlan: CleanupPlan | null;
  cleanupReport: CleanupExecutionReport | null;
  auditLogs: AuditLogEntry[];
  redactUsernameInExports: boolean;
  toastMessage: string | null;

  securityReport: SecurityAuditReport | null;
  securityLoading: boolean;
  securityError: string | null;
  defenderScanResults: Record<string, DefenderScanResult>;

  optimizerSnapshot: SystemOptimizerSnapshot | null;
  optimizerLoading: boolean;
  optimizerError: string | null;

  repairDiagnostics: RepairDiagnosticsSnapshot | null;
  repairLoading: boolean;
  repairError: string | null;
  repairResults: Record<string, RepairActionResult>;
  activeRepairId: string | null;

  initApp: () => Promise<void>;
  loadDrives: () => Promise<void>;
  selectDrive: (driveId: string) => void;
  setCustomTargetPath: (path: string) => void;
  pickTargetDirectory: () => Promise<void>;
  startScan: (targetOverride?: string) => Promise<void>;
  cancelScan: () => Promise<void>;
  loadSyntheticFixture: () => Promise<void>;
  clearSyntheticFixture: () => void;
  navigateToNode: (nodeId: number) => Promise<void>;
  setExplorerSort: (field: SortField) => Promise<void>;
  setExplorerSearch: (search: string) => Promise<void>;
  setExplorerExtension: (ext: string) => Promise<void>;
  selectNode: (node: StorageNodeDto | null) => void;
  openErrorsDrawer: (open: boolean) => Promise<void>;
  setActiveSection: (section: NavSection) => void;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  runSecurityAudit: () => Promise<void>;
  scanFileWithDefender: (path: string) => Promise<void>;
  loadOptimizerState: () => Promise<void>;
  applySystemTweak: (tweakId: string, confirmed: boolean) => Promise<void>;
  restoreSystemTweak: (tweakId: string) => Promise<void>;
  loadRepairDiagnostics: () => Promise<void>;
  runRepairAction: (actionId: string, confirmed: boolean) => Promise<void>;
  updateScanOptions: (patch: Partial<ScanOptions>) => void;
  setRedactUsernameInExports: (value: boolean) => void;
  deleteScanHistoryEntry: (scanId: string) => Promise<void>;
  refreshAuditLogs: () => Promise<void>;
  showToast: (msg: string) => void;
  createCleanupPlan: (nodeIds: number[], mode: CleanupMode) => Promise<void>;
  executeCleanupPlan: (confirmed: boolean, permanentDeleteConfirmed: boolean) => Promise<void>;
  clearCleanupState: () => void;
}

export function resolveThemeMode(theme: ThemeMode): ResolvedTheme {
  if (theme === 'light') return 'light';
  if (theme === 'dark') return 'dark';
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    try {
      return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  }
  return 'dark';
}

function applyThemeToDom(theme: ThemeMode): ResolvedTheme {
  const resolved = resolveThemeMode(theme);
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', resolved);
    document.documentElement.setAttribute('data-theme-pref', theme);
    document.documentElement.classList.toggle('dark', resolved === 'dark');
  }
  return resolved;
}

export function parseThemeMode(raw: string): ThemeMode {
  if (raw === 'system' || raw === 'light' || raw === 'dark') {
    return raw;
  }
  if (raw === 'telemetry' || raw === 'carbon') {
    return 'dark';
  }
  return 'system';
}

let systemThemeMediaBound = false;

export const useAppStore = create<AppState>((set, get) => ({
  runtimeMode: isTauriRuntime() ? 'tauri' : 'browser-preview',
  isSyntheticFixtureActive: false,
  theme: 'system',
  resolvedTheme: resolveThemeMode('system'),
  activeSection: 'overview',
  activeTaskProgress: null,

  drives: [],
  drivesLoading: false,
  drivesError: null,
  selectedDriveId: null,
  customTargetPath: '',

  scanOptions: {
    includeHidden: true,
    followReparsePoints: false,
    detectHardlinks: true,
    maxWorkers: 4,
  },
  activeScanId: null,
  scanStatus: null,
  scanProgress: null,
  scanSummary: null,
  scanError: null,

  explorerNodeId: 0,
  explorerNode: null,
  explorerBreadcrumbs: [],
  explorerChildren: [],
  explorerTotalCount: 0,
  explorerExtensions: [],
  explorerSortBy: 'allocatedBytes',
  explorerSortDir: 'desc',
  explorerSearch: '',
  explorerExtension: '',
  explorerSelectedNode: null,
  explorerLoading: false,

  largestFiles: [],
  largestFolders: [],
  treemapNodes: [],
  scanErrors: [],
  scanErrorsTotal: 0,
  scanErrorsOpen: false,

  scanHistory: [],
  detectionReport: null,
  cleanupPlan: null,
  cleanupReport: null,
  auditLogs: [],
  redactUsernameInExports: true,
  toastMessage: null,

  securityReport: null,
  securityLoading: false,
  securityError: null,
  defenderScanResults: {},

  optimizerSnapshot: null,
  optimizerLoading: false,
  optimizerError: null,

  repairDiagnostics: null,
  repairLoading: false,
  repairError: null,
  repairResults: {},
  activeRepairId: null,

  initApp: async () => {
    const initialResolved = applyThemeToDom(get().theme);
    set({ resolvedTheme: initialResolved });

    if (
      !systemThemeMediaBound &&
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function'
    ) {
      systemThemeMediaBound = true;
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      const onChange = () => {
        if (get().theme === 'system') {
          const nextResolved = applyThemeToDom('system');
          set({ resolvedTheme: nextResolved });
        }
      };
      if (typeof mq.addEventListener === 'function') {
        mq.addEventListener('change', onChange);
      }
    }

    const [settingsRes, historyRes, logsRes] = await Promise.allSettled([
      ipcClient.getSettings(),
      ipcClient.getScanHistory(),
      ipcClient.getAuditLogs(),
    ]);

    if (settingsRes.status === 'fulfilled' && settingsRes.value) {
      const s = settingsRes.value;
      const loadedTheme = parseThemeMode(s.theme);
      const resolved = applyThemeToDom(loadedTheme);
      set({
        theme: loadedTheme,
        resolvedTheme: resolved,
        redactUsernameInExports: s.redactUsernameInExports,
        scanOptions: {
          ...get().scanOptions,
          includeHidden: s.includeHidden,
          detectHardlinks: s.detectHardlinks,
          maxWorkers: Math.min(16, Math.max(1, s.maxWorkers || 4)),
        },
      });
    }
    if (historyRes.status === 'fulfilled' && historyRes.value.length > 0) {
      set({ scanHistory: historyRes.value });
    }
    if (logsRes.status === 'fulfilled') {
      set({ auditLogs: logsRes.value });
    }

    await get().loadDrives();
    await ipcClient.subscribeTaskProgress((ev) => {
      if (ev.stage === 'done') {
        set({ activeTaskProgress: null });
      } else {
        set({ activeTaskProgress: ev });
      }
    });
    await ipcClient.subscribeScanEvents({
      onProgress: (ev) => {
        if (ev.scanId === get().activeScanId) {
          set({ scanProgress: ev });
        }
      },
      onComplete: async (ev) => {
        const summary = ev.summary;
        set((s) => ({
          activeScanId: summary.scanId,
          scanStatus: summary.status,
          scanSummary: summary,
          scanProgress: null,
          scanHistory: [summary, ...s.scanHistory.filter((h) => h.scanId !== summary.scanId)],
        }));
        await get().navigateToNode(summary.rootNodeId);
        const [files, folders, treemap, detections] = await Promise.all([
          ipcClient.getLargestFiles({ scanId: summary.scanId, limit: 100 }, false),
          ipcClient.getLargestFolders({ scanId: summary.scanId, limit: 100 }, false),
          ipcClient.getTreemapNodes(summary.scanId, summary.rootNodeId, 18, false),
          ipcClient.getScanDetections(summary.scanId, false),
        ]);
        set({
          largestFiles: files,
          largestFolders: folders,
          treemapNodes: treemap.items,
          detectionReport: detections,
        });
      },
      onError: (err) => {
        set({ scanStatus: 'failed', scanError: err.message, scanProgress: null });
      },
    });
  },

  loadDrives: async () => {
    set({ drivesLoading: true, drivesError: null });
    try {
      const drives = await ipcClient.listDrives(get().isSyntheticFixtureActive);
      set({
        drives,
        drivesLoading: false,
        selectedDriveId: drives[0]?.id ?? null,
        customTargetPath: drives[0]?.mountPoint ?? '',
      });
    } catch (err) {
      set({
        drivesLoading: false,
        drivesError: err instanceof Error ? err.message : 'Failed to list drives',
      });
    }
  },

  selectDrive: (driveId) => {
    const drive = get().drives.find((d) => d.id === driveId);
    set({
      selectedDriveId: driveId,
      customTargetPath: drive ? drive.mountPoint : get().customTargetPath,
    });
  },

  setCustomTargetPath: (path) => set({ customTargetPath: path }),

  pickTargetDirectory: async () => {
    const picked = await ipcClient.pickDirectory();
    if (picked) {
      set({ customTargetPath: picked, selectedDriveId: null });
    }
  },

  startScan: async (targetOverride) => {
    const targetPath = (targetOverride ?? get().customTargetPath).trim();
    if (!targetPath) {
      set({ scanError: 'Pilih drive atau folder yang ingin di-scan.' });
      return;
    }
    set({
      scanStatus: 'running',
      scanError: null,
      scanProgress: null,
    });
    try {
      const res = await ipcClient.startScan({
        targetPath,
        options: get().scanOptions,
      });
      set({ activeScanId: res.scanId });
    } catch (err) {
      set({
        scanStatus: 'failed',
        scanError: err instanceof Error ? err.message : 'Failed to start scan',
      });
    }
  },

  cancelScan: async () => {
    const scanId = get().activeScanId;
    if (!scanId) return;
    await ipcClient.cancelScan(scanId);
  },

  loadSyntheticFixture: async () => {
    set({
      isSyntheticFixtureActive: true,
      activeScanId: SYNTHETIC_SCAN_ID,
      scanStatus: 'completed',
      scanSummary: SYNTHETIC_SUMMARY,
      scanError: null,
      scanProgress: null,
    });
    await get().loadDrives();
    await get().navigateToNode(0);
    const [files, folders, treemap, errs, detections] = await Promise.all([
      ipcClient.getLargestFiles({ scanId: SYNTHETIC_SCAN_ID, limit: 100 }, true),
      ipcClient.getLargestFolders({ scanId: SYNTHETIC_SCAN_ID, limit: 100 }, true),
      ipcClient.getTreemapNodes(SYNTHETIC_SCAN_ID, 0, 18, true),
      ipcClient.getScanErrors(SYNTHETIC_SCAN_ID, 0, 100, true),
      ipcClient.getScanDetections(SYNTHETIC_SCAN_ID, true),
    ]);
    set((s) => ({
      largestFiles: files,
      largestFolders: folders,
      treemapNodes: treemap.items,
      scanErrors: errs.items,
      scanErrorsTotal: errs.totalCount,
      detectionReport: detections,
      scanHistory: [
        SYNTHETIC_SUMMARY,
        ...s.scanHistory.filter((h) => h.scanId !== SYNTHETIC_SCAN_ID),
      ],
    }));
  },

  clearSyntheticFixture: () => {
    set({
      isSyntheticFixtureActive: false,
      drives: [],
      selectedDriveId: null,
      customTargetPath: '',
      activeScanId: null,
      scanStatus: null,
      scanSummary: null,
      explorerNode: null,
      explorerBreadcrumbs: [],
      explorerChildren: [],
      explorerTotalCount: 0,
      explorerSelectedNode: null,
      largestFiles: [],
      largestFolders: [],
      treemapNodes: [],
      scanErrors: [],
      scanErrorsTotal: 0,
      scanErrorsOpen: false,
      securityReport: null,
      optimizerSnapshot: null,
      repairDiagnostics: null,
      repairResults: {},
    });
  },

  navigateToNode: async (nodeId) => {
    const { activeScanId, isSyntheticFixtureActive, explorerSortBy, explorerSortDir, explorerSearch, explorerExtension } =
      get();
    if (!activeScanId) return;
    set({ explorerLoading: true });
    try {
      const [res, treemap] = await Promise.all([
        ipcClient.getNodeChildren(
          {
            scanId: activeScanId,
            nodeId,
            sortBy: explorerSortBy,
            sortDir: explorerSortDir,
            search: explorerSearch || undefined,
            extension: explorerExtension || undefined,
            offset: 0,
            limit: 500,
          },
          isSyntheticFixtureActive,
        ),
        ipcClient.getTreemapNodes(activeScanId, nodeId, 18, isSyntheticFixtureActive),
      ]);
      set({
        explorerNodeId: nodeId,
        explorerNode: res.node,
        explorerBreadcrumbs: res.breadcrumbs,
        explorerChildren: res.items,
        explorerTotalCount: res.totalCount,
        explorerExtensions: res.availableExtensions,
        explorerSelectedNode: res.node,
        treemapNodes: treemap.items,
        explorerLoading: false,
      });
    } catch {
      set({ explorerLoading: false });
    }
  },

  setExplorerSort: async (field) => {
    const currField = get().explorerSortBy;
    const nextDir: SortDirection =
      currField === field ? (get().explorerSortDir === 'desc' ? 'asc' : 'desc') : 'desc';
    set({ explorerSortBy: field, explorerSortDir: nextDir });
    await get().navigateToNode(get().explorerNodeId);
  },

  setExplorerSearch: async (search) => {
    set({ explorerSearch: search });
    await get().navigateToNode(get().explorerNodeId);
  },

  setExplorerExtension: async (ext) => {
    set({ explorerExtension: ext });
    await get().navigateToNode(get().explorerNodeId);
  },

  selectNode: (node) => set({ explorerSelectedNode: node }),

  openErrorsDrawer: async (open) => {
    set({ scanErrorsOpen: open });
    if (open && get().activeScanId) {
      const page = await ipcClient.getScanErrors(
        get().activeScanId!,
        0,
        200,
        get().isSyntheticFixtureActive,
      );
      set({ scanErrors: page.items, scanErrorsTotal: page.totalCount });
    }
  },

  setActiveSection: (section) => set({ activeSection: section }),

  setTheme: (next) => {
    const resolved = applyThemeToDom(next);
    set({ theme: next, resolvedTheme: resolved });
    const { scanOptions, redactUsernameInExports } = get();
    void ipcClient.saveSettings({
      theme: next,
      includeHidden: scanOptions.includeHidden,
      detectHardlinks: scanOptions.detectHardlinks,
      maxWorkers: scanOptions.maxWorkers,
      redactUsernameInExports,
    }).catch(() => {});
  },

  toggleTheme: () => {
    const next: ThemeMode = get().resolvedTheme === 'light' ? 'dark' : 'light';
    get().setTheme(next);
  },

  runSecurityAudit: async () => {
    set({ securityLoading: true, securityError: null });
    try {
      const report = await ipcClient.runSecurityAudit(get().isSyntheticFixtureActive);
      set({ securityReport: report, securityLoading: false });
    } catch (err) {
      set({
        securityLoading: false,
        securityError: err instanceof Error ? err.message : 'Security audit failed',
      });
    }
  },

  scanFileWithDefender: async (path) => {
    try {
      const res = await ipcClient.scanFileWithDefender(path);
      set((s) => ({
        defenderScanResults: { ...s.defenderScanResults, [path]: res },
      }));
      get().showToast(res.summary);
    } catch (err) {
      get().showToast(err instanceof Error ? err.message : 'Defender scan failed');
    }
  },

  loadOptimizerState: async () => {
    set({ optimizerLoading: true, optimizerError: null });
    try {
      const snap = await ipcClient.getSystemOptimizerState(get().isSyntheticFixtureActive);
      set({ optimizerSnapshot: snap, optimizerLoading: false });
    } catch (err) {
      set({
        optimizerLoading: false,
        optimizerError: err instanceof Error ? err.message : 'Failed to load optimizer state',
      });
    }
  },

  applySystemTweak: async (tweakId, confirmed) => {
    const res = await ipcClient.applySystemTweak({ tweakId, confirmed });
    get().showToast(res.message);
    await get().loadOptimizerState();
  },

  restoreSystemTweak: async (tweakId) => {
    const res = await ipcClient.restoreSystemTweak(tweakId);
    get().showToast(res.message);
    await get().loadOptimizerState();
  },

  loadRepairDiagnostics: async () => {
    set({ repairLoading: true, repairError: null });
    try {
      const snap = await ipcClient.getSystemRepairDiagnostics(get().isSyntheticFixtureActive);
      set({ repairDiagnostics: snap, repairLoading: false });
    } catch (err) {
      set({
        repairLoading: false,
        repairError: err instanceof Error ? err.message : 'Failed to load repair diagnostics',
      });
    }
  },

  runRepairAction: async (actionId, confirmed) => {
    set({ activeRepairId: actionId, repairError: null });
    try {
      const res = await ipcClient.runRepairAction({ actionId, confirmed });
      set((s) => ({
        activeRepairId: null,
        repairResults: { ...s.repairResults, [actionId]: res },
      }));
      get().showToast(res.summary);
    } catch (err) {
      set({
        activeRepairId: null,
        repairError: err instanceof Error ? err.message : 'Repair action failed',
      });
    }
  },

  updateScanOptions: (patch) => {
    set((s) => ({
      scanOptions: {
        ...s.scanOptions,
        ...patch,
        maxWorkers: Math.min(16, Math.max(1, patch.maxWorkers ?? s.scanOptions.maxWorkers)),
      },
    }));
    const { theme, scanOptions, redactUsernameInExports } = get();
    void ipcClient.saveSettings({
      theme,
      includeHidden: scanOptions.includeHidden,
      detectHardlinks: scanOptions.detectHardlinks,
      maxWorkers: scanOptions.maxWorkers,
      redactUsernameInExports,
    }).catch(() => {});
  },

  setRedactUsernameInExports: (value) => {
    set({ redactUsernameInExports: value });
    const { theme, scanOptions } = get();
    void ipcClient.saveSettings({
      theme,
      includeHidden: scanOptions.includeHidden,
      detectHardlinks: scanOptions.detectHardlinks,
      maxWorkers: scanOptions.maxWorkers,
      redactUsernameInExports: value,
    }).catch(() => {});
  },

  deleteScanHistoryEntry: async (scanId) => {
    await ipcClient.deleteScanHistoryEntry(scanId);
    set((s) => ({
      scanHistory: s.scanHistory.filter((h) => h.scanId !== scanId),
    }));
  },

  refreshAuditLogs: async () => {
    const logs = await ipcClient.getAuditLogs();
    set({ auditLogs: logs });
  },

  showToast: (msg) => {
    set({ toastMessage: msg });
    setTimeout(() => {
      if (get().toastMessage === msg) {
        set({ toastMessage: null });
      }
    }, 2600);
  },

  createCleanupPlan: async (nodeIds, mode) => {
    const scanId = get().activeScanId;
    if (!scanId) return;
    const plan = await ipcClient.createCleanupPlan({ scanId, nodeIds, mode });
    set({ cleanupPlan: plan, cleanupReport: null });
  },

  executeCleanupPlan: async (confirmed, permanentDeleteConfirmed) => {
    const plan = get().cleanupPlan;
    if (!plan) return;
    const report = await ipcClient.executeCleanupPlan({
      planId: plan.planId,
      planChecksum: plan.planChecksum,
      confirmed,
      permanentDeleteConfirmed,
    });
    const logs = await ipcClient.getAuditLogs();
    set({ cleanupReport: report, cleanupPlan: null, auditLogs: logs });
  },

  clearCleanupState: () => set({ cleanupPlan: null, cleanupReport: null }),
}));
