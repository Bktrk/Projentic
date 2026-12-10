import { useEffect, useMemo, useRef, useState, type ElementType } from "react";
import {
  CheckSquare,
  Layers,
  NotebookPen,
  Search,
  Tags,
} from "lucide-react";
import { useStore } from "@/lib/store";
import {
  useLayerGroups,
  useLayerNotes,
  useLayerTags,
  useLayerTasks,
  useOnLayerProjects,
} from "@/lib/selectors";
import { Input } from "@/components/ui/input";
import { markdownSnippet } from "@/lib/markdown-snippet";
import { cn } from "@/lib/utils";
import { MiddleTruncate } from "@/components/ui/middle-truncate";
import {
  projectChoiceClass,
  projectChoiceStyle,
  useProjectPaint,
} from "@/components/ui/project-choice";
import { SectionHeader } from "@/components/ui/section-header";
import { projectColor } from "@/lib/types";
import { requestOutlineReveal } from "@/components/tasks/outline-reveal";

type Hit =
  | { kind: "task"; id: string; title: string; hint?: string; projectId: string }
  | { kind: "group"; id: string; title: string; hint?: string; projectId: string }
  | { kind: "note"; id: string; title: string; hint?: string; projectId: string }
  | { kind: "tag"; id: string; title: string; hint?: string; projectId: string };

const MAX_PER_PROJECT = 6;

/**
 * On-layer search in the left sidebar.
 * Empty query → no results panel (no clutter).
 * Results grouped by project when more than one layer is on.
 */
