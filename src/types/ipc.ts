export type NavSection =
  | 'overview'
  | 'explorer'
  | 'large-files'
  | 'cleanup'
  | 'security'
  | 'optimizer'
  | 'repair'
  | 'history'
  | 'settings'
  | 'about';

export interface AppInfo {
  name: string;
  version: string;
  repository: string;
  license: string;
  targetOs: string;
  targetArch: string;
}

export type ThemeMode = 'system' | 'dark' | 'light';
export type ResolvedTheme = 'dark' | 'light';
export type RuntimeMode = 'tauri' | 'browser-preview';

export interface IpcError {
  code: string;
  message: string;
}

export type DriveType =
  | 'fixed'
  | 'removable'
  | 'network'
  | 'ramDisk'
  | 'cdRom'
  | 'unknown';

export interface DriveInfo {
  id: string;
  mountPoint: string;
  label: string;
  filesystem: string;
  driveType: DriveType;
  totalBytes: number;
  freeBytes: number;
  usedBytes: number;
  clusterSize: number;
  isReady: boolean;
}

export interface ScanOptions {
  includeHidden: boolean;
  followReparsePoints: boolean;
  detectHardlinks: boolean;
  maxWorkers: number;
}

export interface StartScanRequest {
  targetPath: string;
  options: ScanOptions;
}

export interface ScanStartedResponse {
  scanId: string;
  rootPath: string;
}

export interface CancelScanResponse {
  scanId: string;
  cancelled: boolean;
}

export type ScanStatus = 'running' | 'completed' | 'cancelled' | 'failed';
export type DataOrigin = 'liveScan' | 'syntheticFixture';

export interface VolumeAccounting {
  isFullVolumeScan: boolean;
  volumeTotalBytes: number;
  volumeUsedBytes: number;
  volumeFreeBytes: number;
  scannedLogicalBytes: number;
  scannedAllocatedBytes: number;
  hardlinkDedupBytes: number;
  cloudPlaceholderCount: number;
  cloudPlaceholderLogicalBytes: number;
  unaccountedBytes: number;
  accountingNote: string;
}

export interface ScanSummary {
  scanId: string;
  rootPath: string;
  rootNodeId: number;
  status: ScanStatus;
  dataOrigin: DataOrigin;
  startedAt: string;
  finishedAt: string | null;
  durationMs: number;
  totalFiles: number;
  totalDirs: number;
  totalLogicalBytes: number;
  totalAllocatedBytes: number;
  inaccessibleCount: number;
  reparseSkippedCount: number;
  volumeAccounting: VolumeAccounting;
}

export interface ScanProgressEvent {
  scanId: string;
  filesScanned: number;
  dirsScanned: number;
  logicalBytes: number;
  allocatedBytes: number;
  inaccessibleCount: number;
  currentPath: string;
  elapsedMs: number;
}

export interface ScanCompletedEvent {
  summary: ScanSummary;
}

export type ScanErrorKind =
  | 'permissionDenied'
  | 'locked'
  | 'notFound'
  | 'reparseSkipped'
  | 'ioError';

export interface ScanErrorEntry {
  path: string;
  kind: ScanErrorKind;
  message: string;
}

export interface ScanErrorsPage {
  scanId: string;
  totalCount: number;
  items: ScanErrorEntry[];
}

export type NodeKind = 'directory' | 'file' | 'reparsePoint';

export interface StorageNodeDto {
  id: number;
  parentId: number | null;
  name: string;
  path: string;
  kind: NodeKind;
  extension: string | null;
  logicalBytes: number;
  allocatedBytes: number;
  fileCount: number;
  dirCount: number;
  modifiedAt: number | null;
  isHidden: boolean;
  isSystem: boolean;
  isReparsePoint: boolean;
  isCloudPlaceholder: boolean;
  isSparse: boolean;
  isCompressed: boolean;
  percentOfParent: number;
  percentOfVolume: number;
}

export interface BreadcrumbItem {
  nodeId: number;
  name: string;
  path: string;
}

