import { useEffect, useMemo, useRef, useState } from "react";
import {
  Plus,
  Trash2,
  CornerDownRight,
  GripVertical,
  X,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { useProjectGroups, useProjectTasks } from "@/lib/selectors";
import { groupColor, MAX_GROUPS_PER_PROJECT } from "@/lib/types";
import {
  canAddSubgroup,
  flattenGroupTree,
  flattenGroupTreeVisible,
  groupHasChildren,
  groupSubtreeIds,
  type FlatGroup,
} from "@/lib/group-tree";
import { Button, IconButton } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Panel } from "@/components/ui/panel";
import { HslColorControl } from "@/components/ui/hsl-color-control";
import { MiddleTruncate } from "@/components/ui/middle-truncate";
import { ColorDot } from "@/components/ui/color-dot";
import { SectionHeader } from "@/components/ui/section-header";
import { cn } from "@/lib/utils";

import {
  dropIndicatorClassName,
  dropModeFromEvent,
  cnDropRow,
  gripHandleClassName,
  onPointerDrop,
  startGripDrag,
} from "@/lib/drag-drop";

interface GroupsEditorProps {
  projectId: string;
  compact?: boolean;
  className?: string;
  onCreated?: (groupId: string) => void;
  emphasize?: boolean;
  /** When set, only this group and its descendants are shown. */
  focusId?: string | null;
}