export function GlobalSearch() {
  const projectId = useStore((s) => s.activeProjectId);
  const layerProjects = useOnLayerProjects();
  const layerFolders = useStore((s) => s.layerFolders ?? []);
  const tasks = useLayerTasks();
  const groups = useLayerGroups();
  const notes = useLayerNotes();
  const tags = useLayerTags();
  const setView = useStore((s) => s.setView);
  const selectTask = useStore((s) => s.selectTask);
  const selectNote = useStore((s) => s.selectNote);
  const openGroupGraph = useStore((s) => s.openGroupGraph);
  const setSidebarOpen = useStore((s) => s.setSidebarOpen);

  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const q = query.trim().toLowerCase();

  const projectBlocks = useMemo(() => {
    if (!q || layerProjects.length === 0) return [];

    const tagById = new Map(tags.map((t) => [t.id, t]));
    const showProject = layerProjects.length > 1;

    return layerProjects
      .map((project) => {
        const pTasks = tasks.filter((t) => t.projectId === project.id);
        const pGroups = groups.filter((g) => g.projectId === project.id);
        const pNotes = notes.filter((n) => n.projectId === project.id);
        const pTags = tags.filter((t) => t.projectId === project.id);

        const taskHits: Hit[] = [];
        for (const t of pTasks) {
          const tagNames = t.tagIds
            .map((id) => tagById.get(id)?.name ?? "")
            .filter(Boolean);
          const hay =
            `${t.name}\n${t.description ?? ""}\n${tagNames.join(" ")}`.toLowerCase();
          if (!hay.includes(q)) continue;
          taskHits.push({
            kind: "task",
            id: t.id,
            title: t.name,
            projectId: t.projectId,
            hint:
              t.status === "completed"
                ? "Completed"
                : tagNames.slice(0, 2).join(", ") || undefined,
          });
          if (taskHits.length >= MAX_PER_PROJECT) break;
        }

        const groupHits: Hit[] = [];
        for (const g of pGroups) {
          if (!g.name.toLowerCase().includes(q)) continue;
          groupHits.push({
            kind: "group",
            id: g.id,
            title: g.name,
            projectId: g.projectId,
          });
          if (groupHits.length >= MAX_PER_PROJECT) break;
        }

        const noteHits: Hit[] = [];
        for (const n of pNotes) {
          const hay = `${n.title}\n${n.content ?? ""}`.toLowerCase();
          if (!hay.includes(q)) continue;
          noteHits.push({
            kind: "note",
            id: n.id,
            title: n.title || "Untitled note",
            projectId: n.projectId,
            hint: markdownSnippet(n.content ?? "") || undefined,
          });
          if (noteHits.length >= MAX_PER_PROJECT) break;
        }

        const tagHits: Hit[] = [];
        for (const t of pTags) {
          if (!t.name.toLowerCase().includes(q)) continue;
          const count = pTasks.filter((x) => x.tagIds.includes(t.id)).length;
          tagHits.push({
            kind: "tag",
            id: t.id,
            title: t.name,
            projectId: t.projectId,
            hint: `${count} step${count === 1 ? "" : "s"}`,
          });
          if (tagHits.length >= MAX_PER_PROJECT) break;
        }

        return {
          project,
          label: showProject ? project.name : "",
          tasks: taskHits,
          groups: groupHits,
          notes: noteHits,
          tags: tagHits,
        };
      })
      .filter(
        (b) =>
          b.tasks.length + b.groups.length + b.notes.length + b.tags.length > 0,
      );
  }, [q, layerProjects, tasks, groups, notes, tags]);

  const total = projectBlocks.reduce(
    (n, b) =>
      n + b.tasks.length + b.groups.length + b.notes.length + b.tags.length,
    0,
  );

  const showPanel = open && q.length > 0;

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        inputRef.current?.blur();
      }
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => {
    setQuery("");
    setOpen(false);
  }, [projectId]);

  const go = (hit: Hit) => {
    if (hit.kind === "task") {
      selectTask(hit.id);
      setView("list");
      requestOutlineReveal(hit.id);
    } else if (hit.kind === "group") {
      openGroupGraph(hit.id);
    } else if (hit.kind === "note") {
      selectNote(hit.id);
      setView("notes");
    } else if (hit.kind === "tag") {
      setView("list");
    }
    setQuery("");
    setOpen(false);
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      setSidebarOpen(false);
    }
  };

  if (!projectId) {
    return (
      <div className="relative opacity-50">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          disabled
          placeholder="Search layers…"
          className="h-8 pl-8 text-xs"
        />
      </div>
    );
  }

  return (
    <div ref={wrapRef} className="relative">
      <Search className="pointer-events-none absolute left-2.5 top-1/2 z-10 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
      <Input
        ref={inputRef}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        placeholder={
          layerProjects.length > 1 ? "Search layers…" : "Search system…"
        }
        className="h-8 pl-8 text-xs"
        aria-label="Search on-layer systems"
        autoComplete="off"
      />

      {showPanel && (
        <div
          className="absolute left-0 right-0 top-[calc(100%+0.35rem)] z-50 max-h-[min(22rem,50vh)] overflow-y-auto rounded-xl border border-border bg-[var(--app-elevated)] shadow-lg"
          role="listbox"
        >
          {total === 0 ? (
            <p className="px-3 py-3 text-xs text-muted-foreground">
              No matches for “{query.trim()}”
            </p>
          ) : (
            <div className="py-1">
              {projectBlocks.map((block) => (
                <div key={block.project.id} className="py-0.5">
                  {block.label ? (
                    <SectionHeader
                      name={block.label}
                      count={
                        block.tasks.length +
                        block.groups.length +
                        block.notes.length +
                        block.tags.length
                      }
                      systemColor={projectColor(block.project, layerFolders)}
                      className="px-3 py-1"
                      nameClassName="text-[10px] font-semibold"
                    />
                  ) : null}
                  <ResultSection
                    label="Steps"
                    icon={CheckSquare}
                    hits={block.tasks}
                    color={projectColor(block.project, layerFolders)}
                    onPick={go}
                  />
                  <ResultSection
                    label="Processes"
                    icon={Layers}
                    hits={block.groups}
                    color={projectColor(block.project, layerFolders)}
                    onPick={go}
                  />
                  <ResultSection
                    label="Notes"
                    icon={NotebookPen}
                    hits={block.notes}
                    color={projectColor(block.project, layerFolders)}
                    onPick={go}
                  />
                  <ResultSection
                    label="Tags"
                    icon={Tags}
                    hits={block.tags}
                    color={projectColor(block.project, layerFolders)}
                    onPick={go}
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ResultSection({
  label,
  icon: Icon,
  hits,
  color,
  onPick,
}: {
  label: string;
  icon: ElementType;
  hits: Hit[];
  color: string;
  onPick: (h: Hit) => void;
}) {
  const painted = useProjectPaint(color);
  if (!hits.length) return null;
  return (
    <div className="px-1 py-1">
      <p className="flex items-center gap-1.5 px-2 py-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
        <Icon className="h-3 w-3" />
        {label}
      </p>
      <ul>
        {hits.map((h) => (
          <li key={`${h.kind}-${h.id}`}>
            <button
              type="button"
              role="option"
              className={cn(
                "flex w-full min-w-0 flex-col rounded-lg px-2.5 py-1.5 text-left",
                projectChoiceClass,
                "focus-visible:outline-none",
              )}
              style={projectChoiceStyle(painted)}
              onClick={() => onPick(h)}
            >
              <MiddleTruncate className="text-xs font-medium text-foreground">
                {h.title}
              </MiddleTruncate>
              {h.hint && (
                <span className="truncate text-[10px] text-muted-foreground">
                  {h.hint}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
