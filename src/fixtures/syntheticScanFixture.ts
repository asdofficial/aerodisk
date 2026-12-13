import type {
  BreadcrumbItem,
  DriveInfo,
  LargestItemsQuery,
  NodeChildrenQuery,
  NodeChildrenResponse,
  ScanErrorEntry,
  ScanErrorsPage,
  ScanSummary,
  SortDirection,
  SortField,
  StorageNodeDto,
  TreemapNodeDto,
  TreemapResponse,
} from '@/types/ipc';

const GB = 1024 * 1024 * 1024;
const MB = 1024 * 1024;

export const SYNTHETIC_SCAN_ID = 'synthetic-fixture-c-drive';

export const SYNTHETIC_DRIVES: DriveInfo[] = [
  {
    id: 'C:',
    mountPoint: 'C:\\',
    label: 'Synthetic System (C:)',
    filesystem: 'NTFS',
    driveType: 'fixed',
    totalBytes: 512 * GB,
    freeBytes: 168 * GB,
    usedBytes: 344 * GB,
    clusterSize: 4096,
    isReady: true,
  },
  {
    id: 'D:',
    mountPoint: 'D:\\',
    label: 'Synthetic Data (D:)',
    filesystem: 'NTFS',
    driveType: 'fixed',
    totalBytes: 1000 * GB,
    freeBytes: 620 * GB,
    usedBytes: 380 * GB,
    clusterSize: 4096,
    isReady: true,
  },
];

interface RawFixtureNode {
  id: number;
  parentId: number | null;
  name: string;
  path: string;
  kind: 'directory' | 'file' | 'reparsePoint';
  extension: string | null;
  logicalBytes: number;
  allocatedBytes: number;
  fileCount: number;
  dirCount: number;
  modifiedAt: number;
  isHidden?: boolean;
  isSystem?: boolean;
  isReparsePoint?: boolean;
  isCloudPlaceholder?: boolean;
  isSparse?: boolean;
  isCompressed?: boolean;
}

