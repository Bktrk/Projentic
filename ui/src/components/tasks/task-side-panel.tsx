import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ListChecks, ListX, Search, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { useLayerGroups, useOnLayerProjects } from "@/lib/selectors";
import {
  flattenGroupTree,
  flattenGroupTreeVisible,
  groupHasChildren,
  groupSubtreeIds,
} from "@/lib/group-tree";
import { groupColor, projectColor, type Task } from "@/lib/types";
import { ProjectChoiceLabel } from "@/components/ui/project-choice";
import { Button, IconButton } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { GroupHeader } from "@/components/ui/group-header";
import { ListRow, ListRowTitle } from "@/components/ui/list-row";
import { SidePanel } from "@/components/ui/side-panel";
import { startGripDrag } from "@/lib/drag-drop";

export const TASK_PANEL_DND = "application/x-bp-task-ids";

export function readTaskDragIds(e: React.DragEvent): string[] {
  try {
    const raw =
      e.dataTransfer.getData(TASK_PANEL_DND) ||
      e.dataTransfer.getData("text/plain");
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      return parsed.filter((x): x is string => typeof x === "string");
    }
  } catch {
    /* ignore */
  }
  return [];
}

export function TaskSidePanel({
  tasks,
  hint,
  footer,
  renderMeta,
  onCollapse,
  hideEmptyGroups,
  onPickTask,
  excludeIds,
  pickFilter,
  autoFocusSearch,
  embedded,
}: {
  tasks: Task[];
  hint: string;
  footer?: ReactNode;
  renderMeta?: (task: Task) => ReactNode;
  onCollapse?: () => void;
  hideEmptyGroups?: boolean;
  /** Click / Enter adds this task (create-checklist picker). */
  onPickTask?: (id: string) => void;
  excludeIds?: ReadonlySet<string>;
  /** Extra filter for pick mode (e.g. unlocked chain roots only). */
  pickFilter?: (task: Task) => boolean;
  autoFocusSearch?: boolean;
  embedded?: boolean;
}) {
  const layerProjects = useOnLayerProjects();
  const layerFolders = useStore((s) => s.layerFolders ?? []);
  const groups = useLayerGroups();
  const selectTask = useStore((s) => s.selectTask);
  const selectTasks = useStore((s) => s.selectTasks);
  const toggleTaskSelection = useStore((s) => s.toggleTaskSelection);
  const clearTaskSelection = useStore((s) => s.clearTaskSelection);
  const openCalendarDetail = useStore((s) => s.openCalendarDetail);
  const selectedTaskIds = useStore((s) => s.selectedTaskIds);
  const collapsedIds = useStore((s) => s.settings.collapsedGroupIds ?? []);
  const toggleCollapsedGroup = useStore((s) => s.toggleCollapsedGroup);
  const clickTimer = useRef<number | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const pressRef = useRef<{
    id: string;
    x: number;
    y: number;
    dragged: boolean;
  } | null>(null);
  const [query, setQuery] = useState("");
  const [hi, setHi] = useState(0);
  const q = query.trim().toLowerCase();
  const pickMode = !!onPickTask;
  const blocked = excludeIds ?? new Set<string>();
  const selected = useMemo(
    () => new Set(selectedTaskIds),
    [selectedTaskIds],
  );
  const collapsed = useMemo(() => new Set(collapsedIds), [collapsedIds]);

  const pool = useMemo(() => {
    let out = blocked.size ? tasks.filter((t) => !blocked.has(t.id)) : tasks;
    if (pickFilter) out = out.filter(pickFilter);
    return out;
  }, [tasks, blocked, pickFilter]);

  const nameHit = (name: string) => !q || name.toLowerCase().includes(q);

  const sections = useMemo(() => {
    const showLabels = layerProjects.length > 1;
    return layerProjects.map((project) => {
      const tree = q
        ? flattenGroupTree(groups, project.id)
        : flattenGroupTreeVisible(groups, project.id, collapsed);
      const pPool = pool.filter((t) => t.projectId === project.id);
      const ungrouped = pPool.filter(
        (t) => !t.groupId || !groups.some((g) => g.id === t.groupId),
      );
      const visibleUngrouped = ungrouped.filter((t) => nameHit(t.name));
      return {
        project,
        label: showLabels ? project.name : "",
        tree,
        pool: pPool,
        visibleUngrouped,
      };
    });
  }, [layerProjects, groups, collapsed, q, pool]);

  const hasMatches = useMemo(() => {
    if (!q) return true;
    return pool.some(
      (t) =>
        nameHit(t.name) ||
        nameHit(groups.find((g) => g.id === t.groupId)?.name ?? ""),
    );
  }, [q, pool, groups]);

  const visibleFlat = useMemo(() => {
    const out: Task[] = [];
    for (const sec of sections) {
      for (const g of sec.tree) {
        const groupHit = !!q && nameHit(g.name);
        if (!q && collapsed.has(g.id)) continue;
        for (const t of sec.pool) {
          if (t.groupId === g.id && (groupHit || nameHit(t.name))) out.push(t);
        }
      }
      out.push(...sec.visibleUngrouped);
    }
    return out;
  }, [sections, q, collapsed]);

  useEffect(() => {
    setHi(0);
  }, [q]);

  useEffect(() => {
    if (hi >= visibleFlat.length) setHi(Math.max(0, visibleFlat.length - 1));
  }, [visibleFlat.length, hi]);

  useEffect(() => {
    if (autoFocusSearch) searchRef.current?.focus();
  }, [autoFocusSearch]);

  const pickAt = (index: number) => {
    const t = visibleFlat[index];
    if (t && onPickTask) onPickTask(t.id);
  };

  const startDrag = (e: React.DragEvent, task: Task) => {
    if (clickTimer.current) {
      window.clearTimeout(clickTimer.current);
      clickTimer.current = null;
    }
    let ids = selected.has(task.id) ? [...selectedTaskIds] : [task.id];
    if (!selected.has(task.id)) {
      selectTask(task.id);
      ids = [task.id];
    }
    const payload = JSON.stringify(ids);
    e.dataTransfer.setData(TASK_PANEL_DND, payload);
    e.dataTransfer.setData("text/plain", payload);
    e.dataTransfer.effectAllowed = "move";
  };

  const onRowClick = (taskId: string) => {
    if (pickMode) {
      onPickTask?.(taskId);
      return;
    }
    if (clickTimer.current) window.clearTimeout(clickTimer.current);
    clickTimer.current = window.setTimeout(() => {
      clickTimer.current = null;
      toggleTaskSelection(taskId);
    }, 220);
  };

  const onRowOpen = (taskId: string) => {
    if (pickMode) {
      onPickTask?.(taskId);
      return;
    }
    if (clickTimer.current) {
      window.clearTimeout(clickTimer.current);
      clickTimer.current = null;
    }
    openCalendarDetail(taskId);
  };

  const selectGroup = (
    e: React.MouseEvent,
    ids: string[],
    mode: "add" | "set",
  ) => {
    if (mode === "add" || e.ctrlKey || e.metaKey) {
      selectTasks([...new Set([...useStore.getState().selectedTaskIds, ...ids])]);
    } else {
      selectTasks(ids);
    }
  };

  const unselectGroup = (ids: string[]) => {
    const drop = new Set(ids);
    selectTasks(
      useStore.getState().selectedTaskIds.filter((id) => !drop.has(id)),
    );
  };

  const renderRow = (t: Task, index?: number) => (
    <ListRow
      key={t.id}
      selected={
        pickMode
          ? visibleFlat[hi]?.id === t.id
          : selected.has(t.id)
      }
      draggable={!pickMode}
      onClick={() => {
        if (pressRef.current?.dragged) return;
        onRowClick(t.id);
      }}
      onDoubleClick={() => onRowOpen(t.id)}
      onPointerDown={(e) => {
        if (pickMode || e.button !== 0) return;
        pressRef.current = {
          id: t.id,
          x: e.clientX,
          y: e.clientY,
          dragged: false,
        };
      }}
      onPointerMove={(e) => {
        const press = pressRef.current;
        if (!press || press.id !== t.id || press.dragged) return;
        if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < 8) return;
        press.dragged = true;
        if (clickTimer.current) {
          window.clearTimeout(clickTimer.current);
          clickTimer.current = null;
        }
        const ids = selected.has(t.id) ? [...selectedTaskIds] : [t.id];
        startGripDrag(e, ids, "task");
      }}
      onPointerUp={() => {
        window.setTimeout(() => {
          if (pressRef.current?.id === t.id) pressRef.current = null;
        }, 0);
      }}
      onPointerCancel={() => {
        pressRef.current = null;
      }}
      onDragStart={(e) => startDrag(e, t)}
      className="w-full cursor-grab flex-col items-start active:cursor-grabbing"
    >
      <ListRowTitle completed={t.status === "completed"} className="w-full">
        {t.name}
      </ListRowTitle>
      {renderMeta?.(t)}
    </ListRow>
  );

  return (
    <SidePanel
      title="Steps"
      embedded={embedded}
      hint={
        <>
          {hint}
          {!pickMode && selectedTaskIds.length > 0
            ? ` · ${selectedTaskIds.length} selected`
            : ""}
        </>
      }
      onCollapse={onCollapse}
      collapseLabel="Collapse step list"
      actions={
        pickMode ? undefined : (
        <Button
          variant="ghost"
          size="xs"
          disabled={selectedTaskIds.length === 0}
          onClick={() => clearTaskSelection()}
          title="Clear selected"
        >
          Clear
        </Button>
        )
      }
      footer={footer}
    >
      <div className="sticky top-0 z-10 mb-2 bg-elevated pb-1">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            ref={searchRef}
            size="sm"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search steps…"
            className="pl-7 pr-7"
            aria-label="Search steps"
            onKeyDown={(e) => {
              if (!pickMode) return;
              if (e.key === "Enter") {
                e.preventDefault();
                pickAt(hi);
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                if (visibleFlat.length) {
                  setHi((i) => (i + 1) % visibleFlat.length);
                }
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                if (visibleFlat.length) {
                  setHi((i) => (i - 1 + visibleFlat.length) % visibleFlat.length);
                }
              }
            }}
          />
          {query && (
            <IconButton
              type="button"
              size="icon-xs"
              className="absolute right-1 top-1/2 -translate-y-1/2"
              aria-label="Clear search"
              onClick={() => setQuery("")}
            >
              <X />
            </IconButton>
          )}
        </div>
      </div>

      {q && !hasMatches && (
        <p className="px-2 py-3 text-xs text-muted-foreground">
          No matches for “{query.trim()}”
        </p>
      )}

      {sections.map((sec) => {
        const groupBlocks = sec.tree
          .map((g) => {
            const groupHit = !!q && nameHit(g.name);
            const list = sec.pool.filter(
              (t) => t.groupId === g.id && (groupHit || nameHit(t.name)),
            );
            return { g, list };
          })
          .filter(({ list }) => !(hideEmptyGroups || q) || list.length > 0);

        if (
          (hideEmptyGroups || q) &&
          groupBlocks.length === 0 &&
          sec.visibleUngrouped.length === 0
        ) {
          return null;
        }

        return (
          <div key={sec.project.id} className="mb-1">
            {sec.label ? (
              <h2 className="mb-2 px-1 text-[11px] font-semibold tracking-tight">
                <ProjectChoiceLabel
                  name={sec.label}
                  color={projectColor(sec.project, layerFolders)}
                />
              </h2>
            ) : null}

            {groupBlocks.map(({ g, list }) => {
              const isCollapsed = !q && collapsed.has(g.id);
              const hasKids = groupHasChildren(groups, g.id, sec.project.id);
              const canCollapse = hasKids || list.length > 0;
              return (
                <div
                  key={g.id}
                  className="mb-3"
                  style={{ marginLeft: g.depth * 10 }}
                >
                  <GroupHeader
                    name={g.name}
                    color={groupColor(g.id, groups)}
                    count={list.length}
                    canCollapse={canCollapse}
                    collapsed={isCollapsed}
                    onToggle={() => toggleCollapsedGroup(g.id)}
                    className="mb-1"
                  >
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      title="Select process. Double-click: include nested."
                      onClick={(e) => {
                        e.stopPropagation();
                        if (e.detail !== 1) return;
                        selectGroup(
                          e,
                          tasks
                            .filter((t) => t.groupId === g.id)
                            .map((t) => t.id),
                          "set",
                        );
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        const subtree = groupSubtreeIds(groups, g.id);
                        selectGroup(
                          e,
                          tasks
                            .filter((t) => subtree.has(t.groupId))
                            .map((t) => t.id),
                          "set",
                        );
                      }}
                    >
                      <ListChecks />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      title="Unselect process. Double-click: include nested."
                      onClick={(e) => {
                        e.stopPropagation();
                        if (e.detail !== 1) return;
                        unselectGroup(
                          tasks
                            .filter((t) => t.groupId === g.id)
                            .map((t) => t.id),
                        );
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        const subtree = groupSubtreeIds(groups, g.id);
                        unselectGroup(
                          tasks
                            .filter((t) => subtree.has(t.groupId))
                            .map((t) => t.id),
                        );
                      }}
                    >
                      <ListX />
                    </Button>
                  </GroupHeader>
                  {!isCollapsed && (
                    <div className="space-y-1">
                      {list.map(renderRow)}
                      {list.length === 0 && (
                        <p className="px-2 py-1 text-[11px] text-muted-foreground">
                          No tasks
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {sec.visibleUngrouped.length > 0 && (
              <div className="mb-3">
                <h3 className="mb-1 px-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Ungrouped{" "}
                  <span className="tabular text-muted-foreground/70">
                    ({sec.visibleUngrouped.length})
                  </span>
                </h3>
                <div className="space-y-1">
                  {sec.visibleUngrouped.map(renderRow)}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </SidePanel>
  );
}
