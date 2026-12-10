/** Ask Outline to open a task's parents, scroll to it, and flash the row. */
let pendingTaskId: string | null = null;

export function requestOutlineReveal(taskId: string) {
  pendingTaskId = taskId;
  window.dispatchEvent(new CustomEvent("projentic-reveal-task"));
}

export function peekOutlineReveal(): string | null {
  return pendingTaskId;
}

export function takeOutlineReveal(): string | null {
  const id = pendingTaskId;
  pendingTaskId = null;
  return id;
}
