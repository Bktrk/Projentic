import { useCallback, useEffect, useState } from "react";
import type { Task } from "@/lib/types";
import {
  onPointerDrop,
  subscribePointerDrag,
  usePointerDropHover,
  type DropMode,
} from "@/lib/drag-drop";

type DropSpot =
  | { kind: "task"; id: string; mode: DropMode }
  | { kind: "group"; id: string };

function idsInGroup(tasks: Task[], groupId: string, exclude?: string) {
  return tasks
    .filter((t) => t.groupId === groupId && t.id !== exclude)
    .slice()
    .sort((a, b) => a.order - b.order)
    .map((t) => t.id);
}

export function useOutlineTaskDrag({
  tasks,
  reorderTasks,
  updateTask,
  enabled = true,
}: {
  tasks: Task[];
  reorderTasks: (ids: string[]) => void;
  updateTask: (id: string, patch: Partial<Task>) => void;
  enabled?: boolean;
}) {
  const hover = usePointerDropHover();
  const [dragId, setDragId] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) return;
    return subscribePointerDrag((ids) => {
      setDragId(ids[0] ?? null);
    });
  }, [enabled]);

  const placeInGroup = useCallback(
    (
      destGroupId: string,
      drag: string,
      targetId: string | null,
      mode: "before" | "after" = "after",
    ) => {
      const dragTask = tasks.find((t) => t.id === drag);
      if (!dragTask || drag === targetId) return;

      if (dragTask.groupId === destGroupId && targetId) {
        const list = idsInGroup(tasks, destGroupId);
        const without = list.filter((id) => id !== drag);
        const ti = without.indexOf(targetId);
        if (ti < 0) return;
        const at = mode === "after" ? ti + 1 : ti;
        without.splice(at, 0, drag);
        reorderTasks(without);
        return;
      }

      if (dragTask.groupId !== destGroupId) {
        updateTask(drag, { groupId: destGroupId });
      }
      const dest = idsInGroup(tasks, destGroupId, drag);
      if (targetId && dest.includes(targetId)) {
        let ti = dest.indexOf(targetId);
        if (mode === "after") ti += 1;
        dest.splice(Math.max(0, ti), 0, drag);
      } else {
        dest.push(drag);
      }
      reorderTasks(dest);
    },
    [tasks, reorderTasks, updateTask],
  );

  const applyDrop = useCallback(
    (drag: string, spot: DropSpot | null) => {
      if (!spot) return;
      if (spot.kind === "group") {
        placeInGroup(spot.id, drag, null);
        return;
      }
      const target = tasks.find((t) => t.id === spot.id);
      if (!target?.groupId) return;
      placeInGroup(target.groupId, drag, spot.id, spot.mode === "before" ? "before" : "after");
    },
    [placeInGroup, tasks],
  );

  useEffect(() => {
    if (!enabled) return;
    return onPointerDrop(({ ids, hit }) => {
      const drag = ids[0];
      if (!drag) return;
      if (hit?.zone === "row") {
        applyDrop(drag, {
          kind: "task",
          id: hit.id,
          mode: hit.mode === "before" ? "before" : "after",
        });
        return;
      }
      if (hit?.zone === "group") {
        applyDrop(drag, { kind: "group", id: hit.id });
      }
    });
  }, [applyDrop, enabled]);

  const taskDropMode = (taskId: string): DropMode | null => {
    if (!enabled || !dragId) return null;
    if (hover?.zone === "row" && hover.id === taskId) {
      return hover.mode ?? null;
    }
    return null;
  };

  const isGroupDropTarget = (groupId: string) =>
    enabled && !!dragId && hover?.zone === "group" && hover.id === groupId;

  return {
    dragId: enabled ? dragId : null,
    taskDropMode,
    isGroupDropTarget,
  };
}
