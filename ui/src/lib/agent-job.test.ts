/**
 * Agent job text + checklist pick tests. Run with `npm test` from ui/.
 */
import { buildJobInstruction, dropToJob, newJobId, pickSessionChecklist } from "./agent-job";

function eq<T>(a: T, b: T, msg: string) {
  if (a !== b) throw new Error(`${msg}: ${String(a)} vs ${String(b)}`);
}

const t = (id: string, name: string) => ({ id, name });

eq(/^j_[0-9a-f]{8}$/.test(newJobId()), true, "job id shape");

eq(
  buildJobInstruction({ mdPath: "/p/project.md", tasks: [t("t_a1", "Fix  bug"), t("t_b2", "Ship")] }),
  "Project: /p/project.md. Tasks: Fix bug (`t_a1`), Ship (`t_b2`).",
  "tasks only",
);
eq(
  buildJobInstruction({
    mdPath: "/p/project.md",
    tasks: [t("t_a1", "A")],
    checklist: { id: "cl_9", name: "Launch", items: [t("t_a1", "A"), t("t_b2", "B")] },
  }),
  "Project: /p/project.md. Tasks: A (`t_a1`). Checklist: Launch (`cl_9`): 1. A (`t_a1`); 2. B (`t_b2`).",
  "tasks and checklist",
);
eq(
  buildJobInstruction({
    mdPath: "/p.md",
    tasks: [],
    checklist: { id: "cl_9", name: "L", items: [t("t_a1", "A")] },
  }),
  "Project: /p.md. Checklist: L (`cl_9`): 1. A (`t_a1`).",
  "checklist only",
);
const many = Array.from({ length: 43 }, (_, i) => t(`t_${i}`, `n${i}`));
eq(buildJobInstruction({ mdPath: "/p.md", tasks: many }).endsWith("(`t_39`) (+3 more)."), true, "cap");
eq(buildJobInstruction({ mdPath: "/p.md", tasks: [t("t_x", "y".repeat(200))] }).includes("…"), true, "title clip");

const cl = (id: string, projectId: string, at: string, taskIds: string[]) => ({
  id,
  projectId,
  name: id,
  taskIds,
  createdAt: at,
});
const lists = [
  cl("old", "p", "2026-01-01T00:00:00Z", ["t_a"]),
  cl("mid", "p", "2026-12-06T10:00:00Z", ["t_a"]),
  cl("new", "p", "2026-12-06T11:00:00Z", ["t_z"]),
  cl("other", "q", "2026-12-06T12:00:00Z", ["t_a"]),
];
const since = "2026-12-06T00:00:00Z";
eq(pickSessionChecklist(lists, "p", [], since)?.id, "new", "latest when nothing selected");
eq(pickSessionChecklist(lists, "p", ["t_a"], since)?.id, "mid", "latest touching selection");
eq(pickSessionChecklist(lists, "p", ["t_q"], since), null, "none touching selection");
eq(pickSessionChecklist(lists, "q", [], "2027-01-01T00:00:00Z"), null, "nothing since start");

// drop -> job: same text Send job builds with only that task selected
const all = [t("t_a", "Alpha"), t("t_b", "Beta"), t("t_z", "Zed")];
const proj = { id: "p", sourcePath: "/p/project.md" };
const dropTask = { id: "t_b", name: "Beta", projectId: "p" };
const plain = dropToJob({ task: dropTask, tasks: all, project: proj, mode: "build", checklists: lists, sinceISO: since, jobId: "j_1" });
eq(plain.ok, true, "drop ok");
if (plain.ok) {
  eq(plain.payload.jobId, "j_1", "drop job id");
  eq(plain.payload.project, "/p/project.md", "drop project path");
  eq(plain.payload.mode, "build", "drop passes the mode through");
  eq(
    plain.payload.instruction,
    buildJobInstruction({ mdPath: "/p/project.md", tasks: [dropTask] }),
    "drop instruction equals Send job with that one task",
  );
}
const withList = dropToJob({
  task: { id: "t_a", name: "Alpha", projectId: "p" },
  tasks: all,
  project: proj,
  mode: "review",
  checklists: lists,
  sinceISO: since,
});
if (!withList.ok) throw new Error("drop with checklist failed");
eq(
  withList.payload.instruction,
  buildJobInstruction({
    mdPath: "/p/project.md",
    tasks: [t("t_a", "Alpha")],
    checklist: { id: "mid", name: "mid", items: [t("t_a", "Alpha")] },
  }),
  "drop picks the session checklist touching the task, like Send job",
);
eq(withList.payload.mode, "review", "drop review mode");
eq(/^j_[0-9a-f]{8}$/.test(withList.payload.jobId), true, "drop mints a job id");
const noFile = dropToJob({ task: dropTask, tasks: all, project: { id: "p", sourcePath: null }, mode: "review", checklists: [], sinceISO: since });
eq(noFile.ok, false, "no md file is refused");
const wrongProject = dropToJob({ task: { ...dropTask, projectId: "q" }, tasks: all, project: proj, mode: "review", checklists: [], sinceISO: since });
eq(wrongProject.ok, false, "task from another project is refused");
eq(dropToJob({ task: dropTask, tasks: all, project: undefined, mode: "review", checklists: [], sinceISO: since }).ok, false, "no project is refused");

console.log("agent-job tests passed");
