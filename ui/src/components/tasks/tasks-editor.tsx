import { useEffect, useMemo, useRef, useState } from "react";
import {
  Plus,
  Trash2,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { useProjectGroups, useProjectTasks } from "@/lib/selectors";
import { groupColor } from "@/lib/types";
import {
  flattenGroupTree,
  flattenGroupTreeVisible,
  groupHasChildren,
  groupSubtreeIds,
} from "@/lib/group-tree";
import { IconButton } from "@/components/ui/button";

import { Input } from "@/components/ui/input";
import { Panel, PanelBody, PanelHeader } from "@/components/ui/panel";
import { GroupHeader } from "@/components/ui/group-header";
import { DragHandle } from "@/components/ui/drag-handle";
import { cn } from "@/lib/utils";
import {
  cnDropRow,
  dropIndicatorClassName,
  type DropMode,
} from "@/lib/drag-drop";

interface TasksEditorProps {
  projectId: string;
  className?: string;
  /** When set, keep that group and its child groups / their tasks. */
  focusId?: string | null;
}

type DropSpot =
  | { kind: "task"; id: string; mode: "before" | "after" }
  | { kind: "group"; id: string };

/** Fast bulk task setup: grouped list, + name + Enter to create, delete. */
export function TasksEditor({ projectId, className, focusId = null }: TasksEditorProps) {
  const groups = useProjectGroups(projectId);
  const tasks = useProjectTasks(projectId);
  const createTask = useStore((s) => s.createTask);
  const deleteTask = useStore((s) => s.deleteTask);
  const updateTask = useStore((s) => s.updateTask);
  const reorderTasks = useStore((s) => s.reorderTasks);

  const [addingFor, setAddingFor] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [dragId, setDragId] = useState<string | null>(null);
  const [drop, setDrop] = useState<DropSpot | null>(null);
  const dragIdRef = useRef<string | null>(null);
  const dropRef = useRef<DropSpot | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const flat = useMemo(() => {
    const visible = flattenGroupTreeVisible(groups, projectId, collapsed);
    if (!focusId) return visible;
    const keep = groupSubtreeIds(groups, focusId);
    if (keep.size === 0) return visible;
    return flattenGroupTree(groups, projectId).filter((g) => keep.has(g.id));
  }, [groups, projectId, collapsed, focusId]);

  useEffect(() => {
    if (addingFor) inputRef.current?.focus();
  }, [addingFor]);

  const bumpCapitalize = (el: HTMLInputElement | null) => {
    if (!el) return;
    el.setAttribute("autocapitalize", "off");
    el.blur();
    requestAnimationFrame(() => {
      el.setAttribute("autocapitalize", "sentences");
      el.focus();
    });
  };

  const startAdd = (groupId: string) => {
    setAddingFor(groupId);
    setDraft("");
  };

  const submit = (groupId: string) => {
    const name = draft.trim();
    if (!name) return;
    const id = createTask(projectId, { name, groupId }, { select: false });
    if (!id) return;
    setDraft("");
    requestAnimationFrame(() => bumpCapitalize(inputRef.current));
  };

  const toggleCollapse = (id: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const idsInGroup = (groupId: string, exclude?: string) =>
    tasks
      .filter((t) => t.groupId === groupId && t.id !== exclude)
      .slice()
      .sort((a, b) => a.order - b.order)
      .map((t) => t.id);

  const placeInGroup = (
    destGroupId: string,
    drag: string,
    targetId: string | null,
    mode: "before" | "after" = "after",
  ) => {
    const dragTask = tasks.find((t) => t.id === drag);
    if (!dragTask || drag === targetId) return;

    if (dragTask.groupId === destGroupId && targetId) {
      const list = idsInGroup(destGroupId);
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
    const dest = idsInGroup(destGroupId, drag);
    if (targetId && dest.includes(targetId)) {
      let ti = dest.indexOf(targetId);
      if (mode === "after") ti += 1;
      dest.splice(Math.max(0, ti), 0, drag);
    } else {
      dest.push(drag);
    }
    reorderTasks(dest);
    setCollapsed((prev) => {
      const next = new Set(prev);
      next.delete(destGroupId);
      return next;
    });
  };

  const applyDrop = (drag: string, spot: DropSpot | null) => {
    if (!spot) return;
    if (spot.kind === "group") {
      placeInGroup(spot.id, drag, null);
      return;
    }
    const target = tasks.find((t) => t.id === spot.id);
    if (!target?.groupId) return;
    placeInGroup(target.groupId, drag, spot.id, spot.mode);
  };

  const hitTest = (clientX: number, clientY: number): DropSpot | null => {
    const stack = document.elementsFromPoint(clientX, clientY);
    for (const el of stack) {
      if (!(el instanceof HTMLElement)) continue;
      const groupEl = el.closest("[data-drop-group]") as HTMLElement | null;
      const taskEl = el.closest("[data-drop-task]") as HTMLElement | null;
      if (taskEl) {
        const id = taskEl.dataset.dropTask;
        if (!id || id === dragIdRef.current) continue;
        const rect = taskEl.getBoundingClientRect();
        const mode: DropMode =
          clientY < rect.top + rect.height / 2 ? "before" : "after";
        return { kind: "task", id, mode };
      }
      if (groupEl) {
        const id = groupEl.dataset.dropGroup;
        if (id) return { kind: "group", id };
      }
    }
    return null;
  };

  const endDrag = (clientX: number, clientY: number) => {
    const drag = dragIdRef.current;
    const spot = hitTest(clientX, clientY) ?? dropRef.current;
    dragIdRef.current = null;
    dropRef.current = null;
    setDragId(null);
    setDrop(null);
    if (drag) applyDrop(drag, spot);
  };

  const onHandlePointerDown = (e: React.PointerEvent, id: string) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragIdRef.current = id;
    setDragId(id);
  };

  const onHandlePointerMove = (e: React.PointerEvent) => {
    if (!dragIdRef.current) return;
    const spot = hitTest(e.clientX, e.clientY);
    dropRef.current = spot;
    setDrop(spot);
  };

  const onHandlePointerUp = (e: React.PointerEvent) => {
    if (!dragIdRef.current) return;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    endDrag(e.clientX, e.clientY);
  };

  return (
    <div ref={rootRef} className={cn("space-y-3", className)}>
      {groups.length === 0 && (
        <p className="text-xs text-muted-foreground">
          Create a task group first, then add tasks into it.
        </p>
      )}

      <div className="space-y-3 pr-0.5">
        {flat.map((g) => {
          const list = tasks
            .filter((t) => t.groupId === g.id)
            .slice()
            .sort((a, b) => a.order - b.order);
          const isAdding = addingFor === g.id;
          const isCollapsed = collapsed.has(g.id);
          const hasKids = groupHasChildren(groups, g.id, projectId);
          const canCollapse = hasKids || list.length > 0;
          const isGroupDrop =
            !!dragId && drop?.kind === "group" && drop.id === g.id;

          return (
            <Panel
              key={g.id}
              className={cn(
                isGroupDrop &&
                  "border-primary/50 bg-primary/5 ring-1 ring-primary/30",
              )}
              style={{ marginLeft: g.depth * 10 }}
            >
              <PanelHeader data-drop-group={g.id}>
                <GroupHeader
                  name={g.name}
                  color={groupColor(g.id, groups)}
                  count={list.length}
                  canCollapse={canCollapse}
                  collapsed={isCollapsed}
                  onToggle={() => toggleCollapse(g.id)}
                  className="min-w-0 flex-1 px-0"
                >
                  <IconButton
                    type="button"
                    title={`Add task to ${g.name}`}
                    aria-label={`Add task to ${g.name}`}
                    onClick={() =>
                      isAdding ? setAddingFor(null) : startAdd(g.id)
                    }
                  >
                    <Plus
                      className={cn(
                        "transition-transform",
                        isAdding && "rotate-45",
                      )}
                    />
                  </IconButton>
                </GroupHeader>
              </PanelHeader>

              {!isCollapsed && (
                <>
                  <PanelBody className="space-y-0.5">
                    {list.map((t) => {
                      const isSource = dragId === t.id;
                      const isTarget =
                        drop?.kind === "task" && drop.id === t.id;
                      const mode = isTarget ? drop.mode : null;
                      return (
                        <li key={t.id} className="list-none">
                          {isTarget && mode === "before" && (
                            <div
                              className={cn(
                                dropIndicatorClassName(),
                                "mb-0.5",
                              )}
                            />
                          )}
                          <div
                            data-drop-task={t.id}
                            className={cnDropRow(
                              isSource,
                              isTarget,
                              mode,
                              "gap-1.5 px-1.5 py-1",
                            )}
                          >
                            <DragHandle
                              label={`Drag ${t.name}`}
                              onPointerDown={(e) =>
                                onHandlePointerDown(e, t.id)
                              }
                              onPointerMove={onHandlePointerMove}
                              onPointerUp={onHandlePointerUp}
                              onPointerCancel={onHandlePointerUp}
                            />
                            <Input
                              size="sm"
                              value={t.name}
                              onChange={(e) =>
                                updateTask(t.id, { name: e.target.value })
                              }
                              className="flex-1 border-transparent bg-transparent px-1.5 shadow-none focus-visible:border-border focus-visible:bg-background"
                              aria-label="Task name"
                            />
                            <IconButton
                              type="button"
                              title="Delete task"
                              aria-label={`Delete ${t.name}`}
                              onClick={() => deleteTask(t.id)}
                            >
                              <Trash2 className="text-muted-foreground" />
                            </IconButton>
                          </div>
                          {isTarget && mode === "after" && (
                            <div
                              className={cn(
                                dropIndicatorClassName(),
                                "mt-0.5",
                              )}
                            />
                          )}
                        </li>
                      );
                    })}
                    {list.length === 0 && !isAdding && (
                      <div
                        data-drop-group={g.id}
                        className={cn(
                          "rounded-md px-3 py-2 text-[11px] text-muted-foreground",
                          isGroupDrop && "bg-primary/10 text-foreground",
                        )}
                      >
                        Empty — press + to add, or drop a task here
                      </div>
                    )}
                  </PanelBody>

                  {isAdding && (
                    <div className="border-t border-border px-2 py-1.5">
                      <Input
                        ref={inputRef}
                        size="sm"
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        placeholder="Task name — Enter to add"
                        autoCapitalize="sentences"
                        autoCorrect="on"
                        autoComplete="off"
                        enterKeyHint="done"
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            submit(g.id);
                          } else if (e.key === "Escape") {
                            setAddingFor(null);
                            setDraft("");
                          }
                        }}
                      />
                      <p className="mt-1 px-0.5 text-[10px] text-muted-foreground">
                        Enter adds another · Esc closes
                      </p>
                    </div>
                  )}
                </>
              )}
            </Panel>
          );
        })}
      </div>
      {dragId && (
        <p className="px-1 text-[10px] text-muted-foreground">
          Drop on a task to reorder · drop on a group name to move it there
        </p>
      )}
    </div>
  );
}
export { TasksEditorDialog } from "@/components/edit-panels-dialog";
