import { useMemo, useState, type ReactNode } from "react";
import { Search } from "lucide-react";
import { useStore } from "@/lib/store";
import {
  ancestorDepIds,
  applyDependsOnKeepUtilize,
} from "@/lib/deps";
import { projectColor, type Project, type Task } from "@/lib/types";
import { ProjectChoiceLabel } from "@/components/ui/project-choice";
import { partitionByProject } from "@/lib/selectors";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { MiddleTruncate } from "@/components/ui/middle-truncate";

export type RelationshipKind =
  | "dependsOn"
  | "utilize"
  | "mayUtilize"
  | "neededBy";

const RELATIONSHIP_KINDS: RelationshipKind[] = [
  "dependsOn",
  "utilize",
  "mayUtilize",
  "neededBy",
];

const BOX_META: Record<
  RelationshipKind,
  { title: string; hint: string }
> = {
  dependsOn: {
    title: "Depends on",
    hint: "Prev link · must finish first",
  },
  utilize: {
    title: "Utilizes",
    hint: "Uses without blocking",
  },
  mayUtilize: {
    title: "May utilize",
    hint: "Optional soft link",
  },
  neededBy: {
    title: "Needed by",
    hint: "Steps that depend on this",
  },
};

function isLinked(
  center: Task,
  other: Task,
  kind: RelationshipKind,
): boolean {
  switch (kind) {
    case "dependsOn":
      return (center.dependsOnIds ?? []).includes(other.id);
    case "utilize":
      return (center.utilizeIds ?? []).includes(other.id);
    case "mayUtilize":
      return (center.mayUtilizeIds ?? []).includes(other.id);
    case "neededBy":
      return (other.dependsOnIds ?? []).includes(center.id);
  }
}

function canAccept(center: Task, other: Task, kind: RelationshipKind): boolean {
  if (center.id === other.id) return false;
  switch (kind) {
    case "dependsOn":
      return true;
    case "utilize":
      return !(center.dependsOnIds ?? []).includes(other.id);
    case "mayUtilize":
      return (
        !(center.dependsOnIds ?? []).includes(other.id) &&
        !(center.utilizeIds ?? []).includes(other.id)
      );
    case "neededBy":
      return true;
  }
}

function linkState(
  centers: Task[],
  other: Task,
  kind: RelationshipKind,
): "all" | "some" | "none" {
  const count = centers.filter((c) => isLinked(c, other, kind)).length;
  if (count === 0) return "none";
  if (count === centers.length) return "all";
  return "some";
}

function tasksForBox(
  centers: Task[],
  projectTasks: Task[],
  kind: RelationshipKind,
  impliedDepIds: Set<string>,
  query: string,
): Task[] {
  const q = query.trim().toLowerCase();
  const centerIds = new Set(centers.map((t) => t.id));

  let list = projectTasks.filter((other) => {
    if (centerIds.has(other.id)) return false;
    const linked = centers.some((c) => isLinked(c, other, kind));
    if (linked) return true;
    return centers.every((c) => canAccept(c, other, kind));
  });

  if (kind === "dependsOn" && centers.length === 1) {
    const center = centers[0]!;
    list = list.filter((other) => {
      if (isLinked(center, other, kind)) return true;
      return !impliedDepIds.has(other.id);
    });
  }

  if (q) {
    list = list.filter((t) => t.name.toLowerCase().includes(q));
  }

  list.sort((a, b) => {
    const aLinked = centers.some((c) => isLinked(c, a, kind));
    const bLinked = centers.some((c) => isLinked(c, b, kind));
    if (aLinked !== bLinked) return aLinked ? -1 : 1;
    if (q) {
      const aIdx = a.name.toLowerCase().indexOf(q);
      const bIdx = b.name.toLowerCase().indexOf(q);
      if (aIdx !== bIdx) return aIdx - bIdx;
      const aStarts = a.name.toLowerCase().startsWith(q);
      const bStarts = b.name.toLowerCase().startsWith(q);
      if (aStarts !== bStarts) return aStarts ? -1 : 1;
    }
    if (a.order !== b.order) return a.order - b.order;
    return a.name.localeCompare(b.name);
  });

  return list;
}