export type SortField =
  | 'allocatedBytes'
  | 'logicalBytes'
  | 'name'
  | 'fileCount'
  | 'dirCount'
  | 'modifiedAt';

export type SortDirection = 'asc' | 'desc';

export interface NodeChildrenQuery {
  scanId: string;
  nodeId: number;
  sortBy: SortField;
  sortDir: SortDirection;
  search?: string;
  extension?: string;
  offset: number;
  limit: number;
}

export interface NodeChildrenResponse {
  node: StorageNodeDto;
  breadcrumbs: BreadcrumbItem[];
  totalCount: number;
  items: StorageNodeDto[];
  availableExtensions: string[];
}

export interface LargestItemsQuery {
  scanId: string;
  limit: number;
  extension?: string;
  search?: string;
}

export interface TreemapNodeDto {
  id: number;
  name: string;
  path: string;
  kind: NodeKind;
  allocatedBytes: number;
  logicalBytes: number;
  fileCount: number;
  percentOfParent: number;
  extension: string | null;
  isOtherBucket: boolean;
}

export interface TreemapResponse {
  parentNode: StorageNodeDto;
  items: TreemapNodeDto[];
}

export type SafetyLevel = 'lowRisk' | 'reviewRequired' | 'highImpact' | 'protected';

export type StorageCategory =
  | 'windows'
  | 'development'
  | 'aiCreative'
  | 'mobileVirtualization'
  | 'generalStorage';

export type DetectionConfidence = 'high' | 'medium' | 'low';

export interface DetectionFinding {
  ruleId: string;
  ruleVersion: string;
  displayName: string;
  category: StorageCategory;
  confidence: DetectionConfidence;
  safetyLevel: SafetyLevel;
  explanation: string;
  recommendedAction: string;
  cleanupEligible: boolean;
  preconditions: string[];
  exclusions: string[];
  consequences: string;
  requiresAppShutdown: string | null;
  nodeId: number;
  path: string;
  allocatedBytes: number;
  logicalBytes: number;
  fileCount: number;
}

export interface CategorySummary {
  category: StorageCategory;
  label: string;
  totalAllocatedBytes: number;
  findingCount: number;
}

export interface DetectionReport {
  scanId: string;
  findings: DetectionFinding[];
  categories: CategorySummary[];
}

export type CleanupMode = 'recycleBin' | 'permanentDelete';

export interface CreateCleanupPlanRequest {
  scanId: string;
  nodeIds: number[];
  mode: CleanupMode;
}

export interface CleanupPlanItem {
  nodeId: number;
  path: string;
  name: string;
  kind: NodeKind;
  fileCount: number;
  estimatedBytes: number;
  safetyLevel: SafetyLevel;
  eligible: boolean;
  blockReason: string | null;
  reason: string;
  consequences: string;
  requiresAppShutdown: string | null;
  reversible: boolean;
}

export interface CleanupPlan {
  planId: string;
  scanId: string;
  planChecksum: string;
  mode: CleanupMode;
  createdAt: string;
  items: CleanupPlanItem[];
  eligibleCount: number;
  blockedCount: number;
  totalAffectedFiles: number;
  estimatedReclaimableBytes: number;
  reversible: boolean;
  recycleBinNote: string | null;
}

export interface ExecuteCleanupRequest {
  planId: string;
  planChecksum: string;
  confirmed: boolean;
  permanentDeleteConfirmed: boolean;
}

export type CleanupItemOutcome = 'succeeded' | 'skipped' | 'failed' | 'blocked';

export interface CleanupItemResult {
  nodeId: number;
  path: string;
  outcome: CleanupItemOutcome;
  reclaimedBytes: number;
  message: string;
}

export interface CleanupExecutionReport {
  auditId: string;
  planId: string;
  executedAt: string;
  mode: CleanupMode;
  succeededCount: number;
  skippedCount: number;
  failedCount: number;
  estimatedBytes: number;
  verifiedReclaimedBytes: number;
  movedToRecycleBytes: number;
  remainingFreeBytes: number | null;
  recycleBinNote: string | null;
  results: CleanupItemResult[];
}