const RAW_NODES: RawFixtureNode[] = [
  { id: 0, parentId: null, name: 'C:\\', path: 'C:\\', kind: 'directory', extension: null, logicalBytes: 329 * GB, allocatedBytes: 320 * GB, fileCount: 184210, dirCount: 24100, modifiedAt: 1797100000 },
  { id: 1, parentId: 0, name: 'Users', path: 'C:\\Users', kind: 'directory', extension: null, logicalBytes: 198 * GB, allocatedBytes: 192 * GB, fileCount: 92400, dirCount: 12100, modifiedAt: 1797100000 },
  { id: 2, parentId: 0, name: 'Windows', path: 'C:\\Windows', kind: 'directory', extension: null, logicalBytes: 68 * GB, allocatedBytes: 64 * GB, fileCount: 54100, dirCount: 8200, modifiedAt: 1797050000, isSystem: true },
  { id: 3, parentId: 0, name: 'Program Files', path: 'C:\\Program Files', kind: 'directory', extension: null, logicalBytes: 42 * GB, allocatedBytes: 42 * GB, fileCount: 28100, dirCount: 3100, modifiedAt: 1796900000 },
  { id: 4, parentId: 0, name: 'pagefile.sys', path: 'C:\\pagefile.sys', kind: 'file', extension: 'sys', logicalBytes: 16 * GB, allocatedBytes: 16 * GB, fileCount: 1, dirCount: 0, modifiedAt: 1797100000, isHidden: true, isSystem: true },
  { id: 5, parentId: 0, name: 'hiberfil.sys', path: 'C:\\hiberfil.sys', kind: 'file', extension: 'sys', logicalBytes: 10 * GB, allocatedBytes: 6 * GB, fileCount: 1, dirCount: 0, modifiedAt: 1797080000, isHidden: true, isSystem: true, isCompressed: true },
  { id: 6, parentId: 0, name: 'Documents and Settings', path: 'C:\\Documents and Settings', kind: 'reparsePoint', extension: null, logicalBytes: 0, allocatedBytes: 0, fileCount: 0, dirCount: 0, modifiedAt: 1790000000, isHidden: true, isSystem: true, isReparsePoint: true },

  // Users -> dior
  { id: 10, parentId: 1, name: 'dior', path: 'C:\\Users\\dior', kind: 'directory', extension: null, logicalBytes: 198 * GB, allocatedBytes: 192 * GB, fileCount: 92400, dirCount: 12099, modifiedAt: 1797100000 },
  { id: 11, parentId: 10, name: 'AppData', path: 'C:\\Users\\dior\\AppData', kind: 'directory', extension: null, logicalBytes: 64 * GB, allocatedBytes: 62 * GB, fileCount: 41200, dirCount: 6400, modifiedAt: 1797100000, isHidden: true },
  { id: 12, parentId: 10, name: 'Models', path: 'C:\\Users\\dior\\Models', kind: 'directory', extension: null, logicalBytes: 58 * GB, allocatedBytes: 58 * GB, fileCount: 42, dirCount: 8, modifiedAt: 1797090000 },
  { id: 13, parentId: 10, name: 'Downloads', path: 'C:\\Users\\dior\\Downloads', kind: 'directory', extension: null, logicalBytes: 44 * GB, allocatedBytes: 44 * GB, fileCount: 1840, dirCount: 210, modifiedAt: 1797095000 },
  { id: 14, parentId: 10, name: 'OneDrive', path: 'C:\\Users\\dior\\OneDrive', kind: 'directory', extension: null, logicalBytes: 32 * GB, allocatedBytes: 28 * GB, fileCount: 12400, dirCount: 980, modifiedAt: 1797080000 },

  // Models files
  { id: 20, parentId: 12, name: 'qwen2.5-coder-32b-instruct-q4_k_m.gguf', path: 'C:\\Users\\dior\\Models\\qwen2.5-coder-32b-instruct-q4_k_m.gguf', kind: 'file', extension: 'gguf', logicalBytes: 20 * GB, allocatedBytes: 20 * GB, fileCount: 1, dirCount: 0, modifiedAt: 1797010000 },
  { id: 21, parentId: 12, name: 'flux1-dev-fp8.safetensors', path: 'C:\\Users\\dior\\Models\\flux1-dev-fp8.safetensors', kind: 'file', extension: 'safetensors', logicalBytes: 17 * GB, allocatedBytes: 17 * GB, fileCount: 1, dirCount: 0, modifiedAt: 1796800000 },
  { id: 22, parentId: 12, name: 'whisper-large-v3.bin', path: 'C:\\Users\\dior\\Models\\whisper-large-v3.bin', kind: 'file', extension: 'bin', logicalBytes: 3 * GB, allocatedBytes: 3 * GB, fileCount: 1, dirCount: 0, modifiedAt: 1796500000 },

  // Downloads files
  { id: 30, parentId: 13, name: 'Win11_24H2_English_x64.iso', path: 'C:\\Users\\dior\\Downloads\\Win11_24H2_English_x64.iso', kind: 'file', extension: 'iso', logicalBytes: 6.4 * GB, allocatedBytes: 6.4 * GB, fileCount: 1, dirCount: 0, modifiedAt: 1796700000 },
  { id: 31, parentId: 13, name: 'project_render_4k.mp4', path: 'C:\\Users\\dior\\Downloads\\project_render_4k.mp4', kind: 'file', extension: 'mp4', logicalBytes: 14.2 * GB, allocatedBytes: 14.2 * GB, fileCount: 1, dirCount: 0, modifiedAt: 1797020000 },
  { id: 32, parentId: 13, name: 'dataset_backup.tar.zst', path: 'C:\\Users\\dior\\Downloads\\dataset_backup.tar.zst', kind: 'file', extension: 'zst', logicalBytes: 11.8 * GB, allocatedBytes: 11.8 * GB, fileCount: 1, dirCount: 0, modifiedAt: 1796600000 },

  // AppData
  { id: 40, parentId: 11, name: 'Local', path: 'C:\\Users\\dior\\AppData\\Local', kind: 'directory', extension: null, logicalBytes: 52 * GB, allocatedBytes: 50 * GB, fileCount: 36000, dirCount: 5100, modifiedAt: 1797100000 },
  { id: 41, parentId: 40, name: 'Docker', path: 'C:\\Users\\dior\\AppData\\Local\\Docker', kind: 'directory', extension: null, logicalBytes: 28 * GB, allocatedBytes: 26 * GB, fileCount: 14, dirCount: 4, modifiedAt: 1797090000 },
  { id: 42, parentId: 41, name: 'ext4.vhdx', path: 'C:\\Users\\dior\\AppData\\Local\\Docker\\ext4.vhdx', kind: 'file', extension: 'vhdx', logicalBytes: 28 * GB, allocatedBytes: 26 * GB, fileCount: 1, dirCount: 0, modifiedAt: 1797090000, isSparse: true },
  { id: 43, parentId: 40, name: 'npm-cache', path: 'C:\\Users\\dior\\AppData\\Local\\npm-cache', kind: 'directory', extension: null, logicalBytes: 4.6 * GB, allocatedBytes: 4.6 * GB, fileCount: 18200, dirCount: 2400, modifiedAt: 1797070000 },

  // OneDrive cloud placeholder
  { id: 50, parentId: 14, name: 'Archive_Raw_4K.mov', path: 'C:\\Users\\dior\\OneDrive\\Archive_Raw_4K.mov', kind: 'file', extension: 'mov', logicalBytes: 4 * GB, allocatedBytes: 0, fileCount: 1, dirCount: 0, modifiedAt: 1795000000, isCloudPlaceholder: true },

  // Windows
  { id: 60, parentId: 2, name: 'WinSxS', path: 'C:\\Windows\\WinSxS', kind: 'directory', extension: null, logicalBytes: 18 * GB, allocatedBytes: 14 * GB, fileCount: 41200, dirCount: 6800, modifiedAt: 1797050000, isSystem: true },
  { id: 61, parentId: 2, name: 'Temp', path: 'C:\\Windows\\Temp', kind: 'directory', extension: null, logicalBytes: 2.4 * GB, allocatedBytes: 2.4 * GB, fileCount: 1420, dirCount: 95, modifiedAt: 1797100000 },
  { id: 62, parentId: 2, name: 'Logs', path: 'C:\\Windows\\Logs', kind: 'directory', extension: null, logicalBytes: 850 * MB, allocatedBytes: 850 * MB, fileCount: 310, dirCount: 24, modifiedAt: 1797090000 },
];