function toggleRelationship(
  center: Task,
  other: Task,
  kind: RelationshipKind,
  on: boolean,
  allTasks: Task[],
  updateTask: ReturnType<typeof useStore.getState>["updateTask"],
) {
  if (kind === "neededBy") {
    if (on) {
      const { dependsOnIds, utilizeIds } = applyDependsOnKeepUtilize(
        other.dependsOnIds ?? [],
        [center.id],
        other.id,
        allTasks,
        other.utilizeIds ?? [],
      );
      const mayUtilizeIds = (other.mayUtilizeIds ?? []).filter(
        (id) => !dependsOnIds.includes(id) && !utilizeIds.includes(id),
      );
      updateTask(other.id, { dependsOnIds, utilizeIds, mayUtilizeIds });
    } else {
      updateTask(other.id, {
        dependsOnIds: (other.dependsOnIds ?? []).filter((id) => id !== center.id),
      });
    }
    return;
  }

  if (kind === "dependsOn") {
    if (on) {
      const { dependsOnIds, utilizeIds } = applyDependsOnKeepUtilize(
        center.dependsOnIds ?? [],
        [other.id],
        center.id,
        allTasks,
        center.utilizeIds ?? [],
      );
      const mayUtilizeIds = (center.mayUtilizeIds ?? []).filter(
        (id) => !dependsOnIds.includes(id) && !utilizeIds.includes(id),
      );
      updateTask(center.id, { dependsOnIds, utilizeIds, mayUtilizeIds });
    } else {
      updateTask(center.id, {
        dependsOnIds: (center.dependsOnIds ?? []).filter((id) => id !== other.id),
      });
    }
    return;
  }

  if (kind === "utilize") {
    if (on) {
      if ((center.dependsOnIds ?? []).includes(other.id)) return;
      const utilizeIds = [
        ...new Set([...(center.utilizeIds ?? []), other.id]),
      ];
      const mayUtilizeIds = (center.mayUtilizeIds ?? []).filter(
        (id) => id !== other.id,
      );
      updateTask(center.id, { utilizeIds, mayUtilizeIds });
    } else {
      updateTask(center.id, {
        utilizeIds: (center.utilizeIds ?? []).filter((id) => id !== other.id),
      });
    }
    return;
  }

  if (kind === "mayUtilize") {
    if (on) {
      const solid = new Set([
        ...(center.dependsOnIds ?? []),
        ...(center.utilizeIds ?? []),
      ]);
      if (solid.has(other.id)) return;
      const mayUtilizeIds = [
        ...new Set([...(center.mayUtilizeIds ?? []), other.id]),
      ];
      const utilizeIds = (center.utilizeIds ?? []).filter((id) => id !== other.id);
      updateTask(center.id, { mayUtilizeIds, utilizeIds });
    } else {
      updateTask(center.id, {
        mayUtilizeIds: (center.mayUtilizeIds ?? []).filter(
          (id) => id !== other.id,
        ),
      });
    }
  }
}

