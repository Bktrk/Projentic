/** Report log types (mirror `projentic-markdown` reports) and the Process requests job text. */

export type ReportKind = "bug" | "change";
export type ReportStatus = "open" | "sent" | "done";

export type ReportTask = { title: string; id: string };

/** Mirrors `Report` in projentic-markdown (camelCase). `at` is ISO-8601 UTC. */
export type Report = {
  id: string;
  kind: ReportKind;
  at: string;
  status: ReportStatus;
  task: ReportTask | null;
  title: string;
  body: string;
};

/** Mirrors `ReportsView` in src-tauri. `path` is the `<name>.reports.md` file (it may not exist yet). */
export type ReportsView = { path: string; project: string; reports: Report[] };

export const REPORT_KIND_OPTIONS = [
  { value: "bug", label: "Bug" },
  { value: "change", label: "Change request" },
] as const;

export const KIND_LABEL: Record<ReportKind, string> = { bug: "Bug", change: "Change request" };

export const openReports = (reports: readonly Report[]): Report[] =>
  reports.filter((r) => r.status === "open");

function reportText(r: Report, n: number): string {
  const task = r.task ? ` Linked task: ${r.task.title} (\`${r.task.id}\`).` : "";
  const body = r.body.trim();
  return `${n}. [${KIND_LABEL[r.kind]}] ${r.title} (\`${r.id}\`, ${r.at}).${task}${body ? `\n${body}` : ""}`;
}

/**
 * Job text for Process requests: where the project md and the reports file are, the open
 * reports themselves, and the cleanup the bot owes afterwards (allowed even in review mode).
 */
export function buildProcessRequestsInstruction(input: {
  mdPath: string;
  reportsPath: string;
  projectName: string;
  reports: readonly Report[];
}): string {
  const header = `# Reports for ${input.projectName}`;
  return [
    `Project: ${input.mdPath}. Process the open requests (bug reports and change requests) logged in ${input.reportsPath}. They are listed below.`,
    input.reports.map((r, i) => reportText(r, i + 1)).join("\n\n"),
    `When you have handled them, clear the processed entries from ${input.reportsPath}, leaving only its header (the "${header}" line and the "_Format: projentic-reports v1_" line). ` +
      `That cleanup is allowed even in review mode: it is the one file edit review mode permits. Write the file atomically (temp file in the same folder, then rename).`,
  ].join("\n\n");
}
