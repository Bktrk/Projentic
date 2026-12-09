import { useEffect, useMemo, useState } from "react";
import { TaskRow } from "./task-row";
import { useStore } from "@/lib/store";
import {
  useLayerGroups,
  useLayerTags,
  useLayerTasks,
  useOnLayerProjects,
} from "@/lib/selectors";
import { groupColor, projectColor } from "@/lib/types";
import type { Task } from "@/lib/types";
import { ColorDot } from "@/components/ui/color-dot";
import { HslColorControl } from "@/components/ui/hsl-color-control";
import type {
  OutlineImportAnalysis,
  OutlineTaskConflict,
} from "@/lib/store";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { EmptyState } from "@/components/ui/empty-state";
import { ViewHeader } from "@/components/ui/view-header";
import { GroupHeader } from "@/components/ui/group-header";
import { MiddleTruncate } from "@/components/ui/middle-truncate";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  ListTree,
  ListTodo,
  Upload,
  ListChecks,
  ListX,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
} from "lucide-react";
import {
  flattenGroupTree,
  groupHasChildren,
  groupSubtreeIds,
} from "@/lib/group-tree";
import { GroupMenu } from "@/components/groups/group-menu";
import { openOutlineLocal } from "@/lib/local-files";
import { importFailMessage } from "@/lib/save-io";
import { useOutlineTaskDrag } from "@/lib/outline-task-drag";
import { peekOutlineReveal, takeOutlineReveal } from "@/components/tasks/outline-reveal";
import { markWatchedMemoryClean } from "@/lib/watched-file";
import { cn } from "@/lib/utils";

/** Per-id collapse overlay. Collapse-all writes every id; toggling one writes only that id. */
function foldIds(
  prev: Map<string, boolean>,
  ids: Iterable<string>,
  collapsed: boolean,
): Map<string, boolean> {
  const next = new Map(prev);
  for (const id of ids) next.set(id, collapsed);
  return next;
}

