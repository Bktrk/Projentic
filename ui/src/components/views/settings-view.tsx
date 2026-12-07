import { useState } from "react";
import {
  Download,
  Upload,
  Trash2,
  Undo2,
  ArrowUpRight,
} from "lucide-react";
import { useStore } from "@/lib/store";
import type { ViewType, GraphLayoutStyle, GraphGrowDir } from "@/lib/types";
import { DEFAULT_NAV_ORDER, mergeNavOrder } from "@/lib/types";
import { SortableRow, DragHint } from "@/components/ui/sortable-row";
import {
  reorderWithMode,
  type DropTarget,
} from "@/lib/drag-drop";
import { useProjectDeletedTasks } from "@/lib/selectors";
import { Button } from "@/components/ui/button";
import { PROJECT_MODE_OPTIONS, Segmented } from "@/components/ui/segmented";
import { MiddleTruncate } from "@/components/ui/middle-truncate";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { openOutlineLocal } from "@/lib/local-files";
import { importFailMessage } from "@/lib/save-io";
import { markWatchedMemoryClean } from "@/lib/watched-file";
import { ExportProjectDialog } from "@/components/export-project-dialog";
import { toast } from "sonner";
import { GroupsEditor } from "@/components/groups/groups-editor";
import { TagsEditor } from "@/components/tags/tags-editor";
import { AppearanceSettings } from "@/components/settings/appearance-settings";
import type { ProjectMode } from "@/lib/agent-mode";
import { BOTS_PLACEMENT_OPTIONS, useBotsDock, type BotsPlacement } from "@/lib/bots-dock";

