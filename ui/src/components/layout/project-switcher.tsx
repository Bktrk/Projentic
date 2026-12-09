import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  ChevronDown,
  ChevronRight,
  FolderKanban,
  GitMerge,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PROJECT_MODE_OPTIONS, Segmented } from "@/components/ui/segmented";
import type { ProjectMode } from "@/lib/agent-mode";
import { EmptyState } from "@/components/ui/empty-state";
import { Switch } from "@/components/ui/switch";
import { ColorDot } from "@/components/ui/color-dot";
import {
  projectChoiceClass,
  projectChoiceFill,
  projectChoiceStyle,
} from "@/components/ui/project-choice";
import { displayColor } from "@/lib/color";
import { useVivid } from "@/lib/vivid";
import { MiddleTruncate } from "@/components/ui/middle-truncate";
import { HslColorControl } from "@/components/ui/hsl-color-control";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { openOutlineLocalMany } from "@/lib/local-files";
import { importFailMessage } from "@/lib/save-io";
import { markWatchedMemoryClean } from "@/lib/watched-file";
import { projectLayerOn } from "@/lib/selectors";
import {
  buildLayerList,
  folderLayerState,
} from "@/lib/layer-folders";
import { MAX_ACTIVE_SYSTEMS } from "@/lib/ui-limits";
import type { LayerFolder, Project } from "@/lib/types";
import { layerFolderColor, projectColor } from "@/lib/types";
import { toast } from "sonner";

async function importProjectsBatch(
  importSave: (raw: unknown, opts?: { prefer?: "project" | "story" }) => {
    kind: string;
    projectId: string | null;
  },
  createLayerFolder: (name?: string, projectIds?: string[]) => string,
  updateProject: (id: string, partial: { sourcePath?: string | null }) => void,
) {
  const result = await openOutlineLocalMany();
  if (!result.ok) {
    const msg = importFailMessage(result.reason);
    if (msg) window.alert(msg);
    return;
  }
  const before = new Set(useStore.getState().projects.map((p) => p.id));
  let imported = 0;
  try {
    for (const item of result.items) {
      const beforeIds = new Set(useStore.getState().projects.map((p) => p.id));
      const r = importSave(item.data, { prefer: "project" });
      imported += 1;
      if (item.filename) {
        const created = useStore
          .getState()
          .projects.filter((p) => !beforeIds.has(p.id));
        const bindIds =
          created.length > 0
            ? created.map((p) => p.id)
            : r.projectId
              ? [r.projectId]
              : [];
        for (const id of bindIds) {
          updateProject(id, { sourcePath: item.filename });
        }
      }
    }
    markWatchedMemoryClean();
  } catch (err) {
    window.alert(
      err instanceof Error ? err.message : "Could not import that file.",
    );
    return;
  }
  const newIds = useStore
    .getState()
    .projects.filter((p) => !before.has(p.id))
    .map((p) => p.id);
  if (newIds.length >= 2) {
    createLayerFolder(
      imported > 1 ? "Imported" : "Imported systems",
      newIds,
    );
  }
  if (imported > 1) {
    toast.success(
      `Imported ${imported} files${newIds.length >= 2 ? " · grouped" : ""}`,
    );
  } else if (newIds.length > 1) {
    toast.success(`Imported ${newIds.length} systems · grouped`);
  }
}