export const SYNTHETIC_ERRORS: ScanErrorEntry[] = [
  { path: 'C:\\System Volume Information', kind: 'permissionDenied', message: 'Access is denied. (os error 5)' },
  { path: 'C:\\Windows\\CSC', kind: 'permissionDenied', message: 'Access is denied. (os error 5)' },
  { path: 'C:\\Documents and Settings', kind: 'reparseSkipped', message: 'Skipped reparse point / junction to prevent traversal cycles' },
  { path: 'C:\\Users\\dior\\ntuser.dat.LOG1', kind: 'locked', message: 'The process cannot access the file because it is being used by another process. (os error 32)' },
];

export const SYNTHETIC_SUMMARY: ScanSummary = {
  scanId: SYNTHETIC_SCAN_ID,
  rootPath: 'C:\\',
  rootNodeId: 0,
  status: 'completed',
  dataOrigin: 'syntheticFixture',
  startedAt: '2026-12-13T15:40:00Z',
  finishedAt: '2026-12-13T15:40:14Z',
  durationMs: 14200,
  totalFiles: 184210,
  totalDirs: 24100,
  totalLogicalBytes: 329 * GB,
  totalAllocatedBytes: 320 * GB,
  inaccessibleCount: 3,
  reparseSkippedCount: 1,
  volumeAccounting: {
    isFullVolumeScan: true,
    volumeTotalBytes: 512 * GB,
    volumeUsedBytes: 344 * GB,
    volumeFreeBytes: 168 * GB,
    scannedLogicalBytes: 329 * GB,
    scannedAllocatedBytes: 320 * GB,
    hardlinkDedupBytes: 4 * GB,
    cloudPlaceholderCount: 1,
    cloudPlaceholderLogicalBytes: 4 * GB,
    unaccountedBytes: 24 * GB,
    accountingNote:
      'Space not shown in your files is reserved by Windows, restore points, and protected system folders.',
  },
};

function toDto(node: RawFixtureNode, parentAllocated: number): StorageNodeDto {
  const volTotal = SYNTHETIC_SUMMARY.volumeAccounting.volumeTotalBytes;
  return {
    id: node.id,
    parentId: node.parentId,
    name: node.name,
    path: node.path,
    kind: node.kind,
    extension: node.extension,
    logicalBytes: node.logicalBytes,
    allocatedBytes: node.allocatedBytes,
    fileCount: node.fileCount,
    dirCount: node.dirCount,
    modifiedAt: node.modifiedAt,
    isHidden: Boolean(node.isHidden),
    isSystem: Boolean(node.isSystem),
    isReparsePoint: Boolean(node.isReparsePoint),
    isCloudPlaceholder: Boolean(node.isCloudPlaceholder),
    isSparse: Boolean(node.isSparse),
    isCompressed: Boolean(node.isCompressed),
    percentOfParent:
      node.parentId === null ? 100 : (node.allocatedBytes / Math.max(parentAllocated, 1)) * 100,
    percentOfVolume: (node.allocatedBytes / Math.max(volTotal, 1)) * 100,
  };
}

function getBreadcrumbs(nodeId: number): BreadcrumbItem[] {
  const chain: BreadcrumbItem[] = [];
  let curr: number | null = nodeId;
  while (curr !== null) {
    const found = RAW_NODES.find((n) => n.id === curr);
    if (!found) break;
    chain.push({ nodeId: found.id, name: found.name, path: found.path });
    curr = found.parentId;
  }
  return chain.reverse();
}

