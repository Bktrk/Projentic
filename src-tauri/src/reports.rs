//! Report log commands. The log is `<project>.reports.md` beside the project md
//! (see `projentic-reports v1` in AGENTS.md). Saving a report only writes that
//! file; it never sends anything to a bot. The watcher tells the UI when the
//! file changes, whoever wrote it.

use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use notify::RecommendedWatcher;
use projentic_markdown::{Report, ReportKind, ReportStatus, ReportTask};
use projentic_store::{append_report, mark_sent, new_report_id, read_reports, reports_path};
use serde::Serialize;
use serde_json::json;
use tauri::{AppHandle, Emitter, State};

use crate::agent_chat::watch_chats;
use crate::agent_connection::iso_utc;

const DEBOUNCE: Duration = Duration::from_millis(150);

#[derive(Default)]
pub struct ReportsWatch(Mutex<Option<RecommendedWatcher>>);

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReportsView {
    /// Absolute path of the reports file (it may not exist yet).
    pub path: String,
    pub project: String,
    pub reports: Vec<Report>,
}

fn reports_file(project: &str) -> Result<PathBuf, String> {
    if project.trim().is_empty() {
        return Err("This project has no md file yet, so there is nowhere to log reports.".into());
    }
    Ok(reports_path(Path::new(project)))
}

pub fn view(project: &str) -> Result<ReportsView, String> {
    let path = reports_file(project)?;
    let doc = read_reports(&path).map_err(|error| format!("could not read the reports: {error}"))?;
    Ok(ReportsView {
        path: path.display().to_string(),
        project: doc.project,
        reports: doc.reports,
    })
}

pub fn add(
    project: &str,
    project_name: &str,
    kind: ReportKind,
    title: &str,
    body: &str,
    task: Option<ReportTask>,
) -> Result<Report, String> {
    let title = title.split_whitespace().collect::<Vec<_>>().join(" ");
    if title.is_empty() {
        return Err("Give the report a title.".into());
    }
    let path = reports_file(project)?;
    let seconds = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |elapsed| elapsed.as_secs());
    let report = Report {
        id: new_report_id(),
        kind,
        at: iso_utc(seconds),
        status: ReportStatus::Open,
        task,
        title,
        body: body.trim().to_string(),
    };
    let name = if project_name.trim().is_empty() {
        path.file_stem()
            .and_then(|stem| stem.to_str())
            .and_then(|stem| stem.strip_suffix(".reports"))
            .unwrap_or("project")
    } else {
        project_name.trim()
    };
    append_report(&path, name, report.clone())
        .map_err(|error| format!("could not save the report: {error}"))?;
    Ok(report)
}

#[tauri::command]
pub fn reports_read(project: String) -> Result<ReportsView, String> {
    view(&project)
}

#[tauri::command]
pub fn reports_add(
    project: String,
    project_name: String,
    kind: ReportKind,
    title: String,
    body: String,
    task: Option<ReportTask>,
) -> Result<Report, String> {
    add(&project, &project_name, kind, &title, &body, task)
}

#[tauri::command]
pub fn reports_mark_sent(project: String, ids: Vec<String>) -> Result<usize, String> {
    let path = reports_file(&project)?;
    mark_sent(&path, &ids).map_err(|error| format!("could not update the reports: {error}"))
}

/// Watches the project's reports file and emits `reports-changed { path }`.
/// `None` (or a project with no md) stops watching. Replaces any earlier watch.
#[tauri::command]
pub fn reports_watch(
    app: AppHandle,
    state: State<'_, ReportsWatch>,
    project: Option<String>,
) -> Result<(), String> {
    let next = match project.as_deref().map(str::trim).filter(|p| !p.is_empty()) {
        None => None,
        Some(project) => {
            let path = reports_path(Path::new(project));
            let directory = path
                .parent()
                .filter(|parent| !parent.as_os_str().is_empty())
                .map_or_else(|| PathBuf::from("."), Path::to_path_buf);
            let file = path
                .file_name()
                .and_then(|name| name.to_str())
                .unwrap_or_default()
                .to_string();
            let shown = path.display().to_string();
            let handle = app.clone();
            let watcher = watch_chats(&directory, DEBOUNCE, move |name| {
                if name == file {
                    let _ = handle.emit("reports-changed", json!({ "path": shown }));
                }
            })
            .map_err(|error| format!("could not watch the reports file: {error}"))?;
            Some(watcher)
        }
    };
    *state.0.lock().unwrap_or_else(|poison| poison.into_inner()) = next;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn temp_dir(label: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("projentic-rep-cmd-{label}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn add_logs_an_open_report_beside_the_project_and_view_reads_it_back() {
        let dir = temp_dir("add");
        let md = dir.join("plan.md");
        fs::write(&md, "# Plan\n").unwrap();
        let project = md.display().to_string();
        let task = ReportTask {
            title: "Fix it".into(),
            id: "t_abc".into(),
        };
        let saved = add(&project, "Plan", ReportKind::Change, "  Wider   cards ", "  details  ", Some(task.clone())).unwrap();
        assert_eq!(saved.status, ReportStatus::Open);
        assert_eq!(saved.title, "Wider cards");
        assert_eq!(saved.body, "details");
        assert!(saved.id.starts_with("r_") && saved.at.ends_with('Z'));

        let shown = view(&project).unwrap();
        assert!(shown.path.ends_with("plan.reports.md"));
        assert_eq!(shown.project, "Plan");
        assert_eq!(shown.reports, vec![saved]);
        assert_eq!(shown.reports[0].task, Some(task));
        assert_eq!(fs::read_to_string(&md).unwrap(), "# Plan\n");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn add_needs_a_title_and_a_project_md() {
        assert!(add("", "x", ReportKind::Bug, "title", "", None).is_err());
        assert!(add("/tmp/plan.md", "x", ReportKind::Bug, "   ", "", None).is_err());
        assert!(view("  ").is_err());
    }
}
