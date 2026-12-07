import { uid } from "./utils";

export const MAX_JOB_TASKS = 40;
const MAX_TITLE = 80;

type Titled = { id: string; name: string };
type ChecklistLike = { id: string; projectId: string; name: string; taskIds: string[]; createdAt: string };

export const newJobId = () => uid("j_");

const clip = (s: string) => {
  const one = s.replace(/\s+/g, " ").trim();
  return one.length > MAX_TITLE ? `${one.slice(0, MAX_TITLE - 1)}…` : one;
};
const ref = (t: Titled) => `${clip(t.name)} (\`${t.id}\`)`;

/** Latest checklist made this session for the project that touches the selection (or any, when nothing is selected). */
export function pickSessionChecklist<C extends ChecklistLike>(
  lists: readonly C[],
  projectId: string,
  selectedIds: readonly string[],
  sinceISO: string,
): C | null {
  const sel = new Set(selectedIds);
  const fresh = lists
    .filter((c) => c.projectId === projectId && c.createdAt >= sinceISO)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  return fresh.find((c) => sel.size === 0 || c.taskIds.some((id) => sel.has(id))) ?? null;
}

/** Pointer-style job text: ids and titles only, the bot reads the md itself. */
export function buildJobInstruction(input: {
  mdPath: string;
  tasks: readonly Titled[];
  checklist?: { id: string; name: string; items: readonly Titled[] } | null;
}): string {
  const parts = [`Project: ${input.mdPath}.`];
  if (input.tasks.length > 0) {
    const shown = input.tasks.slice(0, MAX_JOB_TASKS).map(ref).join(", ");
    const more = input.tasks.length - MAX_JOB_TASKS;
    parts.push(`Tasks: ${shown}${more > 0 ? ` (+${more} more)` : ""}.`);
  }
  const cl = input.checklist;
  if (cl && cl.items.length > 0) {
    const items = cl.items
      .slice(0, MAX_JOB_TASKS)
      .map((t, i) => `${i + 1}. ${ref(t)}`)
      .join("; ");
    const more = cl.items.length - MAX_JOB_TASKS;
    parts.push(`Checklist: ${clip(cl.name)} (\`${cl.id}\`): ${items}${more > 0 ? `; (+${more} more)` : ""}.`);
  }
  return parts.join(" ");
}