function sortRaw(nodes: RawFixtureNode[], field: SortField, dir: SortDirection): RawFixtureNode[] {
  return [...nodes].sort((a, b) => {
    let cmp = 0;
    switch (field) {
      case 'allocatedBytes':
        cmp = a.allocatedBytes - b.allocatedBytes;
        break;
      case 'logicalBytes':
        cmp = a.logicalBytes - b.logicalBytes;
        break;
      case 'name':
        cmp = a.name.toLowerCase().localeCompare(b.name.toLowerCase());
        break;
      case 'fileCount':
        cmp = a.fileCount - b.fileCount;
        break;
      case 'dirCount':
        cmp = a.dirCount - b.dirCount;
        break;
      case 'modifiedAt':
        cmp = a.modifiedAt - b.modifiedAt;
        break;
    }
    return dir === 'asc' ? cmp : -cmp;
  });
}

export function querySyntheticChildren(query: NodeChildrenQuery): NodeChildrenResponse {
  const parent = RAW_NODES.find((n) => n.id === query.nodeId) ?? RAW_NODES[0];
  const children = RAW_NODES.filter((n) => n.parentId === parent.id);
  const availableExtensions = Array.from(
    new Set(children.map((c) => c.extension).filter((e): e is string => Boolean(e))),
  ).sort();

  const search = query.search?.trim().toLowerCase() ?? '';
  const ext = query.extension?.trim().toLowerCase() ?? '';

  const filtered = children.filter((c) => {
    if (search && !c.name.toLowerCase().includes(search)) return false;
    if (ext && c.extension !== ext) return false;
    return true;
  });

  const sorted = sortRaw(filtered, query.sortBy, query.sortDir);
  const slice = sorted.slice(query.offset, query.offset + query.limit);

  return {
    node: toDto(parent, parent.allocatedBytes),
    breadcrumbs: getBreadcrumbs(parent.id),
    totalCount: sorted.length,
    items: slice.map((c) => toDto(c, parent.allocatedBytes)),
    availableExtensions,
  };
}

export function querySyntheticLargest(
  kind: 'file' | 'directory',
  query: LargestItemsQuery,
): StorageNodeDto[] {
  const search = query.search?.trim().toLowerCase() ?? '';
  const ext = query.extension?.trim().toLowerCase() ?? '';

  return RAW_NODES.filter((n) => n.kind === kind && n.parentId !== null)
    .filter((n) => {
      if (search && !n.path.toLowerCase().includes(search)) return false;
      if (ext && n.extension !== ext) return false;
      return true;
    })
    .sort((a, b) => b.allocatedBytes - a.allocatedBytes)
    .slice(0, query.limit)
    .map((n) => toDto(n, SYNTHETIC_SUMMARY.totalAllocatedBytes));
}

export function querySyntheticTreemap(nodeId: number, maxItems: number): TreemapResponse {
  const parent = RAW_NODES.find((n) => n.id === nodeId) ?? RAW_NODES[0];
  const children = RAW_NODES.filter((n) => n.parentId === parent.id && n.allocatedBytes > 0).sort(
    (a, b) => b.allocatedBytes - a.allocatedBytes,
  );
  const denom = Math.max(parent.allocatedBytes, 1);
  const items: TreemapNodeDto[] = children.slice(0, maxItems).map((c) => ({
    id: c.id,
    name: c.name,
    path: c.path,
    kind: c.kind,
    allocatedBytes: c.allocatedBytes,
    logicalBytes: c.logicalBytes,
    fileCount: c.fileCount,
    percentOfParent: (c.allocatedBytes / denom) * 100,
    extension: c.extension,
    isOtherBucket: false,
  }));

  if (children.length > maxItems) {
    const rest = children.slice(maxItems);
    const alloc = rest.reduce((s, r) => s + r.allocatedBytes, 0);
    const logical = rest.reduce((s, r) => s + r.logicalBytes, 0);
    const files = rest.reduce((s, r) => s + r.fileCount, 0);
    items.push({
      id: parent.id,
      name: `Other (${rest.length} items)`,
      path: parent.path,
      kind: 'directory',
      allocatedBytes: alloc,
      logicalBytes: logical,
      fileCount: files,
      percentOfParent: (alloc / denom) * 100,
      extension: null,
      isOtherBucket: true,
    });
  }

  return {
    parentNode: toDto(parent, parent.allocatedBytes),
    items,
  };
}

export function querySyntheticErrors(offset: number, limit: number): ScanErrorsPage {
  return {
    scanId: SYNTHETIC_SCAN_ID,
    totalCount: SYNTHETIC_ERRORS.length,
    items: SYNTHETIC_ERRORS.slice(offset, offset + limit),
  };
}
