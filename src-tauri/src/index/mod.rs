use std::collections::BTreeSet;

use crate::ipc::{
    BreadcrumbItem, IpcError, LargestItemsQuery, NodeChildrenQuery, NodeChildrenResponse,
    NodeKind, ScanErrorEntry, ScanErrorsPage, ScanSummary, SortDirection, SortField,
    StorageNodeDto, TreemapNodeDto, TreemapResponse,
};

#[derive(Debug, Clone)]
pub struct StorageNode {
    pub id: u32,
    pub parent_id: Option<u32>,
    pub name: String,
    pub kind: NodeKind,
    pub extension: Option<String>,
    pub logical_bytes: u64,
    pub allocated_bytes: u64,
    pub file_count: u64,
    pub dir_count: u64,
    pub modified_at: Option<i64>,
    pub is_hidden: bool,
    pub is_system: bool,
    pub is_reparse_point: bool,
    pub is_cloud_placeholder: bool,
    pub is_sparse: bool,
    pub is_compressed: bool,
    pub children: Vec<u32>,
}

pub struct StorageIndex {
    pub nodes: Vec<StorageNode>,
    pub errors: Vec<ScanErrorEntry>,
    pub summary: ScanSummary,
}

impl StorageIndex {
    pub fn new(nodes: Vec<StorageNode>, errors: Vec<ScanErrorEntry>, summary: ScanSummary) -> Self {
        Self {
            nodes,
            errors,
            summary,
        }
    }

    pub fn build_node_path(&self, node_id: u32) -> String {
        let mut segments = Vec::new();
        let mut curr = Some(node_id);
        while let Some(id) = curr {
            let Some(node) = self.nodes.get(id as usize) else {
                break;
            };
            if node.parent_id.is_none() {
                break;
            }
            segments.push(node.name.as_str());
            curr = node.parent_id;
        }
        if segments.is_empty() {
            return self.summary.root_path.clone();
        }
        segments.reverse();
        let base = self.summary.root_path.trim_end_matches(['\\', '/']);
        if base.ends_with(':') {
            format!("{base}\\{}", segments.join("\\"))
        } else if base.is_empty() {
            format!("\\{}", segments.join("\\"))
        } else {
            format!("{base}\\{}", segments.join("\\"))
        }
    }

    pub fn node_path(&self, node_id: u32) -> Result<String, IpcError> {
        self.nodes
            .get(node_id as usize)
            .map(|_| self.build_node_path(node_id))
            .ok_or_else(|| IpcError::new("NODE_NOT_FOUND", format!("Node {node_id} not found")))
    }

    fn to_dto(&self, node: &StorageNode, parent_allocated: u64) -> StorageNodeDto {
        let vol_denom = if self.summary.volume_accounting.volume_total_bytes > 0 {
            self.summary.volume_accounting.volume_total_bytes
        } else {
            self.summary.total_allocated_bytes.max(1)
        };
        let parent_denom = parent_allocated.max(1);

        StorageNodeDto {
            id: node.id,
            parent_id: node.parent_id,
            name: node.name.clone(),
            path: self.build_node_path(node.id),
            kind: node.kind,
            extension: node.extension.clone(),
            logical_bytes: node.logical_bytes,
            allocated_bytes: node.allocated_bytes,
            file_count: node.file_count,
            dir_count: node.dir_count,
            modified_at: node.modified_at,
            is_hidden: node.is_hidden,
            is_system: node.is_system,
            is_reparse_point: node.is_reparse_point,
            is_cloud_placeholder: node.is_cloud_placeholder,
            is_sparse: node.is_sparse,
            is_compressed: node.is_compressed,
            percent_of_parent: if node.parent_id.is_none() {
                100.0
            } else {
                (node.allocated_bytes as f64 / parent_denom as f64) * 100.0
            },
            percent_of_volume: (node.allocated_bytes as f64 / vol_denom as f64) * 100.0,
        }
    }

    pub fn get_breadcrumbs(&self, node_id: u32) -> Result<Vec<BreadcrumbItem>, IpcError> {
        let mut chain = Vec::new();
        let mut curr = Some(node_id);
        while let Some(id) = curr {
            let node = self
                .nodes
                .get(id as usize)
                .ok_or_else(|| IpcError::new("NODE_NOT_FOUND", format!("Node {id} not found")))?;
            chain.push(BreadcrumbItem {
                node_id: node.id,
                name: node.name.clone(),
                path: self.build_node_path(node.id),
            });
            curr = node.parent_id;
        }
        chain.reverse();
        Ok(chain)
    }

