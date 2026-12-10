import { useEffect, useMemo, useRef, useState } from "react";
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
import { HopPager } from "@/components/ui/hop-pager";
import type {
  OutlineImportAnalysis,
  OutlineTaskConflict,
} from "@/lib/store";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ViewHeader } from "@/components/ui/view-header";
import { GroupHeader } from "@/components/ui/group-header";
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
import {
  peekOutlineReveal,
  requestOutlineReveal,
  takeOutlineReveal,
} from "@/components/tasks/outline-reveal";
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
  const selectTask = useStore((s) => s.selectTask);
  const selectTasks = useStore((s) => s.selectTasks);
  const clearTaskSelection = useStore((s) => s.clearTaskSelection);
  const selectedTaskId = useStore((s) => s.selectedTaskId);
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
  const [hopperProjectId, setHopperProjectId] = useState<string | null>(null);
  const [hopperGroupId, setHopperGroupId] = useState<string | null>(null);
  const revealGroupTimer = useRef(0);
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
  const projectsClosed =
    layerProjects.length > 0 &&
    layerProjects.every((p) => projectIsCollapsed(p.id));
  const groupsClosed =
    groups.length > 0 && groups.every((g) => groupIsCollapsed(g.id));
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
      if (task.projectId) {
        open.add(task.projectId);
        setHopperProjectId(task.projectId);
      }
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

  const selectedTask = useMemo(() => {
    if (selectedTaskIds.length !== 1 || !selectedTaskId) return null;
    return tasks.find((t) => t.id === selectedTaskId) ?? null;
  }, [selectedTaskId, selectedTaskIds.length, tasks]);
  const hopperGroup =
    hopperGroupId && groupById.has(hopperGroupId)
      ? (groupById.get(hopperGroupId) ?? null)
      : null;
  const hopperKind: "step" | "process" | "system" = selectedTask
    ? "step"
    : hopperGroup
      ? "process"
      : "system";
  const stepSiblings = useMemo(() => {
    if (!selectedTask?.groupId) return [] as Task[];
    return tasks.filter((t) => t.groupId === selectedTask.groupId);
  }, [selectedTask, tasks]);
  const processSiblings = useMemo(() => {
    const pid = hopperGroup?.projectId;
    if (!pid) return [] as ReturnType<typeof flattenGroupTree>;
    return flattenGroupTree(groups, pid);
  }, [hopperGroup, groups]);

  useEffect(() => {
    if (!selectedTask) return;
    if (selectedTask.projectId) setHopperProjectId(selectedTask.projectId);
    if (selectedTask.groupId) setHopperGroupId(selectedTask.groupId);
  }, [selectedTask]);

  useEffect(
    () => () => window.clearTimeout(revealGroupTimer.current),
    [],
  );

  const hopToProcess = (id: string) => {
    const g = groupById.get(id);
    if (!g) return;
    clearTaskSelection();
    setHopperGroupId(id);
    setHopperProjectId(g.projectId);
    const open = new Set<string>([g.projectId]);
    let current = g.parentId ?? null;
    while (current) {
      open.add(current);
      current = groupById.get(current)?.parentId ?? null;
    }
    setForcedOpen((prev) => {
      const next = new Set(prev);
      for (const x of open) next.add(x);
      return next;
    });
    window.clearTimeout(revealGroupTimer.current);
    revealGroupTimer.current = window.setTimeout(() => {
      const el = document.querySelector(
        `[data-outline-group="${CSS.escape(id)}"]`,
      );
      if (!(el instanceof HTMLElement)) return;
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 400);
  };

  const hopToOutlineStep = (id: string) => {
    selectTask(id);
    requestOutlineReveal(id);
  };

  const hopToOutlineSystem = (id: string) => {
    setHopperProjectId(id);
    setHopperGroupId(null);
  };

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
          data-outline-group={g.id}
          data-drop-group={dragEnabled ? g.id : undefined}
          className={cn(
            "mb-4 rounded-lg transition-colors",
            isGroupDropTarget(g.id) && "bg-primary/5 ring-1 ring-primary/30",
            hopperKind === "process" &&
              hopperGroupId === g.id &&
              "bg-primary/5 ring-1 ring-primary/30",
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
            onSelect={() => hopToProcess(g.id)}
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
  const hopperIds = layerProjects.map((p) => p.id);
  const shownProjectId =
    hopperKind === "process" &&
    hopperGroup &&
    hopperIds.includes(hopperGroup.projectId)
      ? hopperGroup.projectId
      : hopperKind === "step" &&
          selectedTask &&
          hopperIds.includes(selectedTask.projectId)
        ? selectedTask.projectId
        : hopperProjectId && hopperIds.includes(hopperProjectId)
          ? hopperProjectId
          : projectId && hopperIds.includes(projectId)
            ? projectId
            : (hopperIds[0] ?? null);
  const shownProject =
    (shownProjectId
      ? layerProjects.find((p) => p.id === shownProjectId)
      : null) ?? null;
  const hopperIndex = shownProjectId ? hopperIds.indexOf(shownProjectId) : -1;
  const hopperPrevId = hopperIndex > 0 ? hopperIds[hopperIndex - 1]! : null;
  const hopperNextId =
    hopperIndex >= 0 && hopperIndex < hopperIds.length - 1
      ? hopperIds[hopperIndex + 1]!
      : null;
  const stepSiblingIndex = selectedTask
    ? stepSiblings.findIndex((t) => t.id === selectedTask.id)
    : -1;
  const stepPagerPrev =
    stepSiblingIndex > 0 ? stepSiblings[stepSiblingIndex - 1]! : null;
  const stepPagerNext =
    stepSiblingIndex >= 0 && stepSiblingIndex < stepSiblings.length - 1
      ? stepSiblings[stepSiblingIndex + 1]!
      : null;
  const processIndex = hopperGroup
    ? processSiblings.findIndex((g) => g.id === hopperGroup.id)
    : -1;
  const processPrev =
    processIndex > 0 ? processSiblings[processIndex - 1]! : null;
  const processNext =
    processIndex >= 0 && processIndex < processSiblings.length - 1
      ? processSiblings[processIndex + 1]!
      : null;
  const shownTasks = shownProject
    ? sorted.filter((t) => t.projectId === shownProject.id)
    : sorted;
  const shownGroups = shownProject
    ? groups.filter((g) => g.projectId === shownProject.id)
    : groups;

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
          {shownProject || hopperKind !== "system" ? (
            <HopPager
              presence="top"
              label={
                hopperKind === "step"
                  ? (selectedTask?.name ?? "")
                  : hopperKind === "process"
                    ? (hopperGroup?.name ?? "")
                    : (shownProject?.name ?? "")
              }
              color={
                hopperKind === "step"
                  ? null
                  : hopperKind === "process"
                    ? hopperGroup
                      ? groupColor(hopperGroup.id, groups)
                      : null
                    : shownProject
                      ? projectColor(shownProject, layerFolders)
                      : null
              }
              ariaLabel={
                hopperKind === "step"
                  ? "Steps in this process"
                  : hopperKind === "process"
                    ? "Processes in this system"
                    : "Systems"
              }
              prevAriaLabel={
                hopperKind === "step"
                  ? "Previous step"
                  : hopperKind === "process"
                    ? "Previous Process"
                    : "Previous System"
              }
              nextAriaLabel={
                hopperKind === "step"
                  ? "Next step"
                  : hopperKind === "process"
                    ? "Next Process"
                    : "Next System"
              }
              items={
                hopperKind === "step"
                  ? stepSiblings.map((t) => ({ id: t.id, label: t.name }))
                  : hopperKind === "process"
                    ? processSiblings.map((g) => ({
                        id: g.id,
                        label: g.name,
                        color: groupColor(g.id, groups),
                        count: tasks.filter((t) => t.groupId === g.id).length,
                      }))
                    : layerProjects.map((p) => ({
                        id: p.id,
                        label: p.name,
                        color: projectColor(p, layerFolders),
                        count: tasks.filter((t) => t.projectId === p.id).length,
                      }))
              }
              currentId={
                hopperKind === "step"
                  ? (selectedTask?.id ?? null)
                  : hopperKind === "process"
                    ? (hopperGroup?.id ?? null)
                    : (shownProject?.id ?? null)
              }
              onPick={
                hopperKind === "step"
                  ? (id) => hopToOutlineStep(id)
                  : hopperKind === "process"
                    ? (id) => hopToProcess(id)
                    : (id) => hopToOutlineSystem(id)
              }
              onPrev={
                hopperKind === "step"
                  ? stepPagerPrev
                    ? () => hopToOutlineStep(stepPagerPrev.id)
                    : null
                  : hopperKind === "process"
                    ? processPrev
                      ? () => hopToProcess(processPrev.id)
                      : null
                    : hopperPrevId
                      ? () => hopToOutlineSystem(hopperPrevId)
                      : null
              }
              onNext={
                hopperKind === "step"
                  ? stepPagerNext
                    ? () => hopToOutlineStep(stepPagerNext.id)
                    : null
                  : hopperKind === "process"
                    ? processNext
                      ? () => hopToProcess(processNext.id)
                      : null
                    : hopperNextId
                      ? () => hopToOutlineSystem(hopperNextId)
                      : null
              }
            />
          ) : null}
          <ViewHeader
            subtitle={
              <>
                {shownTasks.length} step{shownTasks.length === 1 ? "" : "s"} ·{" "}
                {shownGroups.length} process{shownGroups.length === 1 ? "" : "es"}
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
            {shownProject ? (
              <section key={shownProject.id} className="mb-6">
                <div
                  className="grid transition-[grid-template-rows] duration-300 ease-[cubic-bezier(0.22,0.61,0.36,1)]"
                  style={{
                    gridTemplateRows: projectIsCollapsed(shownProject.id)
                      ? "0fr"
                      : "1fr",
                  }}
                >
                  <div className="min-h-0 overflow-hidden">
                    {renderProjectGroups(shownProject.id)}
                  </div>
                </div>
              </section>
            ) : null}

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
