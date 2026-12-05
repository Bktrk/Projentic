import { useMemo, useState } from "react";
import type { Group, Outline, Task } from "../types";
import { childGroups, groupOf, taskName, tasksInGroup } from "../types";

interface OutlineViewProps {
  outline: Outline;
  selectedTaskId: string | null;
  onSelect: (taskId: string) => void;
  onToggle: (taskId: string) => void;
}

export function OutlineView({ outline, selectedTaskId, onSelect, onToggle }: OutlineViewProps) {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const roots = childGroups(outline, null);

  return (
    <div className="outline">
      <div className="toolbar">
        <input
          id="outline-filter"
          className="search"
          value={query}
          placeholder="Filter tasks"
          onChange={(event) => setQuery(event.target.value)}
        />
        <span className="muted">{outline.tasks.length} tasks</span>
      </div>
      {outline.preamble ? <p className="preamble">{outline.preamble}</p> : null}
      <div className="outline-scroll">
        {roots.map((group) => (
          <GroupBlock
            key={group.id}
            outline={outline}
            group={group}
            depth={0}
            needle={needle}
            selectedTaskId={selectedTaskId}
            onSelect={onSelect}
            onToggle={onToggle}
          />
        ))}
        {outline.tasks.length === 0 ? (
          <p className="empty">This outline has notes only. Open Notes to read them.</p>
        ) : null}
      </div>
    </div>
  );
}

function GroupBlock({
  outline,
  group,
  depth,
  needle,
  selectedTaskId,
  onSelect,
  onToggle,
}: {
  outline: Outline;
  group: Group;
  depth: number;
  needle: string;
  selectedTaskId: string | null;
  onSelect: (taskId: string) => void;
  onToggle: (taskId: string) => void;
}) {
  const tasks = tasksInGroup(outline, group.id).filter((task) => matches(task, needle));
  const children = childGroups(outline, group.id);
  const groupMatches = !needle || group.name.toLowerCase().includes(needle);
  const visibleChildren = children.filter((child) =>
    branchVisible(outline, child, needle),
  );
  if (!groupMatches && tasks.length === 0 && visibleChildren.length === 0) {
    return null;
  }
  const allTasks = tasksInGroup(outline, group.id);
  const done = allTasks.filter((task) => task.status === "completed").length;

  return (
    <section className="group" style={{ marginLeft: depth * 16 }}>
      <header className="group-head">
        <span className="swatch" style={{ background: group.color }} />
        <h2>{group.name}</h2>
        <span className="muted">
          {done}/{allTasks.length}
        </span>
      </header>
      {group.body ? <p className="group-body">{group.body}</p> : null}
      <ul className="task-list">
        {tasks.map((task) => (
          <TaskRow
            key={task.id}
            outline={outline}
            task={task}
            selected={task.id === selectedTaskId}
            onSelect={onSelect}
            onToggle={onToggle}
          />
        ))}
      </ul>
      {visibleChildren.map((child) => (
        <GroupBlock
          key={child.id}
          outline={outline}
          group={child}
          depth={depth + 1}
          needle={needle}
          selectedTaskId={selectedTaskId}
          onSelect={onSelect}
          onToggle={onToggle}
        />
      ))}
    </section>
  );
}

function TaskRow({
  outline,
  task,
  selected,
  onSelect,
  onToggle,
}: {
  outline: Outline;
  task: Task;
  selected: boolean;
  onSelect: (taskId: string) => void;
  onToggle: (taskId: string) => void;
}) {
  const done = task.status === "completed";
  const preview = task.description.split("\n").find((line) => line.trim()) ?? "";
  const depends = task.dependsOnIds.map((id) => taskName(outline, id));
  return (
    <li>
      <button
        type="button"
        className={selected ? "task-row selected" : "task-row"}
        onClick={() => onSelect(task.id)}
      >
        <span
          role="checkbox"
          aria-checked={done}
          className={done ? "check done" : "check"}
          onClick={(event) => {
            event.stopPropagation();
            onToggle(task.id);
          }}
        />
        <span className="task-copy">
          <span className={done ? "task-name done" : "task-name"}>{task.name}</span>
          {preview ? <span className="task-preview">{preview}</span> : null}
          {depends.length > 0 ? (
            <span className="edge-line">Depends on {depends.join(", ")}</span>
          ) : null}
        </span>
        <span className={`pill ${task.kanbanColumn}`}>{label(task)}</span>
      </button>
    </li>
  );
}

function label(task: Task): string {
  if (task.kanbanColumn === "in_progress") return "in progress";
  if (task.status === "completed") return "done";
  return "active";
}

function matches(task: Task, needle: string): boolean {
  if (!needle) return true;
  return (
    task.name.toLowerCase().includes(needle) ||
    task.description.toLowerCase().includes(needle)
  );
}

function branchVisible(outline: Outline, group: Group, needle: string): boolean {
  if (!needle) return true;
  if (group.name.toLowerCase().includes(needle)) return true;
  if (tasksInGroup(outline, group.id).some((task) => matches(task, needle))) return true;
  return childGroups(outline, group.id).some((child) => branchVisible(outline, child, needle));
}

export function TaskDetail({
  outline,
  taskId,
  onRename,
  onDescribe,
  onColumn,
}: {
  outline: Outline;
  taskId: string | null;
  onRename: (name: string) => void;
  onDescribe: (description: string) => void;
  onColumn: (column: Task["kanbanColumn"]) => void;
}) {
  const task = outline.tasks.find((item) => item.id === taskId) ?? null;
  const group = task ? groupOf(outline, task.groupId) : undefined;
  const links = useMemo(() => {
    if (!task) return [];
    return [
      ["Depends", task.dependsOnIds],
      ["Uses", task.utilizeIds],
      ["May use", task.mayUtilizeIds],
    ] as const;
  }, [task]);

  if (!task) {
    return (
      <aside className="detail">
        <p className="empty">Select a task to edit it. Changes stay local until you save.</p>
      </aside>
    );
  }

  return (
    <aside className="detail">
      <p className="eyebrow">{group?.name ?? "Task"}</p>
      <input className="title-input" value={task.name} onChange={(event) => onRename(event.target.value)} />
      <label className="field">
        <span>Board</span>
        <select value={task.kanbanColumn} onChange={(event) => onColumn(event.target.value as Task["kanbanColumn"])}>
          <option value="todo">To do</option>
          <option value="in_progress">In progress</option>
          <option value="done">Done</option>
        </select>
      </label>
      <label className="field grow">
        <span>Description</span>
        <textarea value={task.description} onChange={(event) => onDescribe(event.target.value)} />
      </label>
      {links.map(([label, ids]) =>
        ids.length ? (
          <div key={label} className="link-block">
            <span className="eyebrow">{label}</span>
            <ul>
              {ids.map((id) => (
                <li key={id}>{taskName(outline, id)}</li>
              ))}
            </ul>
          </div>
        ) : null,
      )}
      <p className="id-line">{task.id}</p>
    </aside>
  );
}
