/**
 * Agent job text + checklist pick tests. Run with `npm test` from ui/.
 */
import { buildJobInstruction, newJobId, pickSessionChecklist } from "./agent-job";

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

console.log("agent-job tests passed");
