import { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  FolderKanban,
  Layers,
  ListTodo,
  Tags,
} from "lucide-react";
import { GroupsEditor } from "@/components/groups/groups-editor";
import { TasksEditor } from "@/components/tasks/tasks-editor";
import { TagsEditor } from "@/components/tags/tags-editor";
import { Button, IconButton } from "@/components/ui/button";
import { ColumnHeader } from "@/components/ui/column-header";
import { HslColorControl } from "@/components/ui/hsl-color-control";
import { HopSelect, HOP_NONE } from "@/components/ui/hop-select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import {
  projectChoiceClass,
  projectChoiceStyle,
  useProjectPaint,
} from "@/components/ui/project-choice";
import { MiddleTruncate } from "@/components/ui/middle-truncate";
import { SectionCount } from "@/components/ui/section-header";
import { flattenGroupTree } from "@/lib/group-tree";
import {
  useProjectGroups,
  useProjectTags,
  useProjectTasks,
} from "@/lib/selectors";
import { useStore } from "@/lib/store";
import { useOverflows } from "@/lib/use-overflows";
import { projectColor, type Project } from "@/lib/types";
import { ColorDot } from "@/components/ui/color-dot";

export type EditPanel = "groups" | "tasks" | "tags";

export interface EditPanelsDialogProps {
  projectId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Switch which project’s outline is being edited (left rail). */
  onSelectProject?: (projectId: string) => void;
  /** Kept for callers; full outline always shows all three columns */
  initialPanel?: EditPanel;
  onTagCreated?: (tagId: string) => void;
  onGroupCreated?: (groupId: string) => void;
}

function EditProjectButton({
  name,
  color,
  selected,
  count,
  onSelect,
}: {
  name: string;
  color: string;
  selected: boolean;
  count: number;
  onSelect: () => void;
}) {
  const painted = useProjectPaint(color);
  return (
    <button
      type="button"
      data-active={selected ? "true" : undefined}
      onClick={onSelect}
      className={cn(
        "flex min-w-0 flex-1 items-center gap-1.5 rounded-md px-1.5 py-1.5 text-left text-sm",
        projectChoiceClass,
        selected ? "font-medium text-foreground" : "text-muted-foreground",
      )}
      style={projectChoiceStyle(painted)}
    >
      <MiddleTruncate className="min-w-0">{name}</MiddleTruncate>
      <SectionCount count={count} />
      <span className="flex-1" />
      {selected && <Check className="h-3.5 w-3.5 shrink-0" style={{ color: painted }} />}
    </button>
  );
}

