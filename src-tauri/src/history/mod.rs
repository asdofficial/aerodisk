use std::path::{Path, PathBuf};
use std::sync::Mutex;

use rusqlite::{params, Connection};

use crate::ipc::{AppSettings, AuditLogEntry, CleanupMode, IpcError, ScanSummary};

pub struct AppDatabase {
    conn: Mutex<Connection>,
}

impl AppDatabase {
    pub fn open_default() -> Result<Self, IpcError> {
        let base = std::env::var_os("LOCALAPPDATA")
            .map(PathBuf::from)
            .unwrap_or_else(std::env::temp_dir);
        let dir = base.join("AeroDisk");
        std::fs::create_dir_all(&dir)
            .map_err(|e| IpcError::new("DB_INIT_FAILED", e.to_string()))?;
        Self::open_at(&dir.join("aerodisk.db"))
    }

    pub fn open_at(path: &Path) -> Result<Self, IpcError> {
        let conn =
            Connection::open(path).map_err(|e| IpcError::new("DB_OPEN_FAILED", e.to_string()))?;
        conn.execute_batch(
            "
            PRAGMA journal_mode = WAL;
            PRAGMA busy_timeout = 5000;
            PRAGMA synchronous = NORMAL;
            ",
        )
        .map_err(|e| IpcError::new("DB_PRAGMA_FAILED", e.to_string()))?;
        let db = Self {
            conn: Mutex::new(conn),
        };
        db.init_schema()?;
        Ok(db)
    }

    pub fn open_in_memory() -> Result<Self, IpcError> {
        let conn = Connection::open_in_memory()
            .map_err(|e| IpcError::new("DB_OPEN_FAILED", e.to_string()))?;
        let db = Self {
            conn: Mutex::new(conn),
        };
        db.init_schema()?;
        Ok(db)
    }