export function SettingsView() {
  const settings = useStore((s) => s.settings);
  const updateSettings = useStore((s) => s.updateSettings);
  const projectId = useStore((s) => s.activeProjectId);
  const projectMode =
    useStore((s) => s.projects.find((p) => p.id === s.activeProjectId)?.markdownMode) ??
    "review";
  const updateProject = useStore((s) => s.updateProject);
  const botsPlacement = useBotsDock((s) => s.placement);
  const setBotsPlacement = useBotsDock((s) => s.setPlacement);
  const importSave = useStore((s) => s.importSave);
  const setStoriesView = useStore((s) => s.setStoriesView);
  const permanentlyDeleteTask = useStore((s) => s.permanentlyDeleteTask);
  const permanentlyDeleteAll = useStore((s) => s.permanentlyDeleteAll);
  const recoverTask = useStore((s) => s.recoverTask);
  const recoverAllDeleted = useStore((s) => s.recoverAllDeleted);
  const deleted = useProjectDeletedTasks(projectId);
  const [confirmPurge, setConfirmPurge] = useState(false);
  const [pendingHardDelete, setPendingHardDelete] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [navDrag, setNavDrag] = useState<string | null>(null);
  const [navDrop, setNavDrop] = useState<DropTarget | null>(null);
  const [busy, setBusy] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  const importProject = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await openOutlineLocal();
      if (!result.ok) {
        const msg = importFailMessage(result.reason);
        if (msg) toast.error(msg);
        return;
      }
      importSave(result.data);
      if (result.filename) {
        const id = useStore.getState().activeProjectId;
        if (id) {
          useStore.getState().updateProject(id, {
            sourcePath: result.filename,
          });
        }
      }
      markWatchedMemoryClean();
      toast.success("Project imported");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not import");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="mx-auto max-w-xl space-y-8 p-4 sm:p-6">
        {projectId ? (
          <section className="space-y-3">
            <h2 className="text-sm font-semibold tracking-tight">Project</h2>
            <div className="space-y-4 rounded-xl border border-border bg-card p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <Label className="text-sm text-foreground">Project mode</Label>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Review: read and report only. Build: you may create and edit files.
                  </p>
                </div>
                <Segmented<ProjectMode>
                  value={projectMode}
                  options={PROJECT_MODE_OPTIONS}
                  onChange={(m) =>
                    updateProject(projectId, { markdownMode: m === "build" ? "build" : null })
                  }
                />
              </div>
            </div>
          </section>
        ) : null}

        <section className="space-y-3">
          <h2 className="text-sm font-semibold tracking-tight">Bots</h2>
          <div className="space-y-4 rounded-xl border border-border bg-card p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <Label className="text-sm text-foreground">Bots panel opens as</Label>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Tab and the top-bar bot button open and close it this way.
                </p>
              </div>
              <Segmented<BotsPlacement>
                ariaLabel="Bots panel opens as"
                value={botsPlacement}
                options={BOTS_PLACEMENT_OPTIONS}
                onChange={setBotsPlacement}
              />
            </div>
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-sm font-semibold tracking-tight">Apps</h2>
          <a
            href="/stories"
            className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:bg-secondary/50"
            onClick={(e) => {
              e.preventDefault();
              setStoriesView("settings");
              const open = new CustomEvent("projentic-open-stories", { cancelable: true });
              if (!window.dispatchEvent(open)) return;
              window.location.assign("/stories");
            }}
          >
            <div className="min-w-0">
              <p className="text-sm font-semibold tracking-tight">BPStories</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Open the stories workspace
              </p>
            </div>
            <ArrowUpRight className="h-4 w-4 shrink-0 text-muted-foreground" />
          </a>
        </section>

        <p className="text-xs text-muted-foreground">
          Appearance is app-wide. Graph, default view, and nav order are saved
          per project.
        </p>

        <AppearanceSettings />

        <section className="space-y-3">
          <h2 className="text-sm font-semibold tracking-tight">Graph</h2>
          <div className="space-y-4 rounded-xl border border-border bg-card p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <Label className="text-sm text-foreground">Layout</Label>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Force lets nodes push and pull. Placed uses the original algorithm positions.
                </p>
              </div>
              <Select
                value={settings.graphLayout ?? "force"}
                onValueChange={(v) =>
                  updateSettings({ graphLayout: v as GraphLayoutStyle })
                }
              >
                <SelectTrigger className="w-36 shrink-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="force">Force graph</SelectItem>
                  <SelectItem value="placed">Placed</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <Label className="text-sm text-foreground">Grow direction</Label>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Which way later work should sit relative to what it depends on.
                </p>
              </div>
              <Select
                value={settings.graphGrow ?? "right"}
                onValueChange={(v) =>
                  updateSettings({ graphGrow: v as GraphGrowDir })
                }
              >
                <SelectTrigger className="w-36 shrink-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="right">Right</SelectItem>
                  <SelectItem value="left">Left</SelectItem>
                  <SelectItem value="down">Down</SelectItem>
                  <SelectItem value="up">Up</SelectItem>
                  <SelectItem value="free">Free</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <Label className="text-sm text-foreground">Lock on move</Label>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Dragging a node pins it so forces leave it alone. Click the pin on a card to release it.
                </p>
              </div>
              <Switch
                checked={settings.graphLockOnMove ?? false}
                onCheckedChange={(v) => updateSettings({ graphLockOnMove: v })}
                aria-label="Lock position on move"
              />
            </div>
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-sm font-semibold tracking-tight">Views</h2>
          <div className="space-y-4 rounded-xl border border-border bg-card p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <Label className="text-sm text-foreground">Default view</Label>
              </div>
              <Select
                value={settings.defaultView}
                onValueChange={(v) =>
                  updateSettings({ defaultView: v as ViewType })
                }
              >
                <SelectTrigger className="w-36">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="list">Outline</SelectItem>
                  <SelectItem value="kanban">Board</SelectItem>
                  <SelectItem value="graph">Graph</SelectItem>
                  <SelectItem value="deps">Relationships</SelectItem>
                  <SelectItem value="checklists">Checklists</SelectItem>
                  <SelectItem value="calendar">Calendar</SelectItem>
                  <SelectItem value="notes">Notes</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-sm font-semibold tracking-tight">
            Sidebar navigation
          </h2>
          <p className="text-xs text-muted-foreground">
            Reorder Outline through Settings. Drag the handle.
          </p>
          <div className="rounded-xl border border-border bg-card p-2">
            <ul className="space-y-0.5">
              {mergeNavOrder(settings.navOrder).map((id) => {
                const labels: Record<string, string> = {
                  list: "Outline",
                  kanban: "Board",
                  graph: "Graph",
                  deps: "Relationships",
                  checklists: "Checklists",
                  calendar: "Calendar",
                  notes: "Notes",
                  gallery: "Gallery",
                  "agent-jobs": "Agent jobs",
                  settings: "Settings",
                };
                return (
                  <SortableRow
                    key={id}
                    id={id}
                    dragId={navDrag}
                    dropTarget={navDrop}
                    onDragId={setNavDrag}
                    onDropTarget={setNavDrop}
                    onReorder={(drag, target, mode) => {
                      const order = mergeNavOrder(settings.navOrder);
                      const m = mode === "after" ? "after" : "before";
                      const next = reorderWithMode(order, drag, target, m);
                      if (next) updateSettings({ navOrder: next as ViewType[] });
                    }}
                  >
                    <span className="text-sm">{labels[id] ?? id}</span>
                  </SortableRow>
                );
              })}
            </ul>
            <DragHint active={navDrag != null} />
            <Button
              size="sm"
              variant="ghost"
              className="mt-1 h-7 text-xs"
              onClick={() =>
                updateSettings({ navOrder: [...DEFAULT_NAV_ORDER] })
              }
            >
              Reset order
            </Button>
          </div>
        </section>

        {projectId && (
          <section className="space-y-3">
            <h2 className="text-sm font-semibold tracking-tight">
              Deleted tasks
            </h2>
            <p className="text-xs text-muted-foreground">
              Soft-deleted tasks stay here for recovery and abandoned tracking.
              Hard delete removes them permanently.
            </p>
            <div className="space-y-2 rounded-xl border border-border bg-card p-3">
              {deleted.length === 0 ? (
                <p className="px-1 py-2 text-xs text-muted-foreground">
                  No deleted tasks in this project.
                </p>
              ) : (
                <ul className="space-y-1">
                  {deleted.map((t) => (
                    <li
                      key={t.id}
                      className="flex items-center gap-2 rounded-lg px-1 py-1"
                    >
                      <MiddleTruncate className="min-w-0 flex-1 text-sm">
                        {t.name}
                      </MiddleTruncate>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs"
                        onClick={() => recoverTask(t.id)}
                      >
                        <Undo2 className="h-3.5 w-3.5" />
                        Recover
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs text-destructive"
                        onClick={() =>
                          setPendingHardDelete({ id: t.id, name: t.name })
                        }
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              {deleted.length > 0 && (
                <div className="flex flex-wrap gap-2 border-t border-border pt-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => recoverAllDeleted(projectId)}
                  >
                    Recover all
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => setConfirmPurge(true)}
                  >
                    Delete all
                  </Button>
                </div>
              )}
            </div>
          </section>
        )}

        {projectId && (
          <section className="space-y-3">
            <h2 className="text-sm font-semibold tracking-tight">Task groups</h2>
            <GroupsEditor projectId={projectId} />
          </section>
        )}

        {projectId && (
          <section className="space-y-3">
            <h2 className="text-sm font-semibold tracking-tight">Tags</h2>
            <TagsEditor projectId={projectId} />
          </section>
        )}

        <section className="space-y-3">
          <h2 className="text-sm font-semibold tracking-tight">Data</h2>
          <p className="text-xs text-muted-foreground">
            Projects are markdown outlines. Ctrl+S writes every loaded project
            back to its file.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() => setExportOpen(true)}
              disabled={busy || !projectId}
            >
              <Download className="h-4 w-4" />
              Export project
            </Button>
            <Button
              variant="outline"
              onClick={() => void importProject()}
              disabled={busy}
            >
              <Upload className="h-4 w-4" />
              Import project
            </Button>
          </div>
          <ExportProjectDialog
            open={exportOpen}
            onOpenChange={setExportOpen}
            projectId={projectId}
          />
        </section>
      </div>

      <Dialog open={confirmPurge} onOpenChange={setConfirmPurge}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete all recovered tasks?</DialogTitle>
            <DialogDescription>
              Permanently remove every deleted task in this project. This cannot
              be undone.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirmPurge(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (projectId) permanentlyDeleteAll(projectId);
                setConfirmPurge(false);
              }}
            >
              Delete all
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!pendingHardDelete}
        onOpenChange={(o) => {
          if (!o) setPendingHardDelete(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete permanently?</DialogTitle>
            <DialogDescription>
              {pendingHardDelete
                ? `“${pendingHardDelete.name}” will be removed for good.`
                : null}
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setPendingHardDelete(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (pendingHardDelete) {
                  permanentlyDeleteTask(pendingHardDelete.id);
                }
                setPendingHardDelete(null);
              }}
            >
              Delete
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