    pub fn get_children(&self, query: &NodeChildrenQuery) -> Result<NodeChildrenResponse, IpcError> {
        let parent = self
            .nodes
            .get(query.node_id as usize)
            .ok_or_else(|| IpcError::new("NODE_NOT_FOUND", "Target node not found"))?;

        let parent_dto = self.to_dto(parent, parent.allocated_bytes);
        let breadcrumbs = self.get_breadcrumbs(query.node_id)?;

        let mut ext_set = BTreeSet::new();
        let search_lower = query.search.as_deref().map(|s| s.trim().to_lowercase());
        let ext_filter = query.extension.as_deref().map(|e| e.trim().to_lowercase());

        let mut filtered: Vec<&StorageNode> = Vec::with_capacity(parent.children.len());
        for &cid in &parent.children {
            if let Some(child) = self.nodes.get(cid as usize) {
                if let Some(ext) = &child.extension {
                    ext_set.insert(ext.clone());
                }
                if let Some(ref needle) = search_lower {
                    if !needle.is_empty() && !child.name.to_lowercase().contains(needle) {
                        continue;
                    }
                }
                if let Some(ref ext_f) = ext_filter {
                    if !ext_f.is_empty() && child.extension.as_deref() != Some(ext_f.as_str()) {
                        continue;
                    }
                }
                filtered.push(child);
            }
        }

        sort_nodes(&mut filtered, query.sort_by, query.sort_dir);

        let total_count = filtered.len();
        let start = query.offset.min(total_count);
        let end = start.saturating_add(query.limit).min(total_count);
        let items = filtered[start..end]
            .iter()
            .map(|n| self.to_dto(n, parent.allocated_bytes))
            .collect();

        Ok(NodeChildrenResponse {
            node: parent_dto,
            breadcrumbs,
            total_count,
            items,
            available_extensions: ext_set.into_iter().collect(),
        })
    }

    pub fn get_largest_items(
        &self,
        kind: NodeKind,
        query: &LargestItemsQuery,
    ) -> Vec<StorageNodeDto> {
        let search_lower = query.search.as_deref().map(|s| s.trim().to_lowercase());
        let ext_filter = query.extension.as_deref().map(|e| e.trim().to_lowercase());

        let mut matches: Vec<&StorageNode> = self
            .nodes
            .iter()
            .filter(|n| n.kind == kind && n.parent_id.is_some())
            .filter(|n| {
                if let Some(ref needle) = search_lower {
                    if !needle.is_empty() && !self.build_node_path(n.id).to_lowercase().contains(needle) {
                        return false;
                    }
                }
                if let Some(ref ext_f) = ext_filter {
                    if !ext_f.is_empty() && n.extension.as_deref() != Some(ext_f.as_str()) {
                        return false;
                    }
                }
                true
            })
            .collect();

        matches.sort_by_key(|a| std::cmp::Reverse(a.allocated_bytes));
        matches
            .into_iter()
            .take(query.limit.clamp(1, 500))
            .map(|n| self.to_dto(n, self.summary.total_allocated_bytes))
            .collect()
    }

    pub fn get_treemap_nodes(
        &self,
        node_id: u32,
        max_items: usize,
    ) -> Result<TreemapResponse, IpcError> {
        let parent = self
            .nodes
            .get(node_id as usize)
            .ok_or_else(|| IpcError::new("NODE_NOT_FOUND", "Target node not found"))?;
        let parent_dto = self.to_dto(parent, parent.allocated_bytes);
        let denom = parent.allocated_bytes.max(1);

        let mut children: Vec<&StorageNode> = parent
            .children
            .iter()
            .filter_map(|&cid| self.nodes.get(cid as usize))
            .filter(|n| n.allocated_bytes > 0)
            .collect();
        children.sort_by_key(|a| std::cmp::Reverse(a.allocated_bytes));

        let cap = max_items.clamp(1, 100);
        let mut items: Vec<TreemapNodeDto> = children
            .iter()
            .take(cap)
            .map(|n| TreemapNodeDto {
                id: n.id,
                name: n.name.clone(),
                path: self.build_node_path(n.id),
                kind: n.kind,
                allocated_bytes: n.allocated_bytes,
                logical_bytes: n.logical_bytes,
                file_count: n.file_count,
                percent_of_parent: (n.allocated_bytes as f64 / denom as f64) * 100.0,
                extension: n.extension.clone(),
                is_other_bucket: false,
            })
            .collect();

        if children.len() > cap {
            let mut other_alloc = 0u64;
            let mut other_logical = 0u64;
            let mut other_files = 0u64;
            for n in &children[cap..] {
                other_alloc = other_alloc.saturating_add(n.allocated_bytes);
                other_logical = other_logical.saturating_add(n.logical_bytes);
                other_files = other_files.saturating_add(n.file_count);
            }
            if other_alloc > 0 {
                items.push(TreemapNodeDto {
                    id: parent.id,
                    name: format!("Other ({} items)", children.len() - cap),
                    path: self.build_node_path(parent.id),
                    kind: NodeKind::Directory,
                    allocated_bytes: other_alloc,
                    logical_bytes: other_logical,
                    file_count: other_files,
                    percent_of_parent: (other_alloc as f64 / denom as f64) * 100.0,
                    extension: None,
                    is_other_bucket: true,
                });
            }
        }

        Ok(TreemapResponse {
            parent_node: parent_dto,
            items,
        })
    }

