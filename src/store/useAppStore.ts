import { create } from 'zustand';

import { SYNTHETIC_SCAN_ID, SYNTHETIC_SUMMARY } from '@/fixtures/syntheticScanFixture';
import { ipcClient, isTauriRuntime } from '@/services/ipc';
import type {
  AuditLogEntry,
  BreadcrumbItem,
  CleanupExecutionReport,
  CleanupMode,
  CleanupPlan,
  DetectionReport,
  DriveInfo,
  NavSection,
  RuntimeMode,
  ScanErrorEntry,
  ScanOptions,
  ScanProgressEvent,
  ScanStatus,
  ScanSummary,
  SortDirection,
  SortField,
  StorageNodeDto,
  ThemeMode,
  TreemapNodeDto,
} from '@/types/ipc';

interface AppState {
  runtimeMode: RuntimeMode;
  isSyntheticFixtureActive: boolean;
  theme: ThemeMode;
  activeSection: NavSection;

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
  toggleTheme: () => void;
  updateScanOptions: (patch: Partial<ScanOptions>) => void;
  setRedactUsernameInExports: (value: boolean) => void;
  deleteScanHistoryEntry: (scanId: string) => Promise<void>;
  refreshAuditLogs: () => Promise<void>;
  showToast: (msg: string) => void;
  createCleanupPlan: (nodeIds: number[], mode: CleanupMode) => Promise<void>;
  executeCleanupPlan: (confirmed: boolean, permanentDeleteConfirmed: boolean) => Promise<void>;
  clearCleanupState: () => void;
}

function applyThemeToDom(theme: ThemeMode) {
  if (typeof document !== 'undefined') {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }
}

export const useAppStore = create<AppState>((set, get) => ({
  runtimeMode: isTauriRuntime() ? 'tauri' : 'browser-preview',
  isSyntheticFixtureActive: false,
  theme: 'dark',
  activeSection: 'overview',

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

  initApp: async () => {
    applyThemeToDom(get().theme);
    const [settingsRes, historyRes, logsRes] = await Promise.allSettled([
      ipcClient.getSettings(),
      ipcClient.getScanHistory(),
      ipcClient.getAuditLogs(),
    ]);

    if (settingsRes.status === 'fulfilled' && settingsRes.value) {
      const s = settingsRes.value;
      const loadedTheme: ThemeMode = s.theme === 'light' ? 'light' : 'dark';
      applyThemeToDom(loadedTheme);
      set({
        theme: loadedTheme,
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
      set({ scanError: 'Select a drive or directory to scan.' });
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

  toggleTheme: () => {
    const next: ThemeMode = get().theme === 'dark' ? 'light' : 'dark';
    applyThemeToDom(next);
    set({ theme: next });
    const { scanOptions, redactUsernameInExports } = get();
    void ipcClient.saveSettings({
      theme: next,
      includeHidden: scanOptions.includeHidden,
      detectHardlinks: scanOptions.detectHardlinks,
      maxWorkers: scanOptions.maxWorkers,
      redactUsernameInExports,
    }).catch(() => {});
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
