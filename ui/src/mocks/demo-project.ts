/**
 * Browser workspace built from the repo outlines:
 *   examples/from-triangle.md
 *   examples/engine-direction.md
 * Copies live in ./outlines so this folder can be deleted on its own.
 * The desktop app never calls this.
 */
import engineDirectionMd from "./outlines/engine-direction.md?raw";
import fromTriangleMd from "./outlines/from-triangle.md?raw";
import { untracked } from "@/lib/history";
import { parseSaveText } from "@/lib/save-io";
import { useStore } from "@/lib/store";
import { DEFAULT_NAV_ORDER, type KanbanColumnId, type Task, type ViewType } from "@/lib/types";
import { isBrowserShell } from "@/mocks/browser-shell";

const VIEW_ALIASES: Record<string, ViewType> = {
  outline: "list",
  planning: "planning",
  board: "planning",
  kanban: "planning",
  checklists: "planning",
  calendar: "planning",
  relationships: "deps",
  relationship: "deps",
  "agent jobs": "agent-jobs",
  agents: "agent-jobs",
  gallery: "notes",
};

/** `?view=planning` (or a nav label such as Outline) selects that view after load. */
export function openRequestedView() {
  if (typeof window === "undefined") return;
  const raw = new URLSearchParams(window.location.search).get("view");
  if (!raw) return;
  const key = raw.trim().toLowerCase();
  const view = (DEFAULT_NAV_ORDER.includes(key as ViewType) ? key : VIEW_ALIASES[key]) as
    | ViewType
    | undefined;
  if (!view || !DEFAULT_NAV_ORDER.includes(view)) return;
  useStore.getState().setView(view);
}

const TRIANGLE_DONE = [
  "t_bpeopenws",
  "t_bperun",
  "t_bpeown",
  "t_bpevbattrs",
  "t_bpevbsame",
  "t_bpedepth",
  "t_bpemvp",
  "t_bpecamdrive",
  "t_bpeteximg",
  "t_bpetexsample",
  "t_bpepaintcpu",
  "t_bpepaintstamp",
  "t_bpepaintupload",
] as const;

const TRIANGLE_PROGRESS = ["t_bpesurfquad", "t_bpesurforbit"] as const;

const ENGINE_DONE = ["t_c5fd1e13"] as const;

const ENGINE_PROGRESS = [
  "t_2692ac6e",
  "t_bpedualpaint",
  "t_a0d3e821",
  "t_bdf447dc",
  "t_5d3ace1d",
  "t_c88a4f37",
  "t_c5ae891d",
  "t_08fe3d19",
  "t_27269fe6",
] as const;

const PROOF_IMAGES: Record<string, ProofKind> = {
  t_bperun: "triangle",
  t_bpevbsame: "buffer",
  t_bpecamdrive: "camera",
  t_bpetexsample: "texture",
  t_bpepaintupload: "stamp",
  t_c5fd1e13: "quad",
};

type ProofKind = "triangle" | "buffer" | "camera" | "texture" | "stamp" | "quad";

type Column = "done" | "in_progress" | "todo";

function columnFor(id: string): Column {
  if ((TRIANGLE_DONE as readonly string[]).includes(id) || (ENGINE_DONE as readonly string[]).includes(id)) {
    return "done";
  }
  if (
    (TRIANGLE_PROGRESS as readonly string[]).includes(id) ||
    (ENGINE_PROGRESS as readonly string[]).includes(id)
  ) {
    return "in_progress";
  }
  return "todo";
}

/** Even spread from 1 Dec 2026 through 31 Jan 2027, in outline order. */
function dueOn(index: number, count: number): string {
  const start = Date.UTC(2026, 11, 1);
  const span = 62;
  const day = Math.round((index / Math.max(count - 1, 1)) * (span - 1));
  return new Date(start + day * 86_400_000).toISOString().slice(0, 10);
}