    pub fn get_errors_page(&self, offset: usize, limit: usize) -> ScanErrorsPage {
        let total_count = self.errors.len() as u64;
        let start = offset.min(self.errors.len());
        let end = start.saturating_add(limit).min(self.errors.len());
        ScanErrorsPage {
            scan_id: self.summary.scan_id.clone(),
            total_count,
            items: self.errors[start..end].to_vec(),
        }
    }
}

fn sort_nodes(nodes: &mut [&StorageNode], field: SortField, dir: SortDirection) {
    nodes.sort_by(|a, b| {
        let ord = match field {
            SortField::AllocatedBytes => a.allocated_bytes.cmp(&b.allocated_bytes),
            SortField::LogicalBytes => a.logical_bytes.cmp(&b.logical_bytes),
            SortField::Name => a.name.to_lowercase().cmp(&b.name.to_lowercase()),
            SortField::FileCount => a.file_count.cmp(&b.file_count),
            SortField::DirCount => a.dir_count.cmp(&b.dir_count),
            SortField::ModifiedAt => a.modified_at.cmp(&b.modified_at),
        };
        match dir {
            SortDirection::Asc => ord,
            SortDirection::Desc => ord.reverse(),
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ipc::{DataOrigin, ScanStatus, VolumeAccounting};

    fn make_index() -> StorageIndex {
        let summary = ScanSummary {
            scan_id: "idx-test".into(),
            root_path: "C:\\Root".into(),
            root_node_id: 0,
            status: ScanStatus::Completed,
            data_origin: DataOrigin::LiveScan,
            started_at: "".into(),
            finished_at: None,
            duration_ms: 0,
            total_files: 2,
            total_dirs: 1,
            total_logical_bytes: 300,
            total_allocated_bytes: 300,
            inaccessible_count: 0,
            reparse_skipped_count: 0,
            volume_accounting: VolumeAccounting {
                is_full_volume_scan: false,
                volume_total_bytes: 0,
                volume_used_bytes: 0,
                volume_free_bytes: 0,
                scanned_logical_bytes: 300,
                scanned_allocated_bytes: 300,
                hardlink_dedup_bytes: 0,
                cloud_placeholder_count: 0,
                cloud_placeholder_logical_bytes: 0,
                unaccounted_bytes: 0,
                accounting_note: String::new(),
            },
        };
        let nodes = vec![
            StorageNode {
                id: 0, parent_id: None, name: "Root".into(),
                kind: NodeKind::Directory, extension: None, logical_bytes: 300, allocated_bytes: 300,
                file_count: 2, dir_count: 1, modified_at: None, is_hidden: false, is_system: false,
                is_reparse_point: false, is_cloud_placeholder: false, is_sparse: false, is_compressed: false,
                children: vec![1, 2],
            },
            StorageNode {
                id: 1, parent_id: Some(0), name: "alpha.log".into(),
                kind: NodeKind::File, extension: Some("log".into()), logical_bytes: 100, allocated_bytes: 100,
                file_count: 1, dir_count: 0, modified_at: None, is_hidden: false, is_system: false,
                is_reparse_point: false, is_cloud_placeholder: false, is_sparse: false, is_compressed: false,
                children: vec![],
            },
            StorageNode {
                id: 2, parent_id: Some(0), name: "beta.bin".into(),
                kind: NodeKind::File, extension: Some("bin".into()), logical_bytes: 200, allocated_bytes: 200,
                file_count: 1, dir_count: 0, modified_at: None, is_hidden: false, is_system: false,
                is_reparse_point: false, is_cloud_placeholder: false, is_sparse: false, is_compressed: false,
                children: vec![],
            },
        ];
        StorageIndex::new(nodes, vec![], summary)
    }

    #[test]
    fn reconstructs_paths_and_queries_children_and_treemap() {
        let idx = make_index();
        assert_eq!(idx.node_path(0).unwrap(), "C:\\Root");
        assert_eq!(idx.node_path(2).unwrap(), "C:\\Root\\beta.bin");

        let children = idx
            .get_children(&NodeChildrenQuery {
                scan_id: "idx-test".into(),
                node_id: 0,
                sort_by: SortField::AllocatedBytes,
                sort_dir: SortDirection::Desc,
                search: None,
                extension: Some("log".into()),
                offset: 0,
                limit: 10,
            })
            .unwrap();
        assert_eq!(children.total_count, 1);
        assert_eq!(children.items[0].name, "alpha.log");

        let tm = idx.get_treemap_nodes(0, 1).unwrap();
        assert_eq!(tm.items.len(), 2);
        assert_eq!(tm.items[0].name, "beta.bin");
        assert!(tm.items[1].is_other_bucket);
    }
}