    fn init_schema(&self) -> Result<(), IpcError> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| IpcError::new("DB_LOCK", "Database lock poisoned"))?;
        conn.execute_batch(
            "
            CREATE TABLE IF NOT EXISTS scan_history (
                scan_id TEXT PRIMARY KEY,
                root_path TEXT NOT NULL,
                started_at TEXT NOT NULL,
                summary_json TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS app_settings (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                settings_json TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS cleanup_audit_log (
                audit_id TEXT PRIMARY KEY,
                plan_id TEXT NOT NULL,
                executed_at TEXT NOT NULL,
                mode TEXT NOT NULL,
                succeeded_count INTEGER NOT NULL,
                skipped_count INTEGER NOT NULL,
                failed_count INTEGER NOT NULL,
                verified_reclaimed_bytes INTEGER NOT NULL,
                moved_to_recycle_bytes INTEGER NOT NULL DEFAULT 0,
                summary TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS tweak_backups (
                tweak_id TEXT PRIMARY KEY,
                original_value TEXT NOT NULL,
                existed INTEGER NOT NULL,
                backed_up_at TEXT NOT NULL
            );
            ",
        )
        .map_err(|e| IpcError::new("DB_SCHEMA_FAILED", e.to_string()))?;

        // Idempotent migration for existing v1.0/v1.1 databases missing moved_to_recycle_bytes
        let _ = conn.execute(
            "ALTER TABLE cleanup_audit_log ADD COLUMN moved_to_recycle_bytes INTEGER NOT NULL DEFAULT 0",
            [],
        );
        Ok(())
    }

    pub fn insert_scan_summary(&self, summary: &ScanSummary) -> Result<(), IpcError> {
        let json = serde_json::to_string(summary)
            .map_err(|e| IpcError::new("SERIALIZE_FAILED", e.to_string()))?;
        let conn = self
            .conn
            .lock()
            .map_err(|_| IpcError::new("DB_LOCK", "Database lock poisoned"))?;
        conn.execute(
            "INSERT OR REPLACE INTO scan_history (scan_id, root_path, started_at, summary_json) VALUES (?1, ?2, ?3, ?4)",
            params![summary.scan_id, summary.root_path, summary.started_at, json],
        )
        .map_err(|e| IpcError::new("DB_WRITE_FAILED", e.to_string()))?;
        Ok(())
    }

    pub fn list_scan_history(&self, limit: usize) -> Result<Vec<ScanSummary>, IpcError> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| IpcError::new("DB_LOCK", "Database lock poisoned"))?;
        let mut stmt = conn
            .prepare("SELECT summary_json FROM scan_history ORDER BY started_at DESC LIMIT ?1")
            .map_err(|e| IpcError::new("DB_QUERY_FAILED", e.to_string()))?;
        let rows = stmt
            .query_map(params![limit as i64], |row| row.get::<_, String>(0))
            .map_err(|e| IpcError::new("DB_QUERY_FAILED", e.to_string()))?;

        let mut out = Vec::new();
        for json in rows.flatten() {
            if let Ok(summary) = serde_json::from_str::<ScanSummary>(&json) {
                out.push(summary);
            }
        }
        Ok(out)
    }

    pub fn delete_scan_history(&self, scan_id: &str) -> Result<(), IpcError> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| IpcError::new("DB_LOCK", "Database lock poisoned"))?;
        conn.execute("DELETE FROM scan_history WHERE scan_id = ?1", params![scan_id])
            .map_err(|e| IpcError::new("DB_DELETE_FAILED", e.to_string()))?;
        Ok(())
    }

    pub fn get_settings(&self) -> Result<AppSettings, IpcError> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| IpcError::new("DB_LOCK", "Database lock poisoned"))?;
        let mut stmt = conn
            .prepare("SELECT settings_json FROM app_settings WHERE id = 1")
            .map_err(|e| IpcError::new("DB_QUERY_FAILED", e.to_string()))?;
        let res = stmt.query_row([], |row| row.get::<_, String>(0));
        match res {
            Ok(json) => Ok(serde_json::from_str(&json).unwrap_or_default()),
            Err(_) => Ok(AppSettings::default()),
        }
    }

    pub fn save_settings(&self, settings: &AppSettings) -> Result<(), IpcError> {
        let json = serde_json::to_string(settings)
            .map_err(|e| IpcError::new("SERIALIZE_FAILED", e.to_string()))?;
        let conn = self
            .conn
            .lock()
            .map_err(|_| IpcError::new("DB_LOCK", "Database lock poisoned"))?;
        conn.execute(
            "INSERT OR REPLACE INTO app_settings (id, settings_json) VALUES (1, ?1)",
            params![json],
        )
        .map_err(|e| IpcError::new("DB_WRITE_FAILED", e.to_string()))?;
        Ok(())
    }

    pub fn insert_audit_log(&self, entry: &AuditLogEntry) -> Result<(), IpcError> {
        let mode_str = match entry.mode {
            CleanupMode::RecycleBin => "recycleBin",
            CleanupMode::PermanentDelete => "permanentDelete",
        };
        let conn = self
            .conn
            .lock()
            .map_err(|_| IpcError::new("DB_LOCK", "Database lock poisoned"))?;
        conn.execute(
            "INSERT INTO cleanup_audit_log (audit_id, plan_id, executed_at, mode, succeeded_count, skipped_count, failed_count, verified_reclaimed_bytes, moved_to_recycle_bytes, summary) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            params![
                entry.audit_id,
                entry.plan_id,
                entry.executed_at,
                mode_str,
                entry.succeeded_count as i64,
                entry.skipped_count as i64,
                entry.failed_count as i64,
                entry.verified_reclaimed_bytes as i64,
                entry.moved_to_recycle_bytes as i64,
                entry.summary
            ],
        )
        .map_err(|e| IpcError::new("DB_WRITE_FAILED", e.to_string()))?;
        Ok(())
    }

    pub fn list_audit_logs(&self, limit: usize) -> Result<Vec<AuditLogEntry>, IpcError> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| IpcError::new("DB_LOCK", "Database lock poisoned"))?;
        let mut stmt = conn
            .prepare("SELECT audit_id, plan_id, executed_at, mode, succeeded_count, skipped_count, failed_count, verified_reclaimed_bytes, moved_to_recycle_bytes, summary FROM cleanup_audit_log ORDER BY executed_at DESC LIMIT ?1")
            .map_err(|e| IpcError::new("DB_QUERY_FAILED", e.to_string()))?;
        let rows = stmt
            .query_map(params![limit as i64], |row| {
                let mode_str: String = row.get(3)?;
                let mode = if mode_str == "permanentDelete" {
                    CleanupMode::PermanentDelete
                } else {
                    CleanupMode::RecycleBin
                };
                Ok(AuditLogEntry {
                    audit_id: row.get(0)?,
                    plan_id: row.get(1)?,
                    executed_at: row.get(2)?,
                    mode,
                    succeeded_count: row.get::<_, i64>(4)? as usize,
                    skipped_count: row.get::<_, i64>(5)? as usize,
                    failed_count: row.get::<_, i64>(6)? as usize,
                    verified_reclaimed_bytes: row.get::<_, i64>(7)? as u64,
                    moved_to_recycle_bytes: row.get::<_, i64>(8)? as u64,
                    summary: row.get(9)?,
                })
            })
            .map_err(|e| IpcError::new("DB_QUERY_FAILED", e.to_string()))?;

        let mut out = Vec::new();
        for entry in rows.flatten() {
            out.push(entry);
        }
        Ok(out)
    }

    pub fn save_tweak_backup(
        &self,
        tweak_id: &str,
        original_value: &str,
        existed: bool,
    ) -> Result<(), IpcError> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| IpcError::new("DB_LOCK", "Database lock poisoned"))?;
        let now = chrono::Utc::now().to_rfc3339();
        conn.execute(
            "INSERT OR IGNORE INTO tweak_backups (tweak_id, original_value, existed, backed_up_at) VALUES (?1, ?2, ?3, ?4)",
            params![tweak_id, original_value, if existed { 1i64 } else { 0i64 }, now],
        )
        .map_err(|e| IpcError::new("DB_WRITE_FAILED", e.to_string()))?;
        Ok(())
    }

    pub fn get_tweak_backup(&self, tweak_id: &str) -> Result<Option<(String, bool, String)>, IpcError> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| IpcError::new("DB_LOCK", "Database lock poisoned"))?;
        let mut stmt = conn
            .prepare("SELECT original_value, existed, backed_up_at FROM tweak_backups WHERE tweak_id = ?1")
            .map_err(|e| IpcError::new("DB_QUERY_FAILED", e.to_string()))?;
        let res = stmt.query_row(params![tweak_id], |row| {
            let val: String = row.get(0)?;
            let existed: i64 = row.get(1)?;
            let backed_up_at: String = row.get(2)?;
            Ok((val, existed != 0, backed_up_at))
        });
        match res {
            Ok(data) => Ok(Some(data)),
            Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
            Err(e) => Err(IpcError::new("DB_QUERY_FAILED", e.to_string())),
        }
    }

    pub fn list_tweak_backup_ids(&self) -> Result<Vec<String>, IpcError> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| IpcError::new("DB_LOCK", "Database lock poisoned"))?;
        let mut stmt = conn
            .prepare("SELECT tweak_id FROM tweak_backups")
            .map_err(|e| IpcError::new("DB_QUERY_FAILED", e.to_string()))?;
        let rows = stmt
            .query_map([], |row| row.get::<_, String>(0))
            .map_err(|e| IpcError::new("DB_QUERY_FAILED", e.to_string()))?;
        let mut out = Vec::new();
        for id in rows.flatten() {
            out.push(id);
        }
        Ok(out)
    }

    pub fn delete_tweak_backup(&self, tweak_id: &str) -> Result<(), IpcError> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| IpcError::new("DB_LOCK", "Database lock poisoned"))?;
        conn.execute("DELETE FROM tweak_backups WHERE tweak_id = ?1", params![tweak_id])
            .map_err(|e| IpcError::new("DB_DELETE_FAILED", e.to_string()))?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ipc::{DataOrigin, ScanStatus, VolumeAccounting};

    fn sample_summary(scan_id: &str) -> ScanSummary {
        ScanSummary {
            scan_id: scan_id.to_string(),
            root_path: "C:\\Test".to_string(),
            root_node_id: 0,
            status: ScanStatus::Completed,
            data_origin: DataOrigin::LiveScan,
            started_at: "2026-12-13T00:00:00Z".to_string(),
            finished_at: Some("2026-12-13T00:00:02Z".to_string()),
            duration_ms: 2000,
            total_files: 10,
            total_dirs: 2,
            total_logical_bytes: 1024,
            total_allocated_bytes: 4096,
            inaccessible_count: 0,
            reparse_skipped_count: 0,
            volume_accounting: VolumeAccounting {
                is_full_volume_scan: false,
                volume_total_bytes: 0,
                volume_used_bytes: 0,
                volume_free_bytes: 0,
                scanned_logical_bytes: 1024,
                scanned_allocated_bytes: 4096,
                hardlink_dedup_bytes: 0,
                cloud_placeholder_count: 0,
                cloud_placeholder_logical_bytes: 0,
                unaccounted_bytes: 0,
                accounting_note: String::new(),
            },
        }
    }

    #[test]
    fn roundtrips_scan_history_settings_and_audit_logs() {
        let db = AppDatabase::open_in_memory().unwrap();

        db.insert_scan_summary(&sample_summary("s1")).unwrap();
        db.insert_scan_summary(&sample_summary("s2")).unwrap();
        let history = db.list_scan_history(10).unwrap();
        assert_eq!(history.len(), 2);

        db.delete_scan_history("s1").unwrap();
        let after_del = db.list_scan_history(10).unwrap();
        assert_eq!(after_del.len(), 1);
        assert_eq!(after_del[0].scan_id, "s2");

        let custom = AppSettings {
            theme: "light".into(),
            include_hidden: false,
            detect_hardlinks: false,
            max_workers: 8,
            redact_username_in_exports: false,
        };
        db.save_settings(&custom).unwrap();
        let loaded = db.get_settings().unwrap();
        assert_eq!(loaded.theme, "light");
        assert!(!loaded.include_hidden);
        assert_eq!(loaded.max_workers, 8);

        db.insert_audit_log(&AuditLogEntry {
            audit_id: "a1".into(),
            plan_id: "p1".into(),
            executed_at: "2026-12-13T00:05:00Z".into(),
            mode: CleanupMode::RecycleBin,
            succeeded_count: 2,
            skipped_count: 0,
            failed_count: 0,
            verified_reclaimed_bytes: 0,
            moved_to_recycle_bytes: 8192,
            summary: "2 succeeded".into(),
        })
        .unwrap();
        let logs = db.list_audit_logs(10).unwrap();
        assert_eq!(logs.len(), 1);
        assert_eq!(logs[0].verified_reclaimed_bytes, 0);
        assert_eq!(logs[0].moved_to_recycle_bytes, 8192);

        db.save_tweak_backup("ram.disable_ndu", "2", true).unwrap();
        db.save_tweak_backup("ram.disable_ndu", "4", true).unwrap();
        let backup = db.get_tweak_backup("ram.disable_ndu").unwrap().unwrap();
        assert_eq!(backup.0, "2");
        assert!(backup.1);
        assert_eq!(db.list_tweak_backup_ids().unwrap(), vec!["ram.disable_ndu"]);
        db.delete_tweak_backup("ram.disable_ndu").unwrap();
        assert!(db.get_tweak_backup("ram.disable_ndu").unwrap().is_none());
    }

    #[test]
    fn enables_wal_mode_for_file_database() {
        let tmp = tempfile::TempDir::new().unwrap();
        let db_path = tmp.path().join("aerodisk_wal.db");
        let db = AppDatabase::open_at(&db_path).unwrap();
        let conn = db.conn.lock().unwrap();
        let mode: String = conn
            .query_row("PRAGMA journal_mode;", [], |row| row.get(0))
            .unwrap();
        assert_eq!(mode.to_lowercase(), "wal");
    }
}
