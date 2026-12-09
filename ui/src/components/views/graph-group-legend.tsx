import { useCallback, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { ChevronDown, ChevronUp, GripVertical } from "lucide-react";
import type { TaskGroup } from "@/lib/types";
import { groupColor } from "@/lib/types";
import { groupAncestors, groupChildren } from "@/lib/group-tree";
import { cn } from "@/lib/utils";
import { MiddleTruncate } from "@/components/ui/middle-truncate";

export type LegendGroupRow = TaskGroup & { depth: number };

type Props = {
  /** Flat tree rows (depth already set). */
  rows: LegendGroupRow[];
  allGroups: TaskGroup[];
  hiddenIds: Set<string>;
  /** True if this group or an ancestor is hidden. */
  isEffectivelyHidden: (groupId: string) => boolean;
  onToggle: (groupId: string) => void;
  /** Currently focused process (graph group focus). */
  selectedId?: string | null;
  /** Name click focuses this process. Color chip still hides. */
  onSelect?: (groupId: string) => void;
};

function buildFilteredRows(
  rows: LegendGroupRow[],
  allGroups: TaskGroup[],
  query: string,
): LegendGroupRow[] {
  const q = query.trim().toLowerCase();
  if (!q) return rows;
  const matched = new Set(
    rows.filter((g) => g.name.toLowerCase().includes(q)).map((g) => g.id),
  );
  if (matched.size === 0) return [];
  const keep = new Set(matched);
  for (const id of matched) {
    for (const a of groupAncestors(allGroups, id)) keep.add(a.id);
  }
  return rows.filter((g) => keep.has(g.id));
}

/** Draggable / collapsible group legend — bottom-left of the graph canvas. */
function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

export function GraphGroupLegend({
  rows,
  allGroups,
  hiddenIds,
  isEffectivelyHidden,
  onToggle,
  selectedId = null,
  onSelect,
}: Props) {
  const [collapsed, setCollapsed] = useState(true);
  const [query, setQuery] = useState("");
  const [pos, setPos] = useState({ left: 12, bottom: 12 });
  const rootRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    ox: number;
    oy: number;
    left: number;
    bottom: number;
  } | null>(null);

  const filtered = useMemo(
    () => buildFilteredRows(rows, allGroups, query),
    [rows, allGroups, query],
  );

  const clampPos = useCallback((left: number, bottom: number) => {
    const el = rootRef.current;
    const parent = el?.offsetParent as HTMLElement | null;
    if (!el || !parent) {
      return { left: Math.max(4, left), bottom: Math.max(4, bottom) };
    }
    const pad = 4;
    const maxLeft = Math.max(pad, parent.clientWidth - el.offsetWidth - pad);
    const maxBottom = Math.max(pad, parent.clientHeight - el.offsetHeight - pad);
    return {
      left: clamp(left, pad, maxLeft),
      bottom: clamp(bottom, pad, maxBottom),
    };
  }, []);

  const onPointerDown = useCallback(
    (e: ReactPointerEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      drag.current = {
        ox: e.clientX,
        oy: e.clientY,
        left: pos.left,
        bottom: pos.bottom,
      };
    },
    [pos.left, pos.bottom],
  );

  const onPointerMove = useCallback(
    (e: ReactPointerEvent) => {
      const d = drag.current;
      if (!d) return;
      e.preventDefault();
      e.stopPropagation();
      const dx = e.clientX - d.ox;
      const dy = e.clientY - d.oy;
      setPos(clampPos(d.left + dx, d.bottom - dy));
    },
    [clampPos],
  );

  const onPointerUp = useCallback(
    (e: ReactPointerEvent) => {
      if (drag.current) {
        setPos((p) => clampPos(p.left, p.bottom));
      }
      drag.current = null;
      try {
        (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
      } catch {
        /* ignore */
      }
    },
    [clampPos],
  );

  if (rows.length === 0) return null;

  return (
    <div
      ref={rootRef}
      className="absolute z-30 flex max-h-[min(50%,20rem)] w-[12.5rem] flex-col overflow-hidden rounded-lg border border-border bg-[color-mix(in_oklab,var(--app-card,#151820)_var(--app-glass,40%),transparent)] text-foreground shadow-lg ring-1 ring-border/60"
      style={{ left: pos.left, bottom: pos.bottom }}
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      <div
        className="flex cursor-grab items-center gap-1 border-b border-[color-mix(in_oklab,var(--app-border,#2a2e38)_var(--app-glass-border,28%),transparent)] px-1.5 py-1 active:cursor-grabbing"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <GripVertical className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-foreground/90">
          Groups
        </span>
        <button
          type="button"
          className="rounded p-0.5 text-muted-foreground hover:bg-foreground/10 hover:text-foreground"
          aria-label={collapsed ? "Expand legend" : "Collapse legend"}
          onClick={(e) => {
            e.stopPropagation();
            setCollapsed((v) => !v);
          }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {collapsed ? (
            <ChevronUp className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )}
        </button>
      </div>

      {!collapsed && (
        <>
          <div className="border-b border-[color-mix(in_oklab,var(--app-border,#2a2e38)_var(--app-glass-border,28%),transparent)] px-1.5 py-1">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search…"
              aria-label="Search processes"
              className="h-6 w-full rounded-md border border-[color-mix(in_oklab,var(--app-border,#2a2e38)_var(--app-glass-border,28%),transparent)] bg-[color-mix(in_oklab,var(--app-elevated,#12151c)_var(--app-glass-soft,34%),transparent)] px-1.5 text-[11px] text-foreground placeholder:text-muted-foreground outline-none focus:border-[color-mix(in_oklab,var(--app-accent)_45%,transparent)]"
              onPointerDown={(e) => e.stopPropagation()}
              onKeyDown={(e) => e.stopPropagation()}
            />
          </div>
          <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto p-1.5">
            {filtered.length === 0 ? (
              <p className="px-1 py-1 text-[10px] text-muted-foreground">No matches</p>
            ) : (
              filtered.map((g) => {
                const hidden = isEffectivelyHidden(g.id);
                const selfHidden = hiddenIds.has(g.id);
                const color = groupColor(g.id, allGroups);
                const selected = selectedId === g.id;
                const hideTitle = selfHidden
                  ? "Show " + g.name
                  : hidden
                    ? g.name + " (hidden via parent)"
                    : "Hide " + g.name + " and children";
                return (
                  <div
                    key={g.id}
                    style={{ paddingLeft: 6 + g.depth * 10 }}
                    className={cn(
                      "flex w-full items-center gap-2 rounded-md py-1 pr-1.5 text-[11px] transition-opacity hover:bg-foreground/10",
                      hidden && "opacity-40",
                      selected && "bg-foreground/10",
                    )}
                  >
                    {g.depth > 0 ? (
                      <span className="w-2 shrink-0 text-muted-foreground/50">└</span>
                    ) : null}
                    <button
                      type="button"
                      title={hideTitle}
                      aria-label={hideTitle}
                      onClick={() => onToggle(g.id)}
                      className="h-2.5 w-2.5 shrink-0 rounded-sm border border-border"
                      style={{ background: color }}
                    />
                    <button
                      type="button"
                      title={g.name}
                      onClick={() => (onSelect ? onSelect(g.id) : onToggle(g.id))}
                      className="min-w-0 flex-1 rounded-sm text-left outline-none hover:text-foreground focus-visible:bg-foreground/10"
                    >
                      <MiddleTruncate className="min-w-0 text-foreground/90">
                        {g.name}
                      </MiddleTruncate>
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </>
      )}
    </div>
  );
}

/** Build indented legend rows from groups that appear on the graph (+ ancestors). */
export function buildLegendRows(
  presentIds: Set<string>,
  allGroups: TaskGroup[],
): LegendGroupRow[] {
  if (presentIds.size === 0) return [];
  const keep = new Set(presentIds);
  for (const id of presentIds) {
    for (const a of groupAncestors(allGroups, id)) keep.add(a.id);
  }
  const subset = allGroups.filter((g) => keep.has(g.id));
  const projectIds = [...new Set(subset.map((g) => g.projectId))];
  const out: LegendGroupRow[] = [];
  for (const pid of projectIds) {
    const walk = (parentId: string | null, depth: number) => {
      for (const g of groupChildren(subset, parentId, pid)) {
        out.push({ ...g, depth });
        walk(g.id, depth + 1);
      }
    };
    walk(null, 0);
  }
  return out;
}