function ProjectPickRail({
  projects,
  projectId,
  onSelect,
  collapsed,
  onToggleCollapsed,
  className,
}: {
  projects: Project[];
  projectId: string;
  onSelect: (id: string) => void;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  className?: string;
}) {
  const updateProject = useStore((s) => s.updateProject);
  const layerFolders = useStore((s) => s.layerFolders ?? []);
  const tasks = useStore((s) => s.tasks);
  const editing = projects.find((p) => p.id === projectId);

  if (collapsed) {
    return (
      <div
        className={cn(
          "flex flex-col items-stretch gap-1 rounded-xl border border-border bg-card p-1",
          className,
        )}
      >
        <IconButton
          type="button"
          variant="secondary"
          size="icon-sm"
          className="h-8 w-8 border border-border bg-card shadow-md"
          title="Show systems"
          aria-label="Show systems"
          onClick={onToggleCollapsed}
        >
          <ChevronRight className="h-4 w-4" />
        </IconButton>
        {editing && (
          <span
            className="mx-auto h-2.5 w-2.5 rounded-full border border-border"
            style={{ background: projectColor(editing, layerFolders) }}
            title={editing.name}
          />
        )}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "flex min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-card",
        className,
      )}
    >
      <div className="flex shrink-0 items-start gap-1 border-b border-border px-2 py-1.5">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
            <FolderKanban className="h-3 w-3 shrink-0" />
            System
          </p>
          <p className="mt-0.5 text-[10px] leading-snug text-muted-foreground">
            Outline you’re editing
          </p>
        </div>
        <IconButton
          type="button"
          variant="ghost"
          size="icon-xs"
          title="Collapse systems"
          aria-label="Collapse systems"
          onClick={onToggleCollapsed}
        >
          <ChevronLeft className="h-3.5 w-3.5" />
        </IconButton>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-1">
        {projects.map((p) => {
          const selected = p.id === projectId;
          const color = projectColor(p, layerFolders);
          return (
            <div key={p.id} className="flex items-center gap-1 rounded-lg px-1">
              <div
                className="shrink-0"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
              >
                {p.layerFolderId ? (
                  <span className="flex h-6 w-7 items-center justify-center">
                    <ColorDot
                      color={color}
                      className="h-3.5 w-3.5"
                      title="Follows group color"
                    />
                  </span>
                ) : (
                  <HslColorControl
                    value={color}
                    onChange={(hex) => updateProject(p.id, { color: hex })}
                    title={`Color for ${p.name}`}
                    className="h-6 w-7"
                  />
                )}
              </div>
              <EditProjectButton
                name={p.name}
                color={color}
                selected={selected}
                count={tasks.filter((t) => t.projectId === p.id).length}
                onSelect={() => onSelect(p.id)}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function EditPanelsDialog({
  projectId,
  open,
  onOpenChange,
  onSelectProject,
  onTagCreated,
  onGroupCreated,
}: EditPanelsDialogProps) {
  const allProjects = useStore((s) => s.projects);
  const projects = allProjects;
  const groups = useProjectGroups(projectId);
  const tasks = useProjectTasks(projectId);
  const tags = useProjectTags(projectId);
  const outlineNudgeGroups = useStore((s) => s.outlineNudgeGroups);
  const clearOutlineNudge = useStore((s) => s.clearOutlineNudge);
  const needGroups = outlineNudgeGroups || groups.length === 0;
  const editing = allProjects.find((p) => p.id === projectId) ?? null;

  const groupsRef = useRef<HTMLDivElement>(null);
  const tasksRef = useRef<HTMLDivElement>(null);
  const tagsRef = useRef<HTMLDivElement>(null);
  const groupsOverflow = useOverflows(groupsRef, open);
  const tasksOverflow = useOverflows(tasksRef, open);
  const tagsOverflow = useOverflows(tagsRef, open);

  const [groupFocus, setGroupFocus] = useState(HOP_NONE);
  const [taskFocus, setTaskFocus] = useState(HOP_NONE);
  const [tagFocus, setTagFocus] = useState(HOP_NONE);
  const [railCollapsed, setRailCollapsed] = useState(false);

  useEffect(() => {
    if (!open) {
      setGroupFocus(HOP_NONE);
      setTaskFocus(HOP_NONE);
      setTagFocus(HOP_NONE);
    }
  }, [open]);

  useEffect(() => {
    setGroupFocus(HOP_NONE);
    setTaskFocus(HOP_NONE);
    setTagFocus(HOP_NONE);
  }, [projectId]);

  const groupTree = flattenGroupTree(groups, projectId);
  const showGroupHop = groupsOverflow || groupFocus !== HOP_NONE;
  const showTaskHop = groups.length > 0;
  const showTagHop = tagsOverflow || tagFocus !== HOP_NONE;
  const showRail = !!onSelectProject && projects.length > 0;

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) clearOutlineNudge();
      }}
    >
      <DialogContent
        className={cn(
          "flex max-h-[min(92vh,52rem)] w-[calc(100%-1rem)] max-w-6xl flex-col gap-0 overflow-hidden p-0 sm:w-[calc(100%-1.5rem)]",
        )}
      >
        <div className="relative flex min-h-0 max-h-[min(92vh,52rem)] flex-1 flex-col overflow-hidden rounded-xl">
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-3 sm:p-4">
            <DialogHeader className="shrink-0 pr-6">
              <DialogTitle>Edit outline</DialogTitle>
              <DialogDescription>
                {editing ? (
                  <>
                    Editing{" "}
                    <span className="text-foreground">{editing.name}</span>
                    {" — "}
                    processes, steps, and tags.
                  </>
                ) : (
                  "Processes, steps, and tags side by side."
                )}
              </DialogDescription>
            </DialogHeader>

            {outlineNudgeGroups && groups.length === 0 && (
              <div className="shrink-0 rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-xs text-foreground">
                You need a process before adding steps. Create one in the{" "}
                <strong>Processes</strong> column, then add steps.
              </div>
            )}

            <div className="flex min-h-0 flex-1 gap-3 overflow-hidden">
              {showRail && (
                <ProjectPickRail
                  projects={projects}
                  projectId={projectId}
                  onSelect={onSelectProject}
                  collapsed={railCollapsed}
                  onToggleCollapsed={() => setRailCollapsed((v) => !v)}
                  className={cn(
                    "shrink-0 self-stretch",
                    railCollapsed ? "w-auto" : "w-[12rem]",
                  )}
                />
              )}

              <div className="grid min-h-0 min-w-0 flex-1 grid-cols-3 gap-3 overflow-hidden">
              <section
                className={cn(
                  "flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border bg-background/40 p-2 sm:p-2.5",
                  outlineNudgeGroups && groups.length === 0
                    ? "border-primary ring-2 ring-primary/30"
                    : "border-border",
                )}
              >
                <ColumnHeader
                  icon={Layers}
                  title="Processes"
                  hint="Required before steps."
                />
                {showGroupHop && (
                  <div className="mb-2 shrink-0">
                    <HopSelect
                      value={groupFocus}
                      onChange={setGroupFocus}
                      placeholder="Focus"
                      prevLabel="Previous process"
                      nextLabel="Next process"
                      options={[
                        { id: HOP_NONE, label: "None" },
                        ...groupTree.map((g) => ({
                          id: g.id,
                          label: `${"· ".repeat(g.depth)}${g.name}`,
                          count: tasks.filter((t) => t.groupId === g.id).length,
                        })),
                      ]}
                    />
                  </div>
                )}
                <div
                  ref={groupsRef}
                  className="min-h-0 flex-1 overflow-y-auto pr-0.5"
                >
                  <GroupsEditor
                    projectId={projectId}
                    compact
                    emphasize={needGroups}
                    focusId={groupFocus === HOP_NONE ? null : groupFocus}
                    onCreated={(id) => {
                      onGroupCreated?.(id);
                      clearOutlineNudge();
                    }}
                  />
                </div>
              </section>

              <section className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-background/40 p-2 sm:p-2.5">
                <ColumnHeader icon={ListTodo} title="Steps" />
                {showTaskHop && (
                  <div className="mb-2 shrink-0">
                    <HopSelect
                      value={taskFocus}
                      onChange={setTaskFocus}
                      placeholder="Focus process"
                      prevLabel="Previous process"
                      nextLabel="Next process"
                      options={[
                        { id: HOP_NONE, label: "All processes" },
                        ...groupTree.map((g) => ({
                          id: g.id,
                          label: `${"· ".repeat(g.depth)}${g.name}`,
                          count: tasks.filter((t) => t.groupId === g.id).length,
                        })),
                      ]}
                    />
                  </div>
                )}
                <div
                  ref={tasksRef}
                  className="min-h-0 flex-1 overflow-y-auto pr-0.5"
                >
                  {groups.length === 0 ? (
                    <p className="px-1 py-3 text-xs text-muted-foreground">
                      Step creation is locked. Add a process first →
                    </p>
                  ) : (
                    <TasksEditor
                      projectId={projectId}
                      className="space-y-2"
                      focusId={taskFocus === HOP_NONE ? null : taskFocus}
                    />
                  )}
                </div>
              </section>

              <section className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-background/40 p-2 sm:p-2.5">
                <ColumnHeader icon={Tags} title="Tags" />
                {showTagHop && (
                  <div className="mb-2 shrink-0">
                    <HopSelect
                      value={tagFocus}
                      onChange={setTagFocus}
                      placeholder="Focus"
                      prevLabel="Previous tag"
                      nextLabel="Next tag"
                      options={[
                        { id: HOP_NONE, label: "None" },
                        ...tags.map((t) => ({ id: t.id, label: t.name })),
                      ]}
                    />
                  </div>
                )}
                <div
                  ref={tagsRef}
                  className="min-h-0 flex-1 overflow-y-auto pr-0.5"
                >
                  <TagsEditor
                    projectId={projectId}
                    compact
                    focusId={tagFocus === HOP_NONE ? null : tagFocus}
                    onCreated={onTagCreated}
                  />
                </div>
              </section>
              </div>
            </div>

            <div className="flex shrink-0 justify-end border-t border-border pt-2">
              <Button type="button" size="sm" onClick={() => onOpenChange(false)}>
                Done
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Escape toggles Edit outline on every tab except Checklists (that tab opens Create checklist). */
export function useEditOutlineHotkey() {
  const projectId = useStore((s) => s.activeProjectId);
  const hasProjects = useStore((s) => s.projects.length > 0);
  const view = useStore((s) => s.activeView);
  const open = useStore((s) => s.editOutlineOpen);
  const openEdit = useStore((s) => s.openEditOutline);
  const closeEdit = useStore((s) => s.closeEditOutline);
  const openRef = useRef(open);
  openRef.current = open;
  const viewRef = useRef(view);
  viewRef.current = view;
  // activeProjectId can still be null after projects have loaded (layer-on
  // only, or a workspace that saved a null focus). Use a ref so the capture
  // listener always sees the current "can open" flag.
  const canOpenRef = useRef(false);
  canOpenRef.current = Boolean(projectId) || hasProjects;
  const blockUntilKeyup = useRef(false);

  useEffect(() => {
    const isEscape = (e: KeyboardEvent) =>
      e.key === "Escape" || e.code === "Escape";

    const onKeyDown = (e: KeyboardEvent) => {
      if (!isEscape(e)) return;

      // Anything open that closes on Esc (lightbox, quick build, dropdowns marked
      // data-owns-escape, Radix menus/popovers) wins over Edit outline.
      if (
        document.querySelector(
          "[data-notes-lightbox],[data-quick-build],[data-owns-escape],[data-radix-popper-content-wrapper]",
        )
      ) {
        return;
      }

      if (blockUntilKeyup.current) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }

      if (openRef.current) {
        e.preventDefault();
        e.stopPropagation();
        blockUntilKeyup.current = true;
        closeEdit();
        return;
      }

      // Checklists owns Esc → Create checklist. Planning does too while that list is open.
      if (!canOpenRef.current || viewRef.current === "checklists") return;
      if (
        viewRef.current === "planning" &&
        document.documentElement.dataset.planningChecklists === "on"
      ) {
        return;
      }

      const t = e.target as HTMLElement | null;
      if (
        t &&
        (t.tagName === "INPUT" ||
          t.tagName === "TEXTAREA" ||
          t.tagName === "SELECT" ||
          t.isContentEditable)
      ) {
        return;
      }

      e.preventDefault();
      e.stopPropagation();
      blockUntilKeyup.current = true;
      openEdit();
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (isEscape(e)) blockUntilKeyup.current = false;
    };

    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
    };
  }, [openEdit, closeEdit]);
}

/** One dialog for Outline, Calendar, Graph, etc. */
export function SharedEditOutlineDialog() {
  const activeProjectId = useStore((s) => s.activeProjectId);
  const projects = useStore((s) => s.projects);
  const open = useStore((s) => s.editOutlineOpen);
  const setOpen = useStore((s) => s.setEditOutlineOpen);
  const [editProjectId, setEditProjectId] = useState<string | null>(
    activeProjectId,
  );

  useEffect(() => {
    if (!open) return;
    const next =
      (activeProjectId && projects.some((p) => p.id === activeProjectId)
        ? activeProjectId
        : null) ??
      projects[0]?.id ??
      null;
    if (next) setEditProjectId(next);
  }, [open, activeProjectId, projects]);

  useEffect(() => {
    const valid =
      editProjectId != null && projects.some((p) => p.id === editProjectId);
    if (valid) return;
    setEditProjectId(activeProjectId ?? projects[0]?.id ?? null);
  }, [projects, editProjectId, activeProjectId]);

  if (!editProjectId) return null;
  return (
    <EditPanelsDialog
      projectId={editProjectId}
      open={open}
      onOpenChange={setOpen}
      onSelectProject={setEditProjectId}
    />
  );
}

/** Thin wrappers so existing imports keep working */
export function GroupsEditorDialog(
  props: Omit<EditPanelsDialogProps, "initialPanel">,
) {
  return <EditPanelsDialog {...props} initialPanel="groups" />;
}

export function TasksEditorDialog(
  props: Omit<EditPanelsDialogProps, "initialPanel">,
) {
  return <EditPanelsDialog {...props} initialPanel="tasks" />;
}

export function TagsEditorDialog(
  props: Omit<EditPanelsDialogProps, "initialPanel">,
) {
  return <EditPanelsDialog {...props} initialPanel="tags" />;
}
