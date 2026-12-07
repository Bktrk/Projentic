//! Disk access for outline files.
//!
//! Writes are atomic (temporary file, fsync, rename). The watcher debounces
//! filesystem events and emits one settled outline only after the bytes have
//! stopped changing and [`projentic_markdown::parse_outline`] succeeds. Saves made
//! through [`OutlineWatch::save`] are recorded first, so the app's own write
//! does not come back as a reload.

mod atomic;
mod reports;
mod watch;

pub use atomic::write_atomically;
pub use reports::{append_report, mark_sent, new_report_id, read_reports, reports_path};
pub use watch::{DirectoryWatch, OutlineWatch, SettledExtras, SettledOutline, WatchConfig};
