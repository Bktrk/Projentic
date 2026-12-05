export type TaskStatus = "active" | "completed";
export type KanbanColumn = "todo" | "in_progress" | "done";
export type ViewName = "outline" | "board" | "notes" | "graph";

export interface Group {
  id: string;
  name: string;
  parentId: string | null;
  color: string;
  body: string;
  dependsOnIds: string[];
  order: number;
}

export interface Tag {
  id: string;
  name: string;
  color: string;
}

export interface Task {
  id: string;
  name: string;
  description: string;
  status: TaskStatus;
  kanbanColumn: KanbanColumn;
  tagIds: string[];
  groupId: string;
  dependsOnIds: string[];
  utilizeIds: string[];
  mayUtilizeIds: string[];
  order: number;
}

export interface Note {
  id: string;
  title: string;
  content: string;
  taskIds: string[];
  groupIds: string[];
  tagIds: string[];
}

export interface Outline {
  projectName: string;
  exportedAt: string | null;
  versionNote: string | null;
  preamble: string;
  groups: Group[];
  tags: Tag[];
  tasks: Task[];
  notes: Note[];
  flow?: unknown;
}

export interface ExampleFile {
  fileName: string;
  path: string;
}

export interface WorkspaceSnapshot {
  examples: ExampleFile[];
  suggestedPath: string | null;
}

export interface OpenedOutline {
  path: string;
  outline: Outline;
}

export interface SettledEvent {
  path: string;
  outline: Outline;
}

export function mintId(prefix: string): string {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${prefix}${hex}`;
}

export function childGroups(outline: Outline, parentId: string | null): Group[] {
  return outline.groups
    .filter((group) => (group.parentId ?? null) === parentId)
    .sort((left, right) => left.order - right.order);
}

export function tasksInGroup(outline: Outline, groupId: string): Task[] {
  return outline.tasks
    .filter((task) => task.groupId === groupId)
    .sort((left, right) => left.order - right.order);
}

export function taskName(outline: Outline, id: string): string {
  return outline.tasks.find((task) => task.id === id)?.name ?? id;
}

export function groupName(outline: Outline, id: string): string {
  return outline.groups.find((group) => group.id === id)?.name ?? id;
}

export function groupOf(outline: Outline, groupId: string): Group | undefined {
  return outline.groups.find((group) => group.id === groupId);
}

export function withColumn(task: Task, column: KanbanColumn): Task {
  return {
    ...task,
    kanbanColumn: column,
    status: column === "done" ? "completed" : "active",
  };
}

export function mapTask(outline: Outline, taskId: string, update: (task: Task) => Task): Outline {
  return {
    ...outline,
    tasks: outline.tasks.map((task) => (task.id === taskId ? update(task) : task)),
  };
}

export function preferTask(outline: Outline, current: string | null): string | null {
  if (current && outline.tasks.some((task) => task.id === current)) return current;
  const active = outline.tasks.find((task) => task.status === "active");
  return (active ?? outline.tasks[0])?.id ?? null;
}

export function preferNote(outline: Outline, current: string | null): string | null {
  if (current && outline.notes.some((note) => note.id === current)) return current;
  return outline.notes[0]?.id ?? null;
}

export const COLUMN_LABEL: Record<KanbanColumn, string> = {
  todo: "To do",
  in_progress: "In progress",
  done: "Done",
};