export function TaskList({ search = "" }: { search?: string }) {
  const projectId = useStore((s) => s.activeProjectId);
  const tags = useLayerTags();
  const groups = useLayerGroups();
  const tasks = useLayerTasks();
  const layerProjects = useOnLayerProjects();
  const openGroupGraph = useStore((s) => s.openGroupGraph);
  const setView = useStore((s) => s.setView);
  const selectTasks = useStore((s) => s.selectTasks);
  const selectedTaskIds = useStore((s) => s.selectedTaskIds);
  const outlineNudgeGroups = useStore((s) => s.outlineNudgeGroups);
  const importSave = useStore((s) => s.importSave);
  const analyzeOutlineImport = useStore((s) => s.analyzeOutlineImport);
  const applyOutlineImportBase = useStore((s) => s.applyOutlineImportBase);
  const applyOutlineImportOverwrite = useStore(
    (s) => s.applyOutlineImportOverwrite,
  );
  const reorderTasks = useStore((s) => s.reorderTasks);
  const updateTask = useStore((s) => s.updateTask);

  const [importAnalysis, setImportAnalysis] =
    useState<OutlineImportAnalysis | null>(null);
  const [conflictQueue, setConflictQueue] = useState<OutlineTaskConflict[]>(
    [],
  );
  const [importSummary, setImportSummary] = useState<string | null>(null);

  const collapsedIds = useStore((s) => s.settings.collapsedGroupIds ?? []);
  const toggleCollapsedGroup = useStore((s) => s.toggleCollapsedGroup);
  const collapsedGroups = useMemo(() => new Set(collapsedIds), [collapsedIds]);
  const collapsedProjectIds = useStore(
    (s) => s.settings.collapsedProjectIds ?? [],
  );
  const toggleCollapsedProject = useStore((s) => s.toggleCollapsedProject);
  const updateProject = useStore((s) => s.updateProject);
  const layerFolders = useStore((s) => s.layerFolders ?? []);
  const collapsedProjects = useMemo(
    () => new Set(collapsedProjectIds),
    [collapsedProjectIds],
  );
  const [projectFoldById, setProjectFoldById] = useState<Map<string, boolean>>(
    () => new Map(),
  );
  const [groupFoldById, setGroupFoldById] = useState<Map<string, boolean>>(
    () => new Map(),
  );
  const [forcedOpen, setForcedOpen] = useState<Set<string>>(() => new Set());
  const groupById = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);
  const groupIsCollapsed = (id: string) => {
    if (forcedOpen.has(id)) return false;
    if (groupFoldById.has(id)) return groupFoldById.get(id)!;
    return collapsedGroups.has(id);
  };
  const projectIsCollapsed = (id: string) => {
    if (forcedOpen.has(id)) return false;
    if (projectFoldById.has(id)) return projectFoldById.get(id)!;
    return collapsedProjects.has(id);
  };
  const dropForced = (ids: Iterable<string>) => {
    setForcedOpen((prev) => {
      let next: Set<string> | null = null;
      for (const id of ids) {
        if (!prev.has(id)) continue;
        next ??= new Set(prev);
        next.delete(id);
      }
      return next ?? prev;
    });
  };
  const setOneGroupFold = (id: string, collapsed: boolean) => {
    dropForced([id]);
    setGroupFoldById((prev) => foldIds(prev, [id], collapsed));
    if (collapsedGroups.has(id) !== collapsed) toggleCollapsedGroup(id);
  };
  const setOneProjectFold = (id: string, collapsed: boolean) => {
    dropForced([id]);
    setProjectFoldById((prev) => foldIds(prev, [id], collapsed));
    if (collapsedProjects.has(id) !== collapsed) toggleCollapsedProject(id);
  };
  const projectsClosed =
    layerProjects.length > 0 &&
    layerProjects.every((p) => projectIsCollapsed(p.id));
  const groupsClosed =
    groups.length > 0 && groups.every((g) => groupIsCollapsed(g.id));
  const projectGroupsClosed = (projectId: string) => {
    const mine = groups.filter((g) => g.projectId === projectId);
    return mine.length > 0 && mine.every((g) => groupIsCollapsed(g.id));
  };
  const hiddenByAncestor = (parentId: string | null | undefined) => {
    let current = parentId ?? null;
    while (current) {
      if (groupIsCollapsed(current)) return true;
      current = groupById.get(current)?.parentId ?? null;
    }
    return false;
  };

  useEffect(() => {
    let timer = 0;
    const reveal = () => {
      const id = peekOutlineReveal();
      if (!id) return;
      const task = useStore.getState().tasks.find((t) => t.id === id);
      if (!task) return;
      takeOutlineReveal();
      const open = new Set<string>();
      if (task.projectId) open.add(task.projectId);
      let groupId: string | null = task.groupId;
      while (groupId) {
        open.add(groupId);
        groupId = groupById.get(groupId)?.parentId ?? null;
      }
      setForcedOpen(open);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const row = document.querySelector(`[data-drop-id="${CSS.escape(id)}"]`);
        if (!(row instanceof HTMLElement)) return;
        row.scrollIntoView({ behavior: "smooth", block: "center" });
        row.animate(
          [
            { backgroundColor: "color-mix(in srgb, var(--app-accent) 42%, transparent)" },
            { backgroundColor: "color-mix(in srgb, var(--app-accent) 0%, transparent)" },
          ],
          { duration: 900, easing: "cubic-bezier(0.22, 0.61, 0.36, 1)" },
        );
      }, 400);
    };
    reveal();
    window.addEventListener("projentic-reveal-task", reveal);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("projentic-reveal-task", reveal);
    };
  }, [groupById]);
  const [flashOutline, setFlashOutline] = useState(false);
  const openEditOutline = useStore((s) => s.openEditOutline);

  const formatWhen = (iso: string | undefined) => {
    if (!iso) return "unknown";
    try {
      return new Date(iso).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      });
    } catch {
      return iso;
    }
  };

  const pickAndImportOutline = async () => {
    const result = await openOutlineLocal();
    if (!result.ok) {
      const msg = importFailMessage(result.reason);
      if (msg) window.alert(msg);
      return;
    }
    if (!projectId) {
      try {
        const r = importSave(result.data, { prefer: "project" });
        if (result.filename && r.projectId) {
          useStore.getState().updateProject(r.projectId, {
            sourcePath: result.filename,
          });
        }
        markWatchedMemoryClean();
      } catch (err) {
        window.alert(
          err instanceof Error
            ? err.message
            : "Could not import outline. Check the file format.",
        );
      }
      return;
    }
    runOutlineImportData(result.data);
  };

  const runOutlineImportData = (data: unknown) => {
    if (!projectId) return;
    try {
      const analysis = analyzeOutlineImport(
        projectId,
        data as Parameters<typeof analyzeOutlineImport>[1],
      );
      applyOutlineImportBase(analysis);
      const summaryParts = [
        analysis.stats.newTasks
          ? `${analysis.stats.newTasks} new step(s)`
          : null,
        analysis.tagsToCreate.length
          ? `${analysis.tagsToCreate.length} new tag(s)`
          : null,
        analysis.groupsToCreate.length
          ? `${analysis.groupsToCreate.length} new process(es)`
          : null,
        analysis.stats.skippedTags
          ? `${analysis.stats.skippedTags} tag(s) skipped (already exist)`
          : null,
        analysis.stats.skippedGroups
          ? `${analysis.stats.skippedGroups} process(es) skipped (already exist)`
          : null,
      ].filter(Boolean);
      if (analysis.conflicts.length === 0) {
        markWatchedMemoryClean();
        setImportSummary(
          summaryParts.length
            ? `Import complete: ${summaryParts.join(" · ")}`
            : "Import complete — nothing new to add.",
        );
        setImportAnalysis(null);
        setConflictQueue([]);
        return;
      }
      setImportAnalysis(analysis);
      setConflictQueue(analysis.conflicts);
      setImportSummary(
        summaryParts.length
          ? `Imported: ${summaryParts.join(" · ")}. Resolve ${analysis.conflicts.length} step conflict(s).`
          : `${analysis.conflicts.length} step conflict(s) need a decision.`,
      );
    } catch (err) {
      console.error(err);
      window.alert(
        err instanceof Error
          ? err.message
          : "Could not import outline. Check the file format.",
      );
    }
  };

  const currentConflict = conflictQueue[0] ?? null;

  const advanceConflicts = (rest: OutlineTaskConflict[]) => {
    setConflictQueue(rest);
    if (rest.length === 0) {
      markWatchedMemoryClean();
      setImportAnalysis(null);
      setImportSummary((s) =>
        s ? `${s} All conflicts resolved.` : "All conflicts resolved.",
      );
    }
  };

  const onConflictSkip = () => {
    advanceConflicts(conflictQueue.slice(1));
  };

  const onConflictOverwrite = () => {
    if (!importAnalysis || !currentConflict) return;
    applyOutlineImportOverwrite(importAnalysis, currentConflict);
    advanceConflicts(conflictQueue.slice(1));
  };

  const onConflictOverwriteAll = () => {
    if (!importAnalysis) return;
    for (const c of conflictQueue) {
      applyOutlineImportOverwrite(importAnalysis, c);
    }
    advanceConflicts([]);
  };

  useEffect(() => {
    if (!outlineNudgeGroups) return;
    openEditOutline();
    setFlashOutline(true);
    const t = window.setTimeout(() => setFlashOutline(false), 2200);
    return () => window.clearTimeout(t);
  }, [outlineNudgeGroups, openEditOutline]);

  const q = search.trim().toLowerCase();
  const dragEnabled = !q;

  const { dragId, taskDropMode, isGroupDropTarget } = useOutlineTaskDrag({
    tasks,
    reorderTasks,
    updateTask,
    enabled: dragEnabled,
  });

  const filtered = useMemo(() => {
    if (!q) return tasks;
    return tasks.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q),
    );
  }, [tasks, q]);

  const sorted = useMemo(
    () => [...filtered].sort((a, b) => a.order - b.order),
    [filtered],
  );

  const renderRows = (list: Task[]) =>
    list.map((task) => (
      <TaskRow
        key={task.id}
        task={task}
        tags={tags}
        draggable={dragEnabled}
        isDragSource={dragId === task.id}
        dropMode={taskDropMode(task.id)}
      />
    ));

  const renderProjectGroups = (pid: string) =>
    flattenGroupTree(groups, pid).map((g) => {
      const list = sorted.filter((t) => t.groupId === g.id);
      if (list.length === 0 && q) return null;
      const isCollapsed = groupIsCollapsed(g.id);
      const ancestorClosed = hiddenByAncestor(g.parentId);
      const hasKids = groupHasChildren(groups, g.id, pid);
      const canCollapse = hasKids || list.length > 0;
      return (
        <div
          key={g.id}
          className="grid transition-[grid-template-rows] duration-300 ease-[cubic-bezier(0.22,0.61,0.36,1)]"
          style={{ gridTemplateRows: ancestorClosed ? "0fr" : "1fr" }}
        >
        <div className="min-h-0 overflow-hidden">
        <div
          data-drop-group={dragEnabled ? g.id : undefined}
          className={cn(
            "mb-4 rounded-lg transition-colors",
            isGroupDropTarget(g.id) && "bg-primary/5 ring-1 ring-primary/30",
            "data-[drop-over]:bg-primary/5 data-[drop-over]:ring-1 data-[drop-over]:ring-primary/30",
          )}
          style={{ marginLeft: g.depth * 12 }}
        >
          <GroupHeader
            name={g.name}
            color={groupColor(g.id, groups)}
            count={list.length}
            canCollapse={canCollapse}
            collapsed={isCollapsed}
            onToggle={() => {
              setOneGroupFold(g.id, !groupIsCollapsed(g.id));
            }}
            className="mb-1 px-2"
          >
            <Button
              type="button"
              variant="ghost"
              size="xs"
              title="Select process steps. Double-click: include nested processes. Ctrl/⌘: add to selection."
              onClick={(e) => {
                e.stopPropagation();
                if (e.detail !== 1) return;
                const addMode = e.ctrlKey || e.metaKey;
                const ids = tasks
                  .filter((t) => t.groupId === g.id)
                  .map((t) => t.id);
                if (addMode) {
                  selectTasks([...new Set([...selectedTaskIds, ...ids])]);
                } else {
                  selectTasks(ids);
                }
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                const addMode = e.ctrlKey || e.metaKey;
                const subtree = groupSubtreeIds(groups, g.id);
                const ids = tasks
                  .filter((t) => subtree.has(t.groupId))
                  .map((t) => t.id);
                if (addMode) {
                  selectTasks([
                    ...new Set([
                      ...useStore.getState().selectedTaskIds,
                      ...ids,
                    ]),
                  ]);
                } else {
                  selectTasks(ids);
                }
              }}
            >
              <ListChecks />
              <span className="hidden sm:inline">Select</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              title="Unselect process steps. Double-click: include nested processes. Ctrl/⌘: only remove these (keep rest)."
              onClick={(e) => {
                e.stopPropagation();
                if (e.detail !== 1) return;
                const ids = new Set(
                  tasks.filter((t) => t.groupId === g.id).map((t) => t.id),
                );
                selectTasks(selectedTaskIds.filter((id) => !ids.has(id)));
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                const subtree = groupSubtreeIds(groups, g.id);
                const ids = new Set(
                  tasks
                    .filter((t) => subtree.has(t.groupId))
                    .map((t) => t.id),
                );
                selectTasks(
                  useStore
                    .getState()
                    .selectedTaskIds.filter((id) => !ids.has(id)),
                );
              }}
            >
              <ListX />
              <span className="hidden sm:inline">Unselect</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => {
                openGroupGraph(g.id);
              }}
            >
              Graph
            </Button>
            <GroupMenu
              groupId={g.id}
              name={g.name}
              color={g.color}
              parentId={g.parentId}
            />
          </GroupHeader>
          <div
            className="grid transition-[grid-template-rows] duration-300 ease-[cubic-bezier(0.22,0.61,0.36,1)]"
            style={{ gridTemplateRows: isCollapsed ? "0fr" : "1fr" }}
          >
            <div className="min-h-0 overflow-hidden">
              {list.length ? (
                renderRows(list)
              ) : (
                <p className="px-2 text-[11px] text-muted-foreground">Empty process</p>
              )}
            </div>
          </div>
        </div>
        </div>
        </div>
      );
    });

  if (!projectId) {
    return (
      <EmptyState
        title="No system selected"
        description="Create or select a system from the sidebar."
      />
    );
  }

  const isEmpty = filtered.length === 0;
  const showProjectHeaders = layerProjects.length > 1;

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      {isEmpty ? (
        <EmptyState
          icon={<ListTree className="h-8 w-8 text-muted-foreground/50" />}
          title="Outline is empty"
          description={
            q
              ? "Nothing matches your search."
              : "Set up processes, steps, and tags to build your outline."
          }
        >
          {!q && (
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button
                size="sm"
                onClick={() => openEditOutline()}
                className={
                  flashOutline || outlineNudgeGroups
                    ? "animate-pulse ring-2 ring-primary ring-offset-2 ring-offset-background"
                    : undefined
                }
              >
                <ListTodo className="h-3.5 w-3.5" />
                Edit outline
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void pickAndImportOutline()}
                title="import processes/steps from save"
              >
                <Upload className="h-3.5 w-3.5" />
                Import
              </Button>
            </div>
          )}
        </EmptyState>
      ) : (
        <>
          <ViewHeader
            subtitle={
              <>
                {sorted.length} step{sorted.length === 1 ? "" : "s"} ·{" "}
                {groups.length} process{groups.length === 1 ? "" : "es"}
                {showProjectHeaders
                  ? ` · ${layerProjects.length} systems`
                  : ""}
              </>
            }
          >
            <Button
              size="sm"
              variant="ghost"
              className="h-7 gap-1.5"
              onClick={() => void pickAndImportOutline()}
              title="import processes/steps from save"
            >
              <Upload className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Import</span>
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-7"
              onClick={() => {
                const ids = layerProjects.map((p) => p.id);
                dropForced(ids);
                setProjectFoldById((prev) =>
                  foldIds(prev, ids, !projectsClosed),
                );
              }}
            >
              {projectsClosed ? "Expand systems" : "Collapse systems"}
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-7"
              onClick={() => {
                const ids = groups.map((g) => g.id);
                dropForced(ids);
                setGroupFoldById((prev) => foldIds(prev, ids, !groupsClosed));
              }}
            >
              {groupsClosed ? "Expand processes" : "Collapse processes"}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              className={
                flashOutline || outlineNudgeGroups
                  ? "h-7 gap-1.5 animate-pulse ring-2 ring-primary ring-offset-2 ring-offset-background"
                  : "h-7 gap-1.5"
              }
              onClick={() => openEditOutline()}
            >
              <ListTodo className="h-3.5 w-3.5" />
              Edit outline
            </Button>
          </ViewHeader>

          <div className="flex-1 overflow-y-auto px-2 py-2 sm:px-3">
            {layerProjects.map((project) => {
              const projectTaskCount = sorted.filter(
                (t) => t.projectId === project.id,
              ).length;
              if (q && projectTaskCount === 0) return null;
              const tint = projectColor(project, layerFolders);
              const inFolder = !!project.layerFolderId;
              const body = renderProjectGroups(project.id);
              const isCollapsed =
                showProjectHeaders && projectIsCollapsed(project.id);
              return (
                <section key={project.id} className="mb-6">
                  {showProjectHeaders && (
                    <div className="group/project mb-3 flex items-center gap-1.5 border-b border-border px-1 pb-2">
                      <button
                        type="button"
                        className="flex h-6 w-5 shrink-0 items-center justify-center text-muted-foreground hover:text-foreground"
                        onClick={() => {
                          setOneProjectFold(project.id, !isCollapsed);
                        }}
                        aria-expanded={!isCollapsed}
                        aria-label={
                          isCollapsed
                            ? `Expand ${project.name}`
                            : `Collapse ${project.name}`
                        }
                      >
                        {isCollapsed ? (
                          <ChevronRight className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </button>
                      {inFolder ? (
                        <span className="flex h-6 w-7 items-center justify-center">
                          <ColorDot
                            color={tint}
                            className="h-3.5 w-3.5"
                            title="Follows group color"
                          />
                        </span>
                      ) : (
                        <HslColorControl
                          value={tint}
                          onChange={(hex) =>
                            updateProject(project.id, { color: hex })
                          }
                          title={`Color for ${project.name}`}
                          className="h-6 w-7"
                        />
                      )}
                      <button
                        type="button"
                        className="min-w-0 flex-1 text-left text-sm font-semibold tracking-tight text-foreground hover:text-foreground/90"
                        onClick={() => {
                          setOneProjectFold(project.id, !isCollapsed);
                        }}
                      >
                        <MiddleTruncate>{project.name}</MiddleTruncate>
                      </button>
                      {groups.some((g) => g.projectId === project.id) && (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              type="button"
                              size="icon-xs"
                              variant="ghost"
                              className="opacity-0 group-hover/project:opacity-100 group-focus-within/project:opacity-100"
                              aria-label={
                                projectGroupsClosed(project.id)
                                  ? "Expand processes"
                                  : "Collapse processes"
                              }
                              onClick={() => {
                                const mine = groups
                                  .filter((g) => g.projectId === project.id)
                                  .map((g) => g.id);
                                const closed = projectGroupsClosed(project.id);
                                dropForced(mine);
                                setGroupFoldById((prev) =>
                                  foldIds(prev, mine, !closed),
                                );
                              }}
                            >
                              {projectGroupsClosed(project.id) ? (
                                <ChevronsUpDown />
                              ) : (
                                <ChevronsDownUp />
                              )}
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>
                            {projectGroupsClosed(project.id)
                              ? "Expand processes"
                              : "Collapse processes"}
                          </TooltipContent>
                        </Tooltip>
                      )}
                      <span className="shrink-0 text-[10px] tabular text-muted-foreground">
                        {projectTaskCount}
                      </span>
                      {project.id === projectId && (
                        <span className="shrink-0 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                          Focused
                        </span>
                      )}
                    </div>
                  )}
                  <div
                    className="grid transition-[grid-template-rows] duration-300 ease-[cubic-bezier(0.22,0.61,0.36,1)]"
                    style={{ gridTemplateRows: isCollapsed ? "0fr" : "1fr" }}
                  >
                    <div className="min-h-0 overflow-hidden">{body}</div>
                  </div>
                </section>
              );
            })}

            <p className="mt-2 px-3 text-[11px] text-muted-foreground">
              Drag ⋮⋮ to reorder steps or move them between processes. Esc or Edit
              outline for processes, steps, and tags. Graph for free-move
              layout per process layer.
            </p>
          </div>
        </>
      )}

      {importSummary && !currentConflict && (
        <div className="pointer-events-none fixed bottom-4 left-1/2 z-50 max-w-md -translate-x-1/2 rounded-lg border border-border bg-card px-3 py-2 text-center text-xs text-muted-foreground shadow-lg">
          <span className="pointer-events-auto">{importSummary}</span>
          <button
            type="button"
            className="pointer-events-auto ml-2 text-foreground underline"
            onClick={() => setImportSummary(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      <Dialog
        open={!!currentConflict && !!importAnalysis}
        onOpenChange={(o) => {
          if (!o) {
            // closing without choice = skip rest
            setConflictQueue([]);
            setImportAnalysis(null);
          }
        }}
      >
        <DialogContent className="max-w-md" onPointerDownOutside={(e) => e.preventDefault()}>
          {currentConflict && (
            <>
              <DialogHeader>
                <DialogTitle>Overwrite step?</DialogTitle>
                <DialogDescription>
                  A step with this name already exists in the same process.
                  Choose whether to replace it with the imported version.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3 text-sm">
                <p className="text-base font-semibold tracking-tight">
                  {currentConflict.existingName}
                </p>
                <div className="grid gap-2 rounded-lg border border-border bg-secondary/30 p-3 text-xs">
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground">In system since</span>
                    <span className="tabular font-medium">
                      {formatWhen(currentConflict.existingCreatedAt)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground">Import file date</span>
                    <span className="tabular font-medium">
                      {formatWhen(currentConflict.fileExportedAt)}
                    </span>
                  </div>
                  {currentConflict.incoming.createdAt && (
                    <div className="flex justify-between gap-2">
                      <span className="text-muted-foreground">
                        Step created (in file)
                      </span>
                      <span className="tabular font-medium">
                        {formatWhen(currentConflict.incoming.createdAt)}
                      </span>
                    </div>
                  )}
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Conflict {importAnalysis!.conflicts.length - conflictQueue.length + 1} of{" "}
                  {importAnalysis!.conflicts.length}
                </p>
              </div>
              <div className="flex flex-col gap-2">
                <div className="flex w-full flex-wrap justify-end gap-2">
                  <Button variant="outline" size="sm" onClick={onConflictSkip}>
                    Keep existing
                  </Button>
                  <Button size="sm" onClick={onConflictOverwrite}>
                    Overwrite
                  </Button>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  className="w-full"
                  onClick={onConflictOverwriteAll}
                >
                  Overwrite all remaining ({conflictQueue.length})
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