export function CreateProjectDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const createProject = useStore((s) => s.createProject);
  const [name, setName] = useState("");
  const [mode, setMode] = useState<ProjectMode>("review");

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          setName("");
          setMode("review");
        }
        onOpenChange(o);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New system</DialogTitle>
          <DialogDescription>
            Each system keeps its own steps, notes, tags, and views.
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            createProject(name.trim(), "", { mode });
            onOpenChange(false);
            setName("");
            setMode("review");
          }}
        >
          <Input
            autoFocus
            placeholder="System name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Segmented
            label="System mode"
            value={mode}
            options={PROJECT_MODE_OPTIONS}
            onChange={setMode}
          />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={!name.trim()}>
              Create
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EmptyProjectsState() {
  const importSave = useStore((s) => s.importSave);
  const createLayerFolder = useStore((s) => s.createLayerFolder);
  const updateProject = useStore((s) => s.updateProject);
  const [createOpen, setCreateOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const pickImport = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await importProjectsBatch(importSave, createLayerFolder, updateProject);
    } finally {
      setBusy(false);
    }
  };

  return (
    <EmptyState
      icon={
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-card text-muted-foreground">
          <FolderKanban className="h-6 w-6" />
        </span>
      }
      title="No systems"
      description="Create a system, or import systems — names come from the files."
    >
      <div className="flex flex-wrap items-center justify-center gap-2">
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" />
          Create system
        </Button>
        <Button variant="outline" onClick={() => void pickImport()} disabled={busy}>
          <Upload className="h-4 w-4" />
          Import systems
        </Button>
      </div>
      <CreateProjectDialog open={createOpen} onOpenChange={setCreateOpen} />
    </EmptyState>
  );
}

function clampMenuPos(x: number, y: number, w = 160, h = 120) {
  const pad = 8;
  const maxX = Math.max(pad, window.innerWidth - w - pad);
  const maxY = Math.max(pad, window.innerHeight - h - pad);
  return {
    x: Math.min(Math.max(pad, x), maxX),
    y: Math.min(Math.max(pad, y), maxY),
  };
}