export function GroupsEditor({
  projectId,
  compact,
  className,
  onCreated,
  emphasize,
  focusId = null,
}: GroupsEditorProps) {
  const groups = useProjectGroups(projectId);
  const tasks = useProjectTasks(projectId);
  const createGroup = useStore((s) => s.createGroup);
  const updateGroup = useStore((s) => s.updateGroup);
  const deleteGroup = useStore((s) => s.deleteGroup);
  const moveGroup = useStore((s) => s.moveGroup);
  const [draft, setDraft] = useState("");
  const draftRef = useRef<HTMLInputElement>(null);
  /** Last parent used for the type → Enter loop. null = top-level. */
  const [addParentId, setAddParentId] = useState<string | null>(null);

  const bumpCapitalize = (el: HTMLInputElement | null) => {
    if (!el) return;
    el.setAttribute("autocapitalize", "off");
    el.blur();
    requestAnimationFrame(() => {
      el.setAttribute("autocapitalize", "sentences");
      el.focus();
    });
  };
  const [dragId, setDragId] = useState<string | null>(null);
  const dragIdRef = useRef<string | null>(null);
  dragIdRef.current = dragId;
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [dropTarget, setDropTarget] = useState<{
    id: string;
    mode: "into" | "before" | "after";
  } | null>(null);
  const shownDrop = dropTarget;

  const flatAll = useMemo(
    () => flattenGroupTree(groups, projectId),
    [groups, projectId],
  );
  const flat = useMemo(() => {
    const visible = flattenGroupTreeVisible(groups, projectId, collapsed);
    if (!focusId) return visible;
    const keep = groupSubtreeIds(groups, focusId);
    return flatAll.filter((g) => keep.has(g.id));
  }, [groups, projectId, collapsed, focusId, flatAll]);
  const addParent = addParentId
    ? groups.find((g) => g.id === addParentId) ?? null
    : null;
  const addCheck = canAddSubgroup(groups, projectId, addParent ? addParentId : null);

  useEffect(() => {
    if (addParentId && !groups.some((g) => g.id === addParentId)) {
      setAddParentId(null);
    }
  }, [addParentId, groups]);

  const toggleCollapse = (id: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const focusDraft = () => {
    requestAnimationFrame(() => {
      draftRef.current?.focus();
      bumpCapitalize(draftRef.current);
    });
  };

  const submit = () => {
    const name = draft.trim();
    if (!name) return;
    if (!addCheck.ok) return;
    const id = createGroup(projectId, name, addParentId);
    if (!id) return;
    setDraft("");
    if (addParentId) {
      setCollapsed((prev) => {
        const next = new Set(prev);
        next.delete(addParentId);
        return next;
      });
    }
    requestAnimationFrame(() => bumpCapitalize(draftRef.current));
    onCreated?.(id);
  };

  const setRoot = (parentId: string | null) => {
    setAddParentId(parentId);
    if (parentId) {
      setCollapsed((prev) => {
        const next = new Set(prev);
        next.delete(parentId);
        return next;
      });
    }
    focusDraft();
  };

  const onDrop = (
    target: FlatGroup,
    mode: "into" | "before" | "after",
    src = dragIdRef.current,
  ) => {
    if (!src || src === target.id) {
      setDragId(null);
      setDropTarget(null);
      return;
    }
    if (mode === "into") {
      moveGroup(src, target.id);
      setCollapsed((prev) => {
        const next = new Set(prev);
        next.delete(target.id);
        return next;
      });
    } else {
      const parentId = target.parentId ?? null;
      const siblings = flat
        .filter(
          (g) => (g.parentId ?? null) === parentId && g.id !== src,
        )
        .map((g) => g.id);
      const ti = siblings.indexOf(target.id);
      const at = mode === "before" ? ti : ti + 1;
      moveGroup(src, parentId, Math.max(0, at));
    }
    setDragId(null);
    setDropTarget(null);
  };

  useEffect(() => {
    return onPointerDrop(({ ids, hit }) => {
      const src = dragIdRef.current || ids[0];
      if (!src) return;
      if (hit?.zone !== "row" && hit?.zone !== "group") return;
      const target = flat.find((g) => g.id === hit.id);
      if (!target) return;
      onDrop(
        target,
        hit.mode === "before" || hit.mode === "after" ? hit.mode : "into",
        src,
      );
    });
  });

  return (
    <div className={cn("space-y-2", className)}>
      {emphasize && groups.length === 0 && (
        <div className="rounded-lg border border-primary/40 bg-primary/10 px-2.5 py-2 text-[11px] leading-snug text-foreground">
          Create at least one process before you can add steps. Use the nest
          button on a process to start adding under it.
        </div>
      )}
      <div className="space-y-1.5">
        {addParent && (
          <div className="flex items-center gap-1.5 rounded-md border border-primary/30 bg-primary/10 px-2 py-1 text-[11px]">
            <CornerDownRight className="h-3 w-3 shrink-0 text-primary" />
            <span className="flex min-w-0 flex-1 items-baseline">
              <span className="shrink-0">Adding under&nbsp;</span>
              <MiddleTruncate className="min-w-0 flex-1 font-medium text-foreground">
                {addParent.name}
              </MiddleTruncate>
            </span>
            <button
              type="button"
              className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[10px] text-muted-foreground hover:bg-secondary hover:text-foreground"
              onClick={() => setRoot(null)}
            >
              <X className="h-3 w-3" />
              Top-level
            </button>
          </div>
        )}
        <div className="flex gap-2">
          <Input
            ref={draftRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={
              addParent
                ? `Name — Enter adds under ${addParent.name}`
                : "New top-level process"
            }
            autoCapitalize="sentences"
            autoCorrect="on"
            autoComplete="off"
            enterKeyHint="done"
            className={cn(
              "min-w-0 flex-1",
              emphasize && groups.length === 0 && "border-primary",
              addParent && "border-primary/40",
            )}
            size="sm"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                submit();
              } else if (e.key === "Escape" && addParentId) {
                e.preventDefault();
                setRoot(null);
              }
            }}
          />
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="h-8 shrink-0"
            onClick={submit}
            disabled={!draft.trim() || !addCheck.ok}
            title={!addCheck.ok ? addCheck.reason : "Add process"}
          >
            <Plus className="h-3.5 w-3.5" />
            Add
          </Button>
        </div>
      </div>

      <Panel
        className={cn(compact ? "p-1.5" : "p-2")}
        onDragOver={(e) => {
          if (!dragId) return;
          e.preventDefault();
        }}
        onDrop={(e) => {
          e.preventDefault();
          if (dragId) moveGroup(dragId, null);
          setDragId(null);
          setDropTarget(null);
        }}
      >
        {groups.length === 0 && (
          <p className="px-2 py-3 text-xs text-muted-foreground">
            No processes yet. Type a name and press Enter. Nest with the
            corner button, then keep typing.
          </p>
        )}
        <ul className="space-y-0.5">
          {flat.map((g) => {
            const childOk = canAddSubgroup(groups, projectId, g.id);
            const hasKids = groupHasChildren(groups, g.id, projectId);
            const isCollapsed = collapsed.has(g.id);
            const isDropInto =
              shownDrop?.id === g.id && shownDrop.mode === "into";
            const isDropBefore =
              shownDrop?.id === g.id && shownDrop.mode === "before";
            const isDropAfter =
              shownDrop?.id === g.id && shownDrop.mode === "after";
            const isAddRoot = addParentId === g.id;
            return (
              <li key={g.id}>
                {isDropBefore && (
                  <div className={cn(dropIndicatorClassName(), "mb-0.5")} />
                )}
                <div
                  data-drop-id={g.id}
                  data-drop-into="1"
                  onDragOver={(e) => {
                    if (!dragId) return;
                    e.preventDefault();
                    e.stopPropagation();
                    const mode = dropModeFromEvent(
                      e,
                      e.currentTarget as HTMLElement,
                      true,
                    );
                    setDropTarget({ id: g.id, mode });
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const mode =
                      dropTarget?.id === g.id ? dropTarget.mode : "into";
                    onDrop(g, mode);
                  }}
                  className={cnDropRow(
                    dragId === g.id,
                    isDropInto || isDropBefore || isDropAfter,
                    isDropInto ? "into" : isDropBefore ? "before" : isDropAfter ? "after" : null,
                    "gap-1 px-1 py-1 data-[drag-source]:opacity-50 data-[drop-over]:bg-primary/10 data-[drop-over]:ring-1 data-[drop-over]:ring-primary/30 data-[drop-mode=before]:border-t-2 data-[drop-mode=before]:border-primary data-[drop-mode=after]:border-b-2 data-[drop-mode=after]:border-primary data-[drop-mode=into]:ring-2 data-[drop-mode=into]:ring-primary/40",
                    isAddRoot && "ring-1 ring-primary/40 bg-primary/5",
                  )}
                  style={{ paddingLeft: 4 + g.depth * 14 }}
                >
                  <span
                    draggable
                    onPointerDown={(e) => {
                      (e.currentTarget.closest("[data-drop-id]") as HTMLElement | null)?.setAttribute("data-drag-source", "");
                      dragIdRef.current = g.id;
                      startGripDrag(e, [g.id], "group");
                    }}
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", g.id);
                      setDragId(g.id);
                    }}
                    onDragEnd={() => {
                      setDragId(null);
                      setDropTarget(null);
                    }}
                    onClick={(e) => e.stopPropagation()}
                    className={gripHandleClassName()}
                    title="Drag to reorder or nest"
                  >
                    <GripVertical className="h-3.5 w-3.5" />
                  </span>
                  <SectionHeader
                    name={
                      <Input
                        size="sm"
                        value={g.name}
                        onChange={(e) =>
                          updateGroup(g.id, { name: e.target.value })
                        }
                        className="min-w-0 flex-1"
                        aria-label={`Rename ${g.name}`}
                      />
                    }
                    count={tasks.filter((t) => t.groupId === g.id).length}
                    collapsed={isCollapsed}
                    canCollapse={hasKids}
                    onToggle={
                      hasKids ? () => toggleCollapse(g.id) : undefined
                    }
                    foldLabel=""
                    leading={
                      g.parentId ? (
                        <span className="flex h-7 w-8 shrink-0 items-center justify-center">
                          <ColorDot
                            color={groupColor(g.id, groups)}
                            className="h-3.5 w-3.5"
                            title="Follows parent color"
                          />
                        </span>
                      ) : (
                        <HslColorControl
                          value={groupColor(g.id, groups)}
                          onChange={(hex) => updateGroup(g.id, { color: hex })}
                          title={`Color for ${g.name}`}
                        />
                      )
                    }
                    className="min-w-0 flex-1 px-0"
                    nameClassName="normal-case tracking-normal"
                  >
                    <IconButton
                      type="button"
                      variant={isAddRoot ? "secondary" : "ghost"}
                      title={
                        childOk.ok
                          ? isAddRoot
                            ? `Adding under ${g.name} — type names above`
                            : `Start adding nested processes under ${g.name}`
                          : childOk.reason
                      }
                      disabled={!childOk.ok}
                      onClick={() => setRoot(isAddRoot ? null : g.id)}
                    >
                      <CornerDownRight
                        className={cn(
                          isAddRoot ? "text-primary" : "text-muted-foreground",
                        )}
                      />
                    </IconButton>
                    <IconButton
                      type="button"
                      title={`Delete ${g.name} (and its nested processes)`}
                      onClick={() => {
                        if (addParentId === g.id) setAddParentId(null);
                        deleteGroup(g.id);
                      }}
                    >
                      <Trash2 className="text-muted-foreground" />
                    </IconButton>
                  </SectionHeader>
                </div>
                {isDropAfter && (
                  <div className={cn(dropIndicatorClassName(), "mt-0.5")} />
                )}
              </li>
            );
          })}
        </ul>
        {dragId && (
          <p className="mt-1 px-1 text-[10px] text-muted-foreground">
            Drag from ⋮⋮ only · drop on a row to nest · edges to reorder
          </p>
        )}
      </Panel>
      <p className="text-[10px] text-muted-foreground">
        Enter keeps adding under the current parent. Nest button sets the
        parent. Esc / Top-level returns to roots. Max depth 8,{" "}
        {MAX_GROUPS_PER_PROJECT} total.
      </p>
    </div>
  );
}

export { GroupsEditorDialog } from "@/components/edit-panels-dialog";
