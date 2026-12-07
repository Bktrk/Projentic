//! `projentic-reports v1`: the bug and change-request log kept next to a project md
//! (`<name>.reports.md`). Parsing never fails: garbled sections are skipped.
//!
//! ```text
//! # Reports for letsgetrusty
//! _Format: projentic-reports v1_
//!
//! ### bug · 2026-12-07T01:40:00Z `r_1a2b3c4d`
//!
//! Status: open
//! Task: Fix the parser (`t_abc123`)
//!
//! **Parser drops the last task**
//!
//! Markdown body, any length.
//! ```

use serde::{Deserialize, Serialize};

pub const REPORTS_FORMAT_LINE: &str = "_Format: projentic-reports v1_";
const TITLE_PREFIX: &str = "# Reports for ";
const HEADING: &str = "### ";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ReportKind {
    Bug,
    Change,
}

impl ReportKind {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Bug => "bug",
            Self::Change => "change",
        }
    }

    fn parse(word: &str) -> Option<Self> {
        match word {
            "bug" => Some(Self::Bug),
            "change" => Some(Self::Change),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ReportStatus {
    Open,
    Sent,
    Done,
}

impl ReportStatus {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Open => "open",
            Self::Sent => "sent",
            Self::Done => "done",
        }
    }

    fn parse(word: &str) -> Option<Self> {
        match word {
            "open" => Some(Self::Open),
            "sent" => Some(Self::Sent),
            "done" => Some(Self::Done),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReportTask {
    pub title: String,
    pub id: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Report {
    pub id: String,
    pub kind: ReportKind,
    /// ISO-8601 UTC, `2026-12-07T01:40:00Z`.
    pub at: String,
    pub status: ReportStatus,
    pub task: Option<ReportTask>,
    pub title: String,
    pub body: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReportsDoc {
    /// The name after `# Reports for `. Empty when the file has no header yet.
    pub project: String,
    pub reports: Vec<Report>,
}

fn one_line(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// A line that is `### ` after any number of leading backslashes.
fn needs_escape_level(line: &str) -> bool {
    line.trim_start_matches('\\').starts_with(HEADING)
}

fn escape_line(line: &str) -> String {
    if needs_escape_level(line) {
        format!("\\{line}")
    } else {
        line.to_string()
    }
}

fn unescape_line(line: &str) -> &str {
    if line.starts_with('\\') && needs_escape_level(line) {
        &line[1..]
    } else {
        line
    }
}

pub fn serialize_reports(doc: &ReportsDoc) -> String {
    let mut out = format!(
        "{TITLE_PREFIX}{}\n{REPORTS_FORMAT_LINE}\n",
        one_line(&doc.project)
    );
    for report in &doc.reports {
        out.push_str(&format!(
            "\n{HEADING}{} · {} `{}`\n\nStatus: {}\n",
            report.kind.as_str(),
            report.at,
            report.id,
            report.status.as_str()
        ));
        if let Some(task) = &report.task {
            out.push_str(&format!("Task: {} (`{}`)\n", one_line(&task.title), task.id));
        }
        let title = one_line(&report.title);
        let title = if title.is_empty() { "Untitled" } else { &title };
        out.push_str(&format!("\n**{title}**\n"));
        let body = report.body.replace("\r\n", "\n");
        if !body.trim().is_empty() {
            out.push('\n');
            for line in body.trim_matches('\n').split('\n') {
                out.push_str(&escape_line(line));
                out.push('\n');
            }
        }
    }
    out
}

fn valid_timestamp(at: &str) -> bool {
    let bytes = at.as_bytes();
    bytes.len() == 20
        && bytes.iter().enumerate().all(|(index, byte)| match index {
            4 | 7 => *byte == b'-',
            10 => *byte == b'T',
            13 | 16 => *byte == b':',
            19 => *byte == b'Z',
            _ => byte.is_ascii_digit(),
        })
}

fn valid_id(id: &str) -> bool {
    id.strip_prefix("r_")
        .is_some_and(|hex| hex.len() >= 8 && hex.bytes().all(|byte| byte.is_ascii_hexdigit()))
}

fn parse_heading(line: &str) -> Option<(ReportKind, String, String)> {
    let rest = line.strip_prefix(HEADING)?;
    let (kind, tail) = rest.split_once(" · ")?;
    let kind = ReportKind::parse(kind)?;
    let (at, id_part) = tail.split_once(' ')?;
    let id = id_part.trim().strip_prefix('`')?.strip_suffix('`')?;
    if !valid_timestamp(at) || !valid_id(id) {
        return None;
    }
    Some((kind, at.to_string(), id.to_string()))
}

fn parse_task(value: &str) -> Option<ReportTask> {
    let value = value.trim();
    let inner = value.strip_suffix("`)")?;
    let (title, id) = inner.rsplit_once(" (`")?;
    (!id.is_empty()).then(|| ReportTask {
        title: title.trim().to_string(),
        id: id.to_string(),
    })
}

fn is_blank(line: &&str) -> bool {
    line.trim().is_empty()
}

fn finish_report(heading: (ReportKind, String, String), lines: &[&str]) -> Report {
    let (kind, at, id) = heading;
    let mut index = 0;
    let mut status = ReportStatus::Open;
    let mut task = None;
    while index < lines.len() {
        let line = lines[index].trim();
        if line.is_empty() {
            index += 1;
        } else if let Some(value) = line.strip_prefix("Status:") {
            status = ReportStatus::parse(value.trim()).unwrap_or(ReportStatus::Open);
            index += 1;
        } else if let Some(value) = line.strip_prefix("Task:") {
            task = parse_task(value);
            index += 1;
        } else {
            break;
        }
    }
    let mut title = String::new();
    if let Some(line) = lines.get(index).map(|line| line.trim()) {
        if line.len() >= 5 && line.starts_with("**") && line.ends_with("**") {
            title = line[2..line.len() - 2].to_string();
            index += 1;
        }
    }
    let rest = &lines[index..];
    let start = rest.iter().position(|l| !is_blank(l)).unwrap_or(rest.len());
    let end = rest
        .iter()
        .rposition(|l| !is_blank(l))
        .map_or(start, |last| last + 1);
    let body = rest[start..end]
        .iter()
        .map(|line| unescape_line(line))
        .collect::<Vec<_>>()
        .join("\n");
    Report {
        id,
        kind,
        at,
        status,
        task,
        title,
        body,
    }
}

/// The heading being read (None for a garbled one) and its body lines.
type Section<'a> = Option<(Option<(ReportKind, String, String)>, Vec<&'a str>)>;

pub fn parse_reports(text: &str) -> ReportsDoc {
    let mut doc = ReportsDoc::default();
    let mut section: Section = None;
    let flush = |doc: &mut ReportsDoc, section: Section| {
        if let Some((Some(heading), lines)) = section {
            doc.reports.push(finish_report(heading, &lines));
        }
    };
    for line in text.lines() {
        if line.starts_with(HEADING) {
            flush(&mut doc, section.take());
            section = Some((parse_heading(line), Vec::new()));
        } else if let Some((_, lines)) = section.as_mut() {
            lines.push(line);
        } else if let Some(name) = line.strip_prefix(TITLE_PREFIX) {
            if doc.project.is_empty() {
                doc.project = name.trim().to_string();
            }
        }
    }
    flush(&mut doc, section.take());
    doc
}

#[cfg(test)]
mod tests {
    use super::*;

    fn report(id: &str, kind: ReportKind, status: ReportStatus, title: &str, body: &str) -> Report {
        Report {
            id: id.into(),
            kind,
            at: "2026-12-07T01:40:00Z".into(),
            status,
            task: None,
            title: title.into(),
            body: body.into(),
        }
    }

    #[test]
    fn reports_round_trip_with_task_links_and_escaped_headings() {
        let doc = ReportsDoc {
            project: "letsgetrusty".into(),
            reports: vec![
                Report {
                    task: Some(ReportTask {
                        title: "Fix the parser (again)".into(),
                        id: "t_abc123".into(),
                    }),
                    ..report(
                        "r_1a2b3c4d",
                        ReportKind::Bug,
                        ReportStatus::Open,
                        "Parser drops the last task",
                        "Steps:\n\n1. open it\n2. look\n\n```\ncode\n```",
                    )
                },
                report(
                    "r_9f8e7d6c",
                    ReportKind::Change,
                    ReportStatus::Sent,
                    "Wider cards **please**",
                    "### not a heading\n\\### already a backslash\nmiddle ### fine",
                ),
                report("r_00000001", ReportKind::Bug, ReportStatus::Done, "No body", ""),
            ],
        };
        let text = serialize_reports(&doc);
        assert!(text.starts_with("# Reports for letsgetrusty\n_Format: projentic-reports v1_\n"));
        assert!(text.contains("\n\\### not a heading\n"));
        assert_eq!(text.matches("\n### ").count(), 3);
        assert_eq!(parse_reports(&text), doc);
        assert_eq!(serialize_reports(&parse_reports(&text)), text);
    }

    #[test]
    fn parses_the_documented_example_and_skips_garbled_sections() {
        let text = "# Reports for letsgetrusty\n_Format: projentic-reports v1_\n\n\
### bug · 2026-12-07T01:40:00Z `r_1a2b3c4d`\n\nStatus: open\nTask: Fix the parser (`t_abc123`)\n\n**Parser drops the last task**\n\nMarkdown body.\n\n\
### idea · 2026-12-07T01:40:00Z `r_aaaaaaaa`\n\nStatus: open\n\n**wrong kind**\n\n\
### bug · yesterday `r_bbbbbbbb`\n\nbad time\n\n\
### change · 2026-12-07T01:41:00Z `r_9f8e7d6c`\n\nStatus: done\n\n**Wider cards**\n";
        let doc = parse_reports(text);
        assert_eq!(doc.project, "letsgetrusty");
        assert_eq!(doc.reports.len(), 2);
        assert_eq!(doc.reports[0].id, "r_1a2b3c4d");
        assert_eq!(doc.reports[0].status, ReportStatus::Open);
        assert_eq!(
            doc.reports[0].task,
            Some(ReportTask {
                title: "Fix the parser".into(),
                id: "t_abc123".into()
            })
        );
        assert_eq!(doc.reports[0].body, "Markdown body.");
        assert_eq!(doc.reports[1].status, ReportStatus::Done);
        assert_eq!(doc.reports[1].body, "");
        assert_eq!(parse_reports(""), ReportsDoc::default());
        assert!(parse_reports("no headings\njust text").reports.is_empty());
    }

    #[test]
    fn a_header_only_file_is_an_empty_log_and_status_defaults_to_open() {
        let cleared = "# Reports for letsgetrusty\n_Format: projentic-reports v1_\n";
        let doc = parse_reports(cleared);
        assert_eq!(doc.project, "letsgetrusty");
        assert!(doc.reports.is_empty());
        assert_eq!(serialize_reports(&doc), cleared);

        let loose = "### bug · 2026-12-07T01:40:00Z `r_1a2b3c4d`\n**Only a title**\n";
        let doc = parse_reports(loose);
        assert_eq!(doc.reports[0].status, ReportStatus::Open);
        assert_eq!(doc.reports[0].title, "Only a title");
        assert_eq!(doc.project, "");
    }
}
