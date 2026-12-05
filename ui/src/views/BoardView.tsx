import type { DragEvent } from "react";
import type { KanbanColumn, Outline, Task } from "../types";
import { COLUMN_LABEL, groupOf } from "../types";

const COLUMNS: KanbanColumn[] = ["todo", "in_progress", "done"];

interface BoardViewProps {
  outline: Outline;
  selectedTaskId: string | null;
  onSelect: (taskId: string) => void;
  onMove: (taskId: string, column: KanbanColumn) => void;
}

export function BoardView({ outline, selectedTaskId, onSelect, onMove }: BoardViewProps) {
  return (
    <div className="board">
      {COLUMNS.map((column) => {
        const tasks = outline.tasks
          .filter((task) => task.kanbanColumn === column)
          .sort((left, right) => left.order - right.order);
        return (
          <section
            key={column}
            className="column"
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              const taskId = event.dataTransfer.getData("text/plain");
              if (taskId) onMove(taskId, column);
            }}
          >
            <header>
              <h2>{COLUMN_LABEL[column]}</h2>
              <span className="count">{tasks.length}</span>
            </header>
            <div className="column-body">
              {tasks.map((task) => (
                <Card
                  key={task.id}
                  outline={outline}
                  task={task}
                  selected={task.id === selectedTaskId}
                  onSelect={onSelect}
                />
              ))}
              {tasks.length === 0 ? <p className="empty drop">Drop a task here</p> : null}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function Card({
  outline,
  task,
  selected,
  onSelect,
}: {
  outline: Outline;
  task: Task;
  selected: boolean;
  onSelect: (taskId: string) => void;
}) {
  const group = groupOf(outline, task.groupId);
  const onDragStart = (event: DragEvent<HTMLButtonElement>) => {
    event.dataTransfer.setData("text/plain", task.id);
    event.dataTransfer.effectAllowed = "move";
  };
  return (
    <button
      type="button"
      draggable
      className={selected ? "card selected" : "card"}
      onDragStart={onDragStart}
      onClick={() => onSelect(task.id)}
    >
      <span className="card-stripe" style={{ background: group?.color ?? "#8d6e63" }} />
      <span className="card-body">
        <span className="card-title">{task.name}</span>
        <span className="card-group">{group?.name ?? "Ungrouped"}</span>
      </span>
    </button>
  );
}
