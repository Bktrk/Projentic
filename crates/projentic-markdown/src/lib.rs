//! `bpmanager-outline v2` parser and serializer.
//!
//! Compatible with the dialect in the original `outline-md.ts`:
//! `# title`, `_Format: bpmanager-outline v2_`, `##` groups, `###`/`####` tasks,
//! status ticks, trailing `Depends:` / `Uses:` / `May use:`, a `## Notes` section,
//! and `Linked groups|tasks|tags` lines.
//!
//! Extension, ignored by a strict reading of the old status list: a task tick of
//! `` `in_progress` `` means the kanban column is in progress and the status stays
//! active. `active` and `done` keep their original meaning.

mod parse;
mod reports;
mod serialize;

pub use parse::{parse_outline, OutlineParseError};
pub use reports::{
    parse_reports, serialize_reports, Report, ReportKind, ReportStatus, ReportTask, ReportsDoc,
    REPORTS_FORMAT_LINE,
};
pub use serialize::serialize_outline;