export function ProjectSwitcher() {
  const projects = useStore((s) => s.projects);
  const layerFolders = useStore((s) => s.layerFolders ?? []);
  const theme = useStore((s) => s.settings.theme);
  useVivid();
  const activeId = useStore((s) => s.activeProjectId);
  const setActive = useStore((s) => s.setActiveProject);
  const setProjectLayerOn = useStore((s) => s.setProjectLayerOn);
  const mergeOnLayers = useStore((s) => s.mergeOnLayers);
  const renameProject = useStore((s) => s.renameProject);
  const updateProject = useStore((s) => s.updateProject);
  const deleteProject = useStore((s) => s.deleteProject);
  const importSave = useStore((s) => s.importSave);
  const createLayerFolder = useStore((s) => s.createLayerFolder);
  const ungroupProjects = useStore((s) => s.ungroupProjects);
  const setLayerFolderCollapsed = useStore((s) => s.setLayerFolderCollapsed);
  const setLayerFolderOn = useStore((s) => s.setLayerFolderOn);
  const renameLayerFolder = useStore((s) => s.renameLayerFolder);
  const updateLayerFolder = useStore((s) => s.updateLayerFolder);
  const deleteLayerFolder = useStore((s) => s.deleteLayerFolder);

  const [open, setOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [renameId, setRenameId] = useState<string | null>(null);
  const [renameVal, setRenameVal] = useState("");
  const [renameFolderId, setRenameFolderId] = useState<string | null>(null);
  const [renameFolderVal, setRenameFolderVal] = useState("");
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeKeepFocused, setMergeKeepFocused] = useState(false);
  const [mergeDeleteSources, setMergeDeleteSources] = useState(false);
  const [mergeProjectIds, setMergeProjectIds] = useState<string[] | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  const [altHeld, setAltHeld] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [actionMenu, setActionMenu] = useState<{
    x: number;
    y: number;
    ids: string[];
  } | null>(null);

  const rootRef = useRef<HTMLDivElement>(null);
  const mouseRef = useRef({ x: 0, y: 0 });
  const selectedRef = useRef(selectedIds);
  selectedRef.current = selectedIds;

  const active = projects.find((p) => p.id === activeId);
  const onLayerCount = projects.filter((p) =>
    projectLayerOn(p, activeId),
  ).length;
  const atSystemCap = onLayerCount >= MAX_ACTIVE_SYSTEMS;
  const systemCapHint = "Up to 10 Systems at once";
  const layerList = useMemo(
    () => buildLayerList(projects, layerFolders),
    [projects, layerFolders],
  );

  const clearSelection = () => {
    setSelectedIds(new Set());
    setSelectedFolderId(null);
    setActionMenu(null);
  };

  const resolveMergeIds = (): string[] | null => {
    if (selectedFolderId) {
      const ids = projects
        .filter((p) => p.layerFolderId === selectedFolderId)
        .map((p) => p.id);
      return ids.length >= 2 ? ids : null;
    }
    if (selectedIds.size >= 2) return [...selectedIds];
    if (onLayerCount >= 2) {
      return projects
        .filter((p) => projectLayerOn(p, activeId))
        .map((p) => p.id);
    }
    return null;
  };

  // Track pointer + Alt while the switcher panel is open
  useEffect(() => {
    if (!open) return;

    const onMove = (e: PointerEvent) => {
      mouseRef.current = { x: e.clientX, y: e.clientY };
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Alt") {
        e.preventDefault();
        setAltHeld(true);
      }
      if (e.key === "Escape") {
        if (actionMenu) {
          clearSelection();
          return;
        }
        if (deleteConfirmId) {
          setDeleteConfirmId(null);
          return;
        }
        if (selectedRef.current.size || selectedFolderId) {
          clearSelection();
          return;
        }
        setOpen(false);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key !== "Alt") return;
      setAltHeld(false);
      const ids = [...selectedRef.current];
      if (ids.length === 0) return;
      const pos = clampMenuPos(mouseRef.current.x, mouseRef.current.y);
      setActionMenu({ x: pos.x, y: pos.y, ids });
    };

    document.addEventListener("pointermove", onMove);
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("keyup", onKeyUp);
    return () => {
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("keyup", onKeyUp);
    };
  }, [open, actionMenu, deleteConfirmId, selectedFolderId]);

  // Close on outside click — keep open for color popovers / action menu
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: MouseEvent | PointerEvent) => {
      const el = e.target as HTMLElement | null;
      if (el?.closest?.("[data-layer-action-menu]")) return;
      if (el?.closest?.("[data-delete-confirm]")) return;
      if (actionMenu) {
        clearSelection();
        return;
      }
      if (deleteConfirmId) {
        if (rootRef.current?.contains(el as Node)) {
          setDeleteConfirmId(null);
          return;
        }
      }
      if (rootRef.current?.contains(el as Node)) return;
      if (el?.closest?.("[data-radix-popper-content-wrapper]")) return;
      setOpen(false);
      setDeleteConfirmId(null);
      clearSelection();
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [open, deleteConfirmId, actionMenu]);

  useEffect(() => {
    if (!open) {
      setDeleteConfirmId(null);
      setAltHeld(false);
      clearSelection();
    }
  }, [open]);

  const toggleSelect = (id: string) => {
    setSelectedFolderId(null);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setActionMenu(null);
  };

  const onGroupSelected = (ids: string[]) => {
    if (ids.length < 2) return;
    createLayerFolder("Layer group", ids);
    clearSelection();
    toast.success(`Grouped ${ids.length} systems`);
  };

  const onUngroupSelected = (ids: string[]) => {
    const nested = ids.filter((id) =>
      projects.some((p) => p.id === id && p.layerFolderId),
    );
    if (!nested.length) return;
    ungroupProjects(nested);
    clearSelection();
    toast.success(
      nested.length === 1 ? "Ungrouped system" : `Ungrouped ${nested.length} systems`,
    );
  };

  const onDeleteSelected = (ids: string[]) => {
    for (const id of ids) deleteProject(id);
    clearSelection();
    toast.success(
      ids.length === 1 ? "System deleted" : `${ids.length} systems deleted`,
    );
  };

  const renderProjectRow = (p: Project, nested: boolean) => {
    const selected = selectedIds.has(p.id);
    const layerOn = projectLayerOn(p, activeId);
    const cannotTurnOn = !layerOn && atSystemCap;
    return (
      <div
        key={p.id}
        className={cn(
          "flex items-center gap-1 rounded-lg px-1",
          nested && "pl-5",
          p.id === activeId && !selected && "bg-secondary",
          selected && "bg-primary/15 ring-1 ring-primary/40",
          altHeld && "cursor-cell",
        )}
        onClick={(e) => {
          if (!(e.altKey || altHeld)) return;
          e.preventDefault();
          e.stopPropagation();
          toggleSelect(p.id);
        }}
      >
        <div
          className={cn("shrink-0", altHeld && "pointer-events-none")}
          onPointerDown={(e) => {
            if (altHeld) return;
            e.stopPropagation();
          }}
          onClick={(e) => {
            if (altHeld) return;
            e.stopPropagation();
          }}
        >
          {nested ? (
            <span className="flex h-6 w-7 items-center justify-center">
              <ColorDot
                color={projectColor(p, layerFolders)}
                className="h-3.5 w-3.5"
                title="Follows group color"
              />
            </span>
          ) : (
            <HslColorControl
              value={projectColor(p, layerFolders)}
              onChange={(hex) => updateProject(p.id, { color: hex })}
              title={`Color for ${p.name}`}
              className="h-6 w-7"
            />
          )}
        </div>
        <button
          type="button"
          tabIndex={altHeld ? -1 : 0}
          data-active={p.id === activeId ? "true" : undefined}
          className={cn(
            "flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-2 text-left text-sm",
            projectChoiceClass,
            altHeld && "pointer-events-none",
          )}
          style={projectChoiceStyle(
            displayColor(projectColor(p, layerFolders), theme === "light" ? "light" : "dark"),
          )}
          onClick={(e) => {
            if (e.altKey || altHeld) return;
            setActive(p.id);
            setOpen(false);
          }}
          onDoubleClick={(e) => {
            if (e.altKey || altHeld) return;
            e.preventDefault();
            setRenameId(p.id);
            setRenameVal(p.name);
            setOpen(false);
          }}
        >
          <span className="w-4 shrink-0">
            {selected ? (
              <Check className="h-3.5 w-3.5 text-primary" />
            ) : (
              p.id === activeId && (
                <Check className="h-3.5 w-3.5 text-primary" />
              )
            )}
          </span>
          <MiddleTruncate className="min-w-0 flex-1">{p.name}</MiddleTruncate>
        </button>
        <div className={cn("flex shrink-0 items-center gap-0.5", altHeld && "pointer-events-none")}>
          <Switch
            checked={layerOn}
            disabled={cannotTurnOn}
            onCheckedChange={(v) => {
              if (v && onLayerCount >= MAX_ACTIVE_SYSTEMS) return;
              setDeleteConfirmId(null);
              setProjectLayerOn(p.id, v);
            }}
            aria-label={
              cannotTurnOn
                ? systemCapHint
                : `Show ${p.name} as a layer`
            }
            title={cannotTurnOn ? systemCapHint : "Layer on"}
            className="shrink-0 scale-90"
          />
          {deleteConfirmId === p.id ? (
            <Button
              type="button"
              size="xs"
              variant="destructive"
              className="h-7 shrink-0 px-2.5"
              data-delete-confirm=""
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                deleteProject(p.id);
                setDeleteConfirmId(null);
              }}
            >
              Delete
            </Button>
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="shrink-0 text-muted-foreground hover:text-destructive"
              aria-label={`Delete ${p.name}`}
              title="Delete system"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setDeleteConfirmId(p.id);
              }}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </div>
    );
  };

  const renderFolder = (folder: LayerFolder, members: Project[]) => {
    const layerState = folderLayerState(
      projects,
      folder.id,
      activeId,
      projectLayerOn,
    );
    const collapsed = !!folder.collapsed;
    const folderSelected = selectedFolderId === folder.id;
    const folderOffCount = members.filter(
      (m) => !projectLayerOn(m, activeId),
    ).length;
    const cannotTurnFolderOn =
      layerState === "none" &&
      onLayerCount + folderOffCount > MAX_ACTIVE_SYSTEMS;

    return (
      <div key={folder.id} className="rounded-lg">
        <div
          className={cn(
            "flex items-center gap-0.5 rounded-lg px-1",
            folderSelected && "bg-primary/15 ring-1 ring-primary/40",
            members.some((m) => selectedIds.has(m.id)) &&
              !folderSelected &&
              "ring-1 ring-primary/30",
            altHeld && "cursor-cell",
          )}
          onContextMenu={(e) => {
            if (altHeld) return;
            e.preventDefault();
            e.stopPropagation();
            setSelectedFolderId(folder.id);
            setSelectedIds(new Set(members.map((m) => m.id)));
            setActionMenu(null);
            toast.message(`Selected “${folder.name}” for merge`);
          }}
          onClick={(e) => {
            if (!(e.altKey || altHeld)) return;
            e.preventDefault();
            e.stopPropagation();
            setSelectedFolderId(null);
            setSelectedIds((prev) => {
              const next = new Set(prev);
              const allIn = members.every((m) => next.has(m.id));
              if (allIn) {
                for (const m of members) next.delete(m.id);
              } else {
                for (const m of members) next.add(m.id);
              }
              return next;
            });
            setActionMenu(null);
          }}
          title="Right-click to select group for merge · Alt-click to select members"
        >
          <div
            className={cn("shrink-0", altHeld && "pointer-events-none")}
            onPointerDown={(e) => {
              if (altHeld) return;
              e.stopPropagation();
            }}
            onClick={(e) => {
              if (altHeld) return;
              e.stopPropagation();
            }}
          >
            <HslColorControl
              value={layerFolderColor(folder)}
              onChange={(hex) => updateLayerFolder(folder.id, { color: hex })}
              title={`Color for ${folder.name}`}
              className="h-6 w-7"
            />
          </div>
          <button
            type="button"
            className={cn(
              "flex h-7 w-5 shrink-0 items-center justify-center text-muted-foreground hover:text-foreground",
              altHeld && "pointer-events-none",
            )}
            onClick={() => setLayerFolderCollapsed(folder.id, !collapsed)}
            aria-label={collapsed ? "Expand group" : "Collapse group"}
          >
            {collapsed ? (
              <ChevronRight className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
          <button
            type="button"
            className={cn(
              "flex min-w-0 flex-1 items-center gap-1.5 rounded-md px-1 py-2 text-left text-sm font-medium text-muted-foreground hover:bg-secondary/80 hover:text-foreground",
              altHeld && "pointer-events-none",
            )}
            onDoubleClick={(e) => {
              if (altHeld) return;
              e.preventDefault();
              setRenameFolderId(folder.id);
              setRenameFolderVal(folder.name);
              setOpen(false);
            }}
            title="Double-click to rename · right-click to select for merge"
          >
            <MiddleTruncate className="min-w-0 flex-1">{folder.name}</MiddleTruncate>
            <span className="shrink-0 text-[10px] font-normal opacity-70">
              {members.length}
            </span>
          </button>
          <div
            className={cn(
              "flex shrink-0 items-center gap-0.5",
              altHeld && "pointer-events-none",
            )}
          >
            <Switch
              checked={layerState !== "none"}
              disabled={cannotTurnFolderOn}
              onCheckedChange={(v) => {
                if (v) {
                  const extra = members.filter(
                    (m) => !projectLayerOn(m, activeId),
                  ).length;
                  if (onLayerCount + extra > MAX_ACTIVE_SYSTEMS) return;
                }
                setDeleteConfirmId(null);
                setLayerFolderOn(folder.id, v);
              }}
              aria-label={
                cannotTurnFolderOn
                  ? systemCapHint
                  : `Toggle layers in ${folder.name}`
              }
              title={
                cannotTurnFolderOn
                  ? systemCapHint
                  : layerState === "some"
                    ? "Some layers on — click to turn all off"
                    : "Toggle all layers in group"
              }
              className={cn(
                "shrink-0 scale-90",
                layerState === "some" && "opacity-70",
              )}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="shrink-0 text-muted-foreground hover:text-destructive"
              aria-label={`Ungroup ${folder.name}`}
              title="Ungroup (systems stay)"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                deleteLayerFolder(folder.id);
                if (selectedFolderId === folder.id) clearSelection();
              }}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
        {!collapsed && members.map((p) => renderProjectRow(p, true))}
      </div>
    );
  };

  const menu =
    actionMenu &&
    createPortal(
      <div
        data-layer-action-menu=""
        className="fixed z-[200] min-w-[9.5rem] overflow-hidden rounded-lg border border-border bg-popover p-1 shadow-xl"
        style={{ left: actionMenu.x, top: actionMenu.y }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <p className="px-2 py-1 text-[10px] text-muted-foreground">
          {actionMenu.ids.length} selected
        </p>
        <button
          type="button"
          disabled={actionMenu.ids.length < 2}
          className="flex w-full items-center rounded-md px-2.5 py-1.5 text-left text-sm hover:bg-secondary disabled:opacity-40"
          onClick={() => onGroupSelected(actionMenu.ids)}
        >
          Group
        </button>
        <button
          type="button"
          disabled={
            !actionMenu.ids.some((id) =>
              projects.some((p) => p.id === id && p.layerFolderId),
            )
          }
          className="flex w-full items-center rounded-md px-2.5 py-1.5 text-left text-sm hover:bg-secondary disabled:opacity-40"
          onClick={() => onUngroupSelected(actionMenu.ids)}
        >
          Ungroup
        </button>
        <button
          type="button"
          className="flex w-full items-center rounded-md px-2.5 py-1.5 text-left text-sm text-destructive hover:bg-secondary"
          onClick={() => onDeleteSelected(actionMenu.ids)}
        >
          Delete
        </button>
        <button
          type="button"
          className="flex w-full items-center rounded-md px-2.5 py-1.5 text-left text-sm text-muted-foreground hover:bg-secondary"
          onClick={() => clearSelection()}
        >
          Cancel
        </button>
      </div>,
      document.body,
    );

  const mergeCount = mergeProjectIds?.length ?? onLayerCount;

  return (
    <div className="relative z-20" ref={rootRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "flex w-full items-center gap-2 rounded-lg border border-border bg-card px-2.5 py-2 text-left",
          "transition-[background-color,border-color] duration-300 ease-[cubic-bezier(0.22,0.61,0.36,1)] hover:bg-secondary/60",
          open && "ring-2 ring-ring/40",
        )}
        style={
          active
            ? projectChoiceFill(
                displayColor(projectColor(active, layerFolders), theme === "light" ? "light" : "dark"),
              )
            : undefined
        }
      >
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-secondary text-muted-foreground">
          {active ? (
            <ColorDot
              color={projectColor(active, layerFolders)}
              className="h-3.5 w-3.5"
            />
          ) : (
            <FolderKanban className="h-3.5 w-3.5" />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <MiddleTruncate className="text-sm font-medium leading-tight">
            {active?.name ?? "No system"}
          </MiddleTruncate>
          <span className="block truncate text-[11px] text-muted-foreground">
            {projects.length} system{projects.length === 1 ? "" : "s"}
            {onLayerCount > 1 ? ` · ${onLayerCount} on` : ""}
          </span>
        </span>
        <ChevronDown
          className={cn(
            "h-4 w-4 shrink-0 text-muted-foreground transition-transform",
            open && "rotate-180",
          )}
        />
      </button>

      {open && (
        <div className="absolute left-0 right-0 top-[calc(100%+6px)] z-50 overflow-hidden rounded-xl border border-border bg-popover shadow-xl">
          <div className="max-h-72 overflow-y-auto p-1">
            {projects.length === 0 && (
              <p className="px-3 py-2 text-xs text-muted-foreground">
                No systems yet
              </p>
            )}
            {layerList.map((item) =>
              item.kind === "folder"
                ? renderFolder(item.folder, item.projects)
                : renderProjectRow(item.project, false),
            )}
            {(altHeld || selectedIds.size > 0 || selectedFolderId) &&
              !actionMenu && (
                <p className="mt-1 px-2 pb-1 text-[10px] text-muted-foreground">
                  {altHeld
                    ? `Alt · click cards to select${selectedIds.size ? ` (${selectedIds.size})` : ""} · release Alt for actions`
                    : selectedFolderId
                      ? "Group selected · Merge to combine · Esc to clear"
                      : `${selectedIds.size} selected · hold Alt to add more`}
                </p>
              )}
            {atSystemCap && (
              <p className="mt-1 px-2 pb-1 text-[11px] text-muted-foreground">
                {systemCapHint}
              </p>
            )}
          </div>
          <div className="border-t border-border p-1">
            <button
              type="button"
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground"
              onClick={() => {
                setOpen(false);
                setCreateOpen(true);
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              New system
            </button>
            <button
              type="button"
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground"
              onClick={() => {
                const ids = resolveMergeIds();
                if (!ids || ids.length < 2) {
                  toast.error("Need at least two layers on");
                  return;
                }
                setMergeProjectIds(
                  selectedFolderId || selectedIds.size >= 2 ? ids : null,
                );
                setOpen(false);
                setMergeOpen(true);
              }}
            >
              <GitMerge className="h-3.5 w-3.5" />
              {selectedFolderId
                ? "Merge selected group"
                : selectedIds.size >= 2
                  ? "Merge selected"
                  : "Merge on layers"}
            </button>
            <button
              type="button"
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground"
              onClick={async () => {
                setOpen(false);
                await importProjectsBatch(importSave, createLayerFolder, updateProject);
              }}
            >
              <Upload className="h-3.5 w-3.5" />
              Import systems
            </button>
          </div>
        </div>
      )}

      {menu}

      <CreateProjectDialog open={createOpen} onOpenChange={setCreateOpen} />

      <Dialog
        open={!!renameId}
        onOpenChange={(o) => !o && setRenameId(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename system</DialogTitle>
          </DialogHeader>
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (renameId && renameVal.trim()) {
                renameProject(renameId, renameVal.trim());
                setRenameId(null);
              }
            }}
          >
            <Input
              autoFocus
              value={renameVal}
              onChange={(e) => setRenameVal(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setRenameId(null)}
              >
                Cancel
              </Button>
              <Button type="submit">Save</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!renameFolderId}
        onOpenChange={(o) => !o && setRenameFolderId(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename layer group</DialogTitle>
          </DialogHeader>
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (renameFolderId && renameFolderVal.trim()) {
                renameLayerFolder(renameFolderId, renameFolderVal.trim());
                setRenameFolderId(null);
              }
            }}
          >
            <Input
              autoFocus
              value={renameFolderVal}
              onChange={(e) => setRenameFolderVal(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setRenameFolderId(null)}
              >
                Cancel
              </Button>
              <Button type="submit">Save</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={mergeOpen}
        onOpenChange={(o) => {
          setMergeOpen(o);
          if (!o) {
            setMergeProjectIds(null);
            clearSelection();
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {mergeProjectIds ? "Merge selected layers" : "Merge on layers"}
            </DialogTitle>
            <DialogDescription>
              Combine the {mergeCount} layers into one system. Each source is
              wrapped under a root process named after that system. Cross-system
              edges are not created.
            </DialogDescription>
          </DialogHeader>
          <label className="flex items-center justify-between gap-3 text-sm">
            <span>Keep focused system as target</span>
            <Switch
              checked={mergeKeepFocused}
              onCheckedChange={setMergeKeepFocused}
            />
          </label>
          <label className="flex items-center justify-between gap-3 text-sm">
            <span>Delete source systems after merge</span>
            <Switch
              checked={mergeDeleteSources}
              onCheckedChange={setMergeDeleteSources}
            />
          </label>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setMergeOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => {
                const id = mergeOnLayers({
                  keepFocused: mergeKeepFocused,
                  deleteSources: mergeDeleteSources,
                  projectIds: mergeProjectIds ?? undefined,
                });
                setMergeOpen(false);
                setMergeProjectIds(null);
                clearSelection();
                if (id) toast.success("Layers merged");
                else toast.error("Need at least two layers on");
              }}
            >
              Merge
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