function paintProof(kind: ProofKind): string {
  if (typeof document === "undefined") return "";
  const canvas = document.createElement("canvas");
  canvas.width = 960;
  canvas.height = 600;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  ctx.fillStyle = "#16191f";
  ctx.fillRect(0, 0, 960, 600);
  ctx.save();
  ctx.translate(480, 270);
  if (kind === "triangle") {
    ctx.beginPath();
    ctx.moveTo(0, -150);
    ctx.lineTo(170, 130);
    ctx.lineTo(-170, 130);
    ctx.closePath();
    const g = ctx.createLinearGradient(-170, -150, 170, 130);
    g.addColorStop(0, "#e05c5c");
    g.addColorStop(0.5, "#4caf7a");
    g.addColorStop(1, "#3d7ee6");
    ctx.fillStyle = g;
    ctx.fill();
  } else if (kind === "buffer") {
    const verts: Array<[number, number, string]> = [
      [0, -140, "#e05c5c"],
      [160, 120, "#3d7ee6"],
      [-160, 120, "#4caf7a"],
    ];
    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    verts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath();
    ctx.stroke();
    for (const [x, y, color] of verts) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, 18, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === "camera") {
    ctx.strokeStyle = "rgba(45,181,160,0.85)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, 20, 200, 70, -0.4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "#d4a017";
    ctx.fillRect(-36, -20, 72, 48);
    ctx.fillStyle = "#2db5a0";
    ctx.beginPath();
    ctx.arc(168, -8, 10, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === "texture" || kind === "stamp" || kind === "quad") {
    const size = kind === "quad" ? 220 : 150;
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        ctx.fillStyle = (x + y) % 2 === 0 ? "#d7d2c8" : "#2a313c";
        ctx.fillRect(-size + (x * size) / 4, -size + (y * size) / 4, size / 4, size / 4);
      }
    }
    if (kind === "stamp" || kind === "quad") {
      const grad = ctx.createRadialGradient(20, 10, 8, 20, 10, kind === "quad" ? 78 : 54);
      grad.addColorStop(0, "rgba(224,92,92,0.95)");
      grad.addColorStop(1, "rgba(224,92,92,0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(20, 10, kind === "quad" ? 78 : 54, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
  const caption =
    kind === "triangle"
      ? "RGB triangle"
      : kind === "buffer"
        ? "Position and UV"
        : kind === "camera"
          ? "Orbit"
          : kind === "texture"
            ? "Sampled image"
            : kind === "stamp"
              ? "Click stamp"
              : "Textured quad";
  ctx.fillStyle = "rgba(255,255,255,0.88)";
  ctx.font = "600 28px sans-serif";
  ctx.fillText(caption, 36, 548);
  return canvas.toDataURL("image/png");
}

function importOutline(text: string): string | null {
  const parsed = parseSaveText(text);
  if (!parsed.ok) return null;
  const imported = useStore.getState().importSave(parsed.data, { prefer: "project" });
  return imported.kind === "outline" ? imported.projectId : null;
}

function tagForGroup(name: string): "vulkan" | "camera" | "paint" | "editor" | "direction" | "decision" {
  const n = name.toLowerCase();
  if (n.includes("camera") || n.includes("orbit")) return "camera";
  if (n.includes("decision") || n.startsWith("dec ")) return "decision";
  if (n.includes("direction")) return "direction";
  if (n.includes("edit") || n.includes("gui")) return "editor";
  if (n.includes("paint") || n.includes("stamp") || n.includes("surface") || n.includes("slice")) {
    return "paint";
  }
  return "vulkan";
}

/** Groups in outline order, tasks inside each group in outline order. */
function tasksInOutlineOrder(projectId: string): Task[] {
  const store = useStore.getState();
  const groups = store.groups.filter((g) => g.projectId === projectId);
  const children = new Map<string | null, typeof groups>();
  for (const group of groups) {
    const list = children.get(group.parentId) ?? [];
    list.push(group);
    children.set(group.parentId, list);
  }
  for (const list of children.values()) list.sort((a, b) => a.order - b.order);
  const tasks = store.tasks.filter((t) => t.projectId === projectId);
  const out: Task[] = [];
  const walk = (parentId: string | null) => {
    for (const group of children.get(parentId) ?? []) {
      out.push(
        ...tasks
          .filter((t) => t.groupId === group.id)
          .slice()
          .sort((a, b) => a.order - b.order),
      );
      walk(group.id);
    }
  };
  walk(null);
  return out;
}

function placeTasks(projectId: string, tagIds: Record<string, string>) {
  const store = useStore.getState();
  const groups = new Map(
    store.groups.filter((g) => g.projectId === projectId).map((g) => [g.id, g.name]),
  );
  const tasks = tasksInOutlineOrder(projectId);
  const now = new Date().toISOString();
  tasks.forEach((task, index) => {
    const column = columnFor(task.id);
    const status = column === "done" ? "completed" : "active";
    const kanbanColumn: KanbanColumnId = column;
    const groupName = groups.get(task.groupId) ?? "";
    const tag = tagIds[tagForGroup(groupName)];
    const imageKind = PROOF_IMAGES[task.id];
    const patch: Partial<Task> = {
      status,
      completedAt: status === "completed" ? now : null,
      kanbanColumn,
      dueDate: dueOn(index, tasks.length),
      tagIds: tag ? [tag] : task.tagIds,
    };
    if (imageKind) {
      const src = paintProof(imageKind);
      if (src) patch.completionImage = src;
    }
    store.updateTask(task.id, patch);
  });
}

function ensureTags(projectId: string): Record<string, string> {
  const specs: Array<[string, string]> = [
    ["vulkan", "#3d7ee6"],
    ["camera", "#2db5a0"],
    ["paint", "#e05c5c"],
    ["editor", "#8b5cf6"],
    ["direction", "#d4a017"],
    ["decision", "#e07a3a"],
  ];
  const ids: Record<string, string> = {};
  for (const [name, color] of specs) {
    ids[name] = useStore.getState().createTag(projectId, name, color);
  }
  return ids;
}

/**
 * Load the two outlines when there is no desktop runtime.
 * Returns false in the desktop app so the real workspace load still runs.
 */
export function seedBrowserWorkspace(): boolean {
  if (!isBrowserShell()) return false;
  if (useStore.getState().projects.length > 0) return true;
  untracked(() => {
    const triangleId = importOutline(fromTriangleMd);
    const engineId = importOutline(engineDirectionMd);
    const store = useStore.getState();
    for (const id of [triangleId, engineId]) {
      if (!id) continue;
      store.setProjectLayerOn(id, true);
      const tags = ensureTags(id);
      placeTasks(id, tags);
    }
    const walk = useStore.getState().tags.find((t) => t.id === "tag_bpewalk");
    if (walk) useStore.getState().updateTag(walk.id, { name: "walk" });
    if (triangleId) {
      store.createCustomChecklist(triangleId, "Stamp proof", [...TRIANGLE_DONE]);
      store.createCustomChecklist(triangleId, "Texture edit", [
        "t_bpesurfquad",
        "t_bpesurforbit",
        "t_bpeeditenter",
        "t_bpeeditalloc",
        "t_bpeeditgate",
        "t_bpeeditleave",
      ]);
    }
    if (engineId) {
      store.createCustomChecklist(engineId, "First slice", [
        "t_c5fd1e13",
        "t_a0d3e821",
        "t_31100bd2",
        "t_c4f99530",
        "t_4e6a2164",
        "t_1a793923",
      ]);
    }
    if (triangleId) {
      const noteId = store.createNote(triangleId, "Stamp proof notes");
      store.updateNote(noteId, {
        content:
          "The stamp path paints on the CPU, then uploads. Keep the camera drive with the texture sample.",
      });
    }
    if (engineId) {
      const noteId = store.createNote(engineId, "Slice direction");
      store.updateNote(noteId, {
        content:
          "The first slice is the quad. Direction notes stay with the decision list.",
      });
    }
    if (triangleId) {
      useStore.setState({
        activeProjectId: triangleId,
        selectedTaskId: null,
        selectedTaskIds: [],
        selectedNoteId: null,
      });
    }
    layoutGraph([triangleId, engineId].filter((id): id is string => !!id));
    useStore.getState().updateSettings({ graphDepthReachAhead: 64 });
  });
  return true;
}

/**
 * Pin a wide, group-by-column arrangement.
 * The default pack turns a long dependency chain into a tower, and fitting
 * that tower next to the second project shrinks every node.
 */
function layoutGraph(projectIds: string[]) {
  const store = useStore.getState();
  const groups = store.groups;
  const tasks = store.tasks;
  let y0 = 40;
  const colW = 210;
  const rowH = 86;
  for (const projectId of projectIds) {
    const pGroups = groups
      .filter((g) => g.projectId === projectId)
      .slice()
      .sort((a, b) => a.order - b.order);
    const roots = pGroups.filter((g) => !g.parentId);
    const columns: string[][] = [];
    const tasksIn = (groupId: string) =>
      tasks
        .filter((t) => t.groupId === groupId)
        .slice()
        .sort((a, b) => a.order - b.order)
        .map((t) => t.id);
    const pushGroup = (groupId: string) => {
      const ids = tasksIn(groupId);
      if (ids.length) columns.push(ids);
      for (const child of pGroups.filter((g) => g.parentId === groupId)) pushGroup(child.id);
    };
    for (const root of roots) pushGroup(root.id);
    let maxRows = 1;
    columns.forEach((ids, ci) => {
      maxRows = Math.max(maxRows, ids.length);
      ids.forEach((id, ri) => {
        store.updateTask(id, { graphX: 120 + ci * colW, graphY: y0 + ri * rowH });
      });
    });
    y0 += maxRows * rowH + 180;
  }
}