function RelationshipBox({
  kind,
  centers,
  tasks,
  projects,
  multi,
}: {
  kind: RelationshipKind;
  centers: Task[];
  tasks: Task[];
  projects: Project[];
  multi: boolean;
}) {
  const allTasks = useStore((s) => s.tasks);
  const layerFolders = useStore((s) => s.layerFolders ?? []);
  const updateTask = useStore((s) => s.updateTask);
  const meta = BOX_META[kind];
  const linkedCount = tasks.filter((t) =>
    centers.some((c) => isLinked(c, t, kind)),
  ).length;

  const sections = useMemo(() => {
    if (projects.length <= 1) {
      return [{ label: "", color: "", tasks }];
    }
    return partitionByProject(tasks, projects).map(({ project, items }) => ({
      label: project.name,
      color: projectColor(project, layerFolders),
      tasks: items,
    }));
  }, [tasks, projects, layerFolders]);

  const onToggle = (other: Task) => {
    const freshCenters = centers.map(
      (c) => allTasks.find((t) => t.id === c.id) ?? c,
    );
    const freshOther = allTasks.find((t) => t.id === other.id) ?? other;

    if (multi) {
      const state = linkState(freshCenters, freshOther, kind);
      const targetOn = state !== "all";
      for (const center of freshCenters) {
        const linked = isLinked(center, freshOther, kind);
        if (targetOn && !linked) {
          toggleRelationship(center, freshOther, kind, true, allTasks, updateTask);
        } else if (!targetOn && linked) {
          toggleRelationship(center, freshOther, kind, false, allTasks, updateTask);
        }
      }
      return;
    }

    const center = freshCenters[0]!;
    const linked = isLinked(center, freshOther, kind);
    toggleRelationship(center, freshOther, kind, !linked, allTasks, updateTask);
  };

  return (
    <div className="flex min-h-0 min-w-0 flex-col rounded-md border border-border bg-card/40">
      <div className="border-b border-border px-2 py-1.5">
        <p className="text-[11px] font-medium leading-tight">{meta.title}</p>
        <p className="text-[10px] leading-snug text-muted-foreground">
          {meta.hint}
          {linkedCount > 0 && (
            <span className="ml-1 tabular text-foreground/70">
              · {linkedCount}
            </span>
          )}
        </p>
      </div>
      <div className="max-h-28 min-h-[4.5rem] flex-1 overflow-y-auto p-1">
        {tasks.length === 0 ? (
          <p className="px-1 py-2 text-[10px] text-muted-foreground">
            No matches
          </p>
        ) : (
          <ul className="space-y-0.5">
            {sections.map((sec) => (
              <li key={sec.label || "all"}>
                {sec.label && sec.color ? (
                  <p className="flex min-w-0 items-center gap-1.5 px-1.5 py-1 text-[10px] font-medium uppercase tracking-wide">
                    <ProjectChoiceLabel name={sec.label} color={sec.color} />
                    <span className="shrink-0 tabular text-muted-foreground/70">
                      ({sec.tasks.length})
                    </span>
                  </p>
                ) : null}
                <ul className="space-y-0.5">
                  {sec.tasks.map((t) => {
                    const state = multi
                      ? linkState(centers, t, kind)
                      : isLinked(centers[0]!, t, kind)
                        ? "all"
                        : "none";
                    return (
                      <li key={t.id}>
                        <label
                          className={cn(
                            "flex w-full min-w-0 cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-left text-xs hover:bg-secondary",
                            state === "all" && "bg-secondary/60",
                          )}
                        >
                          <input
                            type="checkbox"
                            checked={state === "all"}
                            ref={(el) => {
                              if (el) el.indeterminate = state === "some";
                            }}
                            onChange={() => onToggle(t)}
                            className="h-3.5 w-3.5 shrink-0 accent-[var(--app-accent)]"
                          />
                          <MiddleTruncate className="min-w-0 flex-1 leading-snug">
                            {t.name}
                          </MiddleTruncate>
                          {state === "some" && (
                            <span className="shrink-0 text-[10px] text-red-400">
                              mixed
                            </span>
                          )}
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export function TaskRelationshipsEditor({
  centers,
  projectTasks,
  projects = [],
  impliedDepIds = new Set<string>(),
  label = "Relationships",
}: {
  centers: Task[];
  projectTasks: Task[];
  projects?: Project[];
  impliedDepIds?: Set<string>;
  label?: ReactNode;
}) {
  const [query, setQuery] = useState("");
  const multi = centers.length > 1;

  const boxTasks = useMemo(() => {
    const map = new Map<RelationshipKind, Task[]>();
    for (const kind of RELATIONSHIP_KINDS) {
      map.set(
        kind,
        tasksForBox(centers, projectTasks, kind, impliedDepIds, query),
      );
    }
    return map;
  }, [centers, projectTasks, impliedDepIds, query]);

  const orderedKinds = useMemo(() => {
    const q = query.trim();
    if (!q) return RELATIONSHIP_KINDS;
    return [...RELATIONSHIP_KINDS].sort((a, b) => {
      const countA = boxTasks.get(a)?.length ?? 0;
      const countB = boxTasks.get(b)?.length ?? 0;
      if (countA !== countB) return countB - countA;
      return RELATIONSHIP_KINDS.indexOf(a) - RELATIONSHIP_KINDS.indexOf(b);
    });
  }, [boxTasks, query]);

  const totalMatches = useMemo(() => {
    const seen = new Set<string>();
    for (const kind of RELATIONSHIP_KINDS) {
      for (const t of boxTasks.get(kind) ?? []) seen.add(t.id);
    }
    return seen.size;
  }, [boxTasks]);

  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <div className="relative">
        <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search steps…"
          className="h-8 pl-8"
        />
      </div>
      {query.trim() && (
        <p className="text-[10px] text-muted-foreground">
          {totalMatches === 0
            ? "No steps match in any relationship box."
            : `${totalMatches} step${totalMatches === 1 ? "" : "s"} across ${orderedKinds.filter((k) => (boxTasks.get(k)?.length ?? 0) > 0).length} box${totalMatches === 1 ? "" : "es"}`}
        </p>
      )}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {orderedKinds.map((kind) => (
          <RelationshipBox
            key={kind}
            kind={kind}
            centers={centers}
            tasks={boxTasks.get(kind) ?? []}
            projects={projects}
            multi={multi}
          />
        ))}
      </div>
    </div>
  );
}

/** Implied dependency ids for a single task (transitive depends-on ancestors). */
export function impliedDependencyIds(
  task: Task,
  allTasks: Task[],
): Set<string> {
  const byId = new Map(allTasks.map((t) => [t.id, t]));
  const hidden = new Set<string>();
  for (const depId of task.dependsOnIds ?? []) {
    for (const a of ancestorDepIds(depId, byId)) hidden.add(a);
  }
  return hidden;
}
