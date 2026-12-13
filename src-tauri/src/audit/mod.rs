pub use crate::history::AppDatabase;
use crate::ipc::{AuditLogEntry, IpcError};

pub fn list_audit_logs(db: Option<&AppDatabase>, limit: usize) -> Result<Vec<AuditLogEntry>, IpcError> {
    match db {
        Some(database) => database.list_audit_logs(limit),
        None => Ok(Vec::new()),
    }
}