export interface AppSettings {
  theme: string;
  includeHidden: boolean;
  detectHardlinks: boolean;
  maxWorkers: number;
  redactUsernameInExports: boolean;
}

export interface AuditLogEntry {
  auditId: string;
  planId: string;
  executedAt: string;
  mode: CleanupMode;
  succeededCount: number;
  skippedCount: number;
  failedCount: number;
  verifiedReclaimedBytes: number;
  movedToRecycleBytes: number;
  summary: string;
}

export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  releaseUrl: string;
  downloadUrl: string | null;
  checksumsUrl?: string | null;
  expectedSha256?: string | null;
  authenticodeNote?: string;
  publishedAt: string | null;
  releaseNotes: string | null;
  checkedAt: string;
}

export interface TaskProgressEvent {
  task: string;
  stage: string;
  message: string;
  percent: number | null;
}

export type SecurityRiskLevel = 'high' | 'medium' | 'review' | 'safe';

export type SecurityFindingCategory =
  | 'cryptominer'
  | 'masquerade'
  | 'suspiciousScript'
  | 'unsignedBackground'
  | 'persistence';

export type SignatureStatus = 'valid' | 'unsigned' | 'invalid' | 'unknown';

export interface NetworkEndpointDto {
  remoteAddress: string;
  remotePort: number;
  isMiningPort: boolean;
}

export interface ProcessAuditItem {
  pid: number;
  parentPid: number;
  name: string;
  path: string | null;
  commandLine: string | null;
  memoryBytes: number;
  cpuSeconds: number;
  signatureStatus: SignatureStatus;
  signerName: string | null;
  riskLevel: SecurityRiskLevel;
  category: SecurityFindingCategory | null;
  reasons: string[];
  whatItMeans: string;
  recommendedAction: string;
  remoteEndpoints: NetworkEndpointDto[];
  sha256: string | null;
}

export interface PersistenceAuditItem {
  id: string;
  source: string;
  name: string;
  command: string;
  targetPath: string | null;
  signatureStatus: SignatureStatus;
  riskLevel: SecurityRiskLevel;
  reasons: string[];
  whatItMeans: string;
  recommendedAction: string;
}

export interface SecurityAuditSummary {
  totalProcesses: number;
  flaggedProcesses: number;
  highRiskCount: number;
  mediumRiskCount: number;
  reviewCount: number;
  totalPersistenceItems: number;
  flaggedPersistenceCount: number;
  elevatedAccess: boolean;
}

export interface SecurityAuditReport {
  scannedAt: string;
  durationMs: number;
  dataOrigin: DataOrigin;
  summary: SecurityAuditSummary;
  processes: ProcessAuditItem[];
  persistence: PersistenceAuditItem[];
  disclaimer: string;
}

export type DefenderScanStatus = 'clean' | 'threatDetected' | 'unavailable' | 'error';

export interface DefenderScanResult {
  path: string;
  status: DefenderScanStatus;
  summary: string;
  scannedAt: string;
}

export interface FileHashResult {
  path: string;
  sha256: string;
  sizeBytes: number;
}

export type TweakCategory = 'privacy' | 'memory' | 'cpu' | 'power';

export type TweakRiskTier = 'safeStandard' | 'safeAdmin' | 'conditional' | 'caution';

export type TweakStatus = 'default' | 'optimized' | 'custom' | 'notRecommended' | 'unknown';

export interface SystemEnvironmentInfo {
  totalRamBytes: number;
  availableRamBytes: number;
  ramUsagePercent: number;
  isLaptop: boolean;
  isAdmin: boolean;
  hasVirtualization: boolean;
  osBuild: string;
}

