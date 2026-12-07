/** Process requests job text. Run with `npm test` from ui/. */
import { buildProcessRequestsInstruction, openReports, type Report } from "./reports";

function eq<T>(a: T, b: T, msg: string) {
  if (a !== b) throw new Error(`${msg}: ${String(a)} vs ${String(b)}`);
}

const r = (over: Partial<Report>): Report => ({
  id: "r_00000001",
  kind: "bug",
  at: "2026-12-07T01:40:00Z",
  status: "open",
  task: null,
  title: "Parser drops the last task",
  body: "",
  ...over,
});

eq(
  openReports([r({}), r({ id: "r_2", status: "sent" }), r({ id: "r_3", status: "done" })]).length,
  1,
  "only open reports are processed",
);

const text = buildProcessRequestsInstruction({
  mdPath: "/p/plan.md",
  reportsPath: "/p/plan.reports.md",
  projectName: "Plan",
  reports: [
    r({ body: "It loses it\non save." }),
    r({ id: "r_00000002", kind: "change", title: "Wider cards", task: { title: "Fix it", id: "t_abc" } }),
  ],
});
eq(text.startsWith("Project: /p/plan.md. Process the open requests"), true, "points at the md");
eq(text.includes("logged in /p/plan.reports.md"), true, "points at the reports file");
eq(
  text.includes("1. [Bug] Parser drops the last task (`r_00000001`, 2026-12-07T01:40:00Z).\nIt loses it\non save."),
  true,
  "report 1 with body",
);
eq(text.includes("2. [Change request] Wider cards (`r_00000002`"), true, "report 2");
eq(text.includes("Linked task: Fix it (`t_abc`)."), true, "task link");
eq(text.includes("clear the processed entries from /p/plan.reports.md"), true, "tells the bot to clear");
eq(text.includes('leaving only its header (the "# Reports for Plan" line'), true, "keeps the header");
eq(text.includes("allowed even in review mode"), true, "review-mode carve-out");

console.log("reports.test ok");
