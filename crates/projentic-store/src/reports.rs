//! Disk access for a project's report log (`<name>.reports.md`, next to the
//! project md). Every write is atomic and goes through this file only: the
//! project md is never touched. The app's own read-modify-write cycles are
//! serialized; a bot that rewrites the file (for example to clear it) is
//! picked up on the next read.

use std::collections::hash_map::RandomState;
use std::fs;
use std::hash::{BuildHasher, Hasher};
use std::io;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use projentic_markdown::{parse_reports, serialize_reports, Report, ReportStatus, ReportsDoc};

use crate::atomic::write_atomically;

static REPORTS_LOCK: Mutex<()> = Mutex::new(());
static ID_COUNTER: AtomicU64 = AtomicU64::new(1);

/// `~/Desktop/letsgetrusty.md` -> `~/Desktop/letsgetrusty.reports.md`. Never the
/// project md itself, whatever the input looks like.
pub fn reports_path(project_md: &Path) -> PathBuf {
    let stem = project_md
        .file_stem()
        .and_then(|name| name.to_str())
        .filter(|name| !name.is_empty())
        .unwrap_or("project");
    let directory = match project_md.parent() {
        Some(parent) if !parent.as_os_str().is_empty() => parent.to_path_buf(),
        _ => PathBuf::from("."),
    };
    directory.join(format!("{stem}.reports.md"))
}

/// `r_` plus eight hex digits.
pub fn new_report_id() -> String {
    let mut hasher = RandomState::new().build_hasher();
    hasher.write_u128(
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |elapsed| elapsed.as_nanos()),
    );
    hasher.write_u64(ID_COUNTER.fetch_add(1, Ordering::Relaxed));
    format!("r_{:08x}", hasher.finish() & 0xffff_ffff)
}

/// A missing file is an empty log.
pub fn read_reports(path: &Path) -> io::Result<ReportsDoc> {
    match fs::read(path) {
        Ok(bytes) => Ok(parse_reports(&String::from_utf8_lossy(&bytes))),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(ReportsDoc::default()),
        Err(error) => Err(error),
    }
}

fn lock() -> std::sync::MutexGuard<'static, ()> {
    REPORTS_LOCK
        .lock()
        .unwrap_or_else(|poison| poison.into_inner())
}

/// Adds the report and rewrites the whole file atomically. The file is created
/// here, with `project_name` in its header, the first time a report is saved.
pub fn append_report(path: &Path, project_name: &str, report: Report) -> io::Result<()> {
    let _guard = lock();
    let mut doc = read_reports(path)?;
    if doc.project.is_empty() {
        doc.project = project_name.to_string();
    }
    doc.reports.push(report);
    write_atomically(path, serialize_reports(&doc).as_bytes())
}

/// Flips open reports with these ids to `sent`. Returns how many changed; the
/// file is only rewritten when something did, so a log the bot already cleared
/// is left alone.
pub fn mark_sent(path: &Path, ids: &[String]) -> io::Result<usize> {
    let _guard = lock();
    let mut doc = read_reports(path)?;
    let mut changed = 0;
    for report in &mut doc.reports {
        if report.status == ReportStatus::Open && ids.contains(&report.id) {
            report.status = ReportStatus::Sent;
            changed += 1;
        }
    }
    if changed > 0 {
        write_atomically(path, serialize_reports(&doc).as_bytes())?;
    }
    Ok(changed)
}

#[cfg(test)]
mod tests {
    use super::*;
    use projentic_markdown::ReportKind;

    fn report(id: &str, title: &str) -> Report {
        Report {
            id: id.into(),
            kind: ReportKind::Bug,
            at: "2026-12-07T01:40:00Z".into(),
            status: ReportStatus::Open,
            task: None,
            title: title.into(),
            body: "body".into(),
        }
    }

    fn temp_dir(label: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("projentic-reports-{label}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn the_reports_file_sits_next_to_the_project_and_is_never_the_project() {
        let md = Path::new("/home/b/Desktop/letsgetrusty.md");
        assert_eq!(
            reports_path(md),
            Path::new("/home/b/Desktop/letsgetrusty.reports.md")
        );
        for input in ["plan.md", "/a/plan", "/a/.md", "", "/a/b.reports.md"] {
            assert_ne!(reports_path(Path::new(input)), Path::new(input), "{input}");
            assert!(reports_path(Path::new(input)).to_string_lossy().ends_with(".reports.md"));
        }
    }

    #[test]
    fn append_creates_the_file_on_first_save_and_leaves_the_project_md_alone() {
        let dir = temp_dir("append");
        let md = dir.join("plan.md");
        fs::write(&md, "# Plan\n").unwrap();
        let path = reports_path(&md);
        assert!(!path.exists());
        assert!(read_reports(&path).unwrap().reports.is_empty());

        append_report(&path, "Plan", report("r_00000001", "one")).unwrap();
        append_report(&path, "Ignored", report("r_00000002", "two")).unwrap();
        let doc = read_reports(&path).unwrap();
        assert_eq!(doc.project, "Plan");
        let titles: Vec<_> = doc.reports.iter().map(|r| r.title.as_str()).collect();
        assert_eq!(titles, ["one", "two"]);
        assert_eq!(fs::read_to_string(&md).unwrap(), "# Plan\n");
        assert_eq!(fs::read_dir(&dir).unwrap().count(), 2, "no temp files left");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn mark_sent_changes_only_open_matches_and_skips_a_cleared_log() {
        let dir = temp_dir("sent");
        let path = dir.join("plan.reports.md");
        append_report(&path, "Plan", report("r_00000001", "one")).unwrap();
        append_report(&path, "Plan", report("r_00000002", "two")).unwrap();
        let ids = vec!["r_00000001".to_string(), "r_deadbeef".to_string()];
        assert_eq!(mark_sent(&path, &ids).unwrap(), 1);
        assert_eq!(mark_sent(&path, &ids).unwrap(), 0, "a second press does not resend");
        let doc = read_reports(&path).unwrap();
        assert_eq!(doc.reports[0].status, ReportStatus::Sent);
        assert_eq!(doc.reports[1].status, ReportStatus::Open);

        // The bot clears the log down to its header.
        fs::write(&path, "# Reports for Plan\n_Format: projentic-reports v1_\n").unwrap();
        assert_eq!(mark_sent(&path, &ids).unwrap(), 0);
        assert_eq!(
            fs::read_to_string(&path).unwrap(),
            "# Reports for Plan\n_Format: projentic-reports v1_\n"
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn report_ids_are_r_plus_eight_hex() {
        let a = new_report_id();
        let b = new_report_id();
        assert_ne!(a, b);
        for id in [a, b] {
            assert!(id.starts_with("r_") && id.len() == 10);
            assert!(id[2..].bytes().all(|byte| byte.is_ascii_hexdigit()));
        }
    }
}