export interface SystemTweakItem {
  id: string;
  title: string;
  subtitle: string;
  category: TweakCategory;
  riskTier: TweakRiskTier;
  requiresAdmin: boolean;
  requiresRestart: boolean;
  status: TweakStatus;
  currentValue: string;
  defaultValue: string;
  recommendedValue: string;
  hasBackup: boolean;
  blockedReason: string | null;
  deviceWarning: string | null;
  whatItDoes: string;
  whyItHelps: string;
  warningsAndTradeoffs: string[];
  technicalTarget: string;
  revertGuide: string;
}

export interface ExcludedTweakNote {
  name: string;
  commandOrTarget: string;
  reasonExcluded: string;
}

export interface SystemOptimizerSnapshot {
  fetchedAt: string;
  dataOrigin: DataOrigin;
  environment: SystemEnvironmentInfo;
  tweaks: SystemTweakItem[];
  excludedTweaks: ExcludedTweakNote[];
}

export interface ApplyTweakRequest {
  tweakId: string;
  confirmed: boolean;
}

export interface TweakActionResult {
  tweakId: string;
  action: string;
  succeeded: boolean;
  requiresRestart: boolean;
  message: string;
  newStatus: TweakStatus;
  newValue: string;
}

export type CrashEventCategory = 'bsod' | 'unexpectedShutdown' | 'diskNtfsError';

export interface CrashEventEntry {
  id: string;
  timestamp: string;
  eventId: number;
  provider: string;
  category: CrashEventCategory;
  title: string;
  message: string;
  explanation: string;
}

export interface MinidumpEntry {
  fileName: string;
  path: string;
  sizeBytes: number;
  modifiedAt: string;
}

export type RepairActionMode = 'readOnly' | 'safeRepair';

export interface RepairToolSpec {
  id: string;
  title: string;
  subtitle: string;
  commandPreview: string;
  mode: RepairActionMode;
  requiresAdmin: boolean;
  requiresRestart: boolean;
  estimatedDuration: string;
  recommendedOrder: number;
  whatItDoes: string;
  whenToUse: string;
  safetyNotes: string[];
}

export interface RepairDiagnosticsSnapshot {
  fetchedAt: string;
  dataOrigin: DataOrigin;
  isAdmin: boolean;
  bsodCount30d: number;
  unexpectedShutdownCount30d: number;
  diskErrorCount30d: number;
  minidumps: MinidumpEntry[];
  recentEvents: CrashEventEntry[];
  recommendationTitle: string;
  recommendationDetail: string;
  recommendedToolIds: string[];
  tools: RepairToolSpec[];
  hardwareHealth: HardwareHealthSnapshot;
  detectedStopCodes: string[];
  bsodGuides: BsodStopCodeGuide[];
}

export interface PhysicalDiskHealthDto {
  friendlyName: string;
  mediaType: string;
  healthStatus: string;
  operationalStatus: string;
  sizeBytes: number;
}

export interface HardwareHealthSnapshot {
  manufacturer: string;
  model: string;
  biosVendor: string;
  biosVersion: string;
  biosReleaseDate: string | null;
  biosAgeYears: number | null;
  biosKeyHint: string;
  fastStartupEnabled: boolean | null;
  batteryPresent: boolean;
  batteryDesignCapacityMwh: number | null;
  batteryFullChargeCapacityMwh: number | null;
  batteryHealthPercent: number | null;
  disks: PhysicalDiskHealthDto[];
  warnings: string[];
}

export type StopCodeLayer =
  | 'firmwareHardware'
  | 'driverKernel'
  | 'storageFilesystem'
  | 'memoryRam';

export interface BsodStopCodeGuide {
  codeName: string;
  hexCode: string;
  layer: StopCodeLayer;
  title: string;
  summary: string;
  commonCauses: string[];
  canAeroDiskFix: boolean;
  steps: string[];
}

export interface RunRepairActionRequest {
  actionId: string;
  confirmed: boolean;
}

export interface RepairActionResult {
  actionId: string;
  succeeded: boolean;
  exitCode: number;
  durationMs: number;
  summary: string;
  outputLog: string;
  requiresRestart: boolean;
  executedAt: string;
}
