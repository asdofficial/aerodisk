pub use crate::history::AppDatabase;
use crate::ipc::{AppSettings, IpcError};

pub fn get_settings(db: Option<&AppDatabase>) -> Result<AppSettings, IpcError> {
    match db {
        Some(database) => database.get_settings(),
        None => Ok(AppSettings::default()),
    }
}

pub fn save_settings(db: Option<&AppDatabase>, settings: &AppSettings) -> Result<(), IpcError> {
    if let Some(database) = db {
        database.save_settings(settings)?;
    }
    Ok(())
}
