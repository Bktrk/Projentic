import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Plus } from "lucide-react";
import { useStore } from "@/lib/store";
import {
  useOnLayerProjects,
  useLayerGroups,
  useProjectTags,
} from "@/lib/selectors";
import { flattenGroupTree } from "@/lib/group-tree";
import { groupColor, projectColor, type TaskStatus } from "@/lib/types";
import { ColorDot } from "@/components/ui/color-dot";
import { MiddleTruncate } from "@/components/ui/middle-truncate";
import { SectionCount } from "@/components/ui/section-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Field } from "@/components/ui/field";
import { DateField } from "@/components/ui/date-field";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  projectChoiceClass,
  projectChoiceFill,
  projectChoiceStyle,
  useProjectPaint,
} from "@/components/ui/project-choice";
import { cn } from "@/lib/utils";
import {
  placePopupAtCursor,
  eventInQuickBuild,
  pickDefaultGroupId,
  setLastUsedGroupId,
} from "@/components/graph/quick-build";
import { QuickPopPresence } from "@/components/graph/quick-pop";

type ColorItem = {
  id: string;
  name: string;
  color: string;
  depth?: number;
  count?: number;
};

function ColorChoiceSelect({
  label,
  items,
  value,
  onChange,
  empty,
}: {
  label: string;
  items: ColorItem[];
  value: string;
  onChange: (id: string) => void;
  empty: string;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const current = items.find((it) => it.id === value);
  const painted = useProjectPaint(current?.color);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  return (
    <div ref={wrapRef} className="relative space-y-1">
      <Label>{label}</Label>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        className={cn(
          "flex h-8 w-full items-center gap-2 rounded-md border border-border px-2 text-left text-xs",
          current ? projectChoiceClass : "bg-card hover:bg-secondary/60",
        )}
        style={
          current
            ? { ...projectChoiceFill(painted), ...projectChoiceStyle(painted) }
            : undefined
        }
        onClick={() => setOpen((v) => !v)}
      >
        {current ? (
          <ColorDot color={current.color} className="h-2.5 w-2.5" />
        ) : null}
        <MiddleTruncate className="min-w-0">
          {current?.name ?? empty}
        </MiddleTruncate>
        {typeof current?.count === "number" ? (
          <SectionCount count={current.count} />
        ) : null}
        <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-50" />
      </button>
      {open ? (
        <div
          role="listbox"
          className="absolute left-0 right-0 top-[calc(100%+4px)] z-10 max-h-44 overflow-y-auto rounded-lg border border-border bg-popover p-1 shadow-xl"
        >
          {items.length === 0 ? (
            <p className="px-2 py-1.5 text-[11px] text-muted-foreground">
              {empty}
            </p>
          ) : (
            items.map((it) => (
              <ColorChoiceRow
                key={it.id}
                item={it}
                active={it.id === value}
                onPick={() => {
                  onChange(it.id);
                  setOpen(false);
                }}
              />
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}

function ColorChoiceRow({
  item,
  active,
  onPick,
}: {
  item: ColorItem;
  active: boolean;
  onPick: () => void;
}) {
  const painted = useProjectPaint(item.color);
  return (
    <button
      type="button"
      role="option"
      aria-selected={active}
      data-active={active ? "true" : undefined}
      className={cn(
        "flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs",
        projectChoiceClass,
        "bg-[color-mix(in_oklab,var(--project)_8%,transparent)]",
      )}
      style={{
        ...projectChoiceStyle(painted),
        paddingLeft: 8 + (item.depth ?? 0) * 12,
      }}
      onClick={onPick}
    >
      <ColorDot color={item.color} className="h-2.5 w-2.5" />
      <MiddleTruncate className="min-w-0">{item.name}</MiddleTruncate>
      {typeof item.count === "number" ? (
        <SectionCount count={item.count} />
      ) : null}
    </button>
  );
}

export function QuickBuildStepPopup({
  open,
  x,
  y,
  showSystemPicker,
  initialProjectId,
  initialGroupId,
  onClose,
  onCreated,
}: {
  open: boolean;
  x: number;
  y: number;
  showSystemPicker: boolean;
  initialProjectId: string | null;
  initialGroupId: string | null;
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const layerProjects = useOnLayerProjects();
  const layerFolders = useStore((s) => s.layerFolders ?? []);
  const groups = useLayerGroups();
  const tasks = useStore((s) => s.tasks);
  const createTask = useStore((s) => s.createTask);
  const createTag = useStore((s) => s.createTag);

  const [projectId, setProjectId] = useState(initialProjectId ?? "");
  const [groupId, setGroupId] = useState(initialGroupId ?? "");
  const [name, setName] = useState("");
  const [more, setMore] = useState(false);
  const [description, setDescription] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [status, setStatus] = useState<TaskStatus>("active");
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState("");
  const [pos, setPos] = useState(() => placePopupAtCursor(x, y, 280, 200));

  const boxRef = useRef<HTMLDivElement | null>(null);
  // The box mounts a render after `open` flips (it sits behind the presence
  // wrapper), so size effects key off this instead of `open` alone.
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const setBoxRef = useCallback((el: HTMLDivElement | null) => {
    boxRef.current = el;
    setBox(el);
  }, []);
  const nameRef = useRef<HTMLInputElement>(null);
  const wasOpen = useRef(false);

  const tags = useProjectTags(projectId || null);

  const systemItems = useMemo<ColorItem[]>(
    () =>
      layerProjects.map((p) => ({
        id: p.id,
        name: p.name,
        color: projectColor(p, layerFolders),
        count: tasks.filter((t) => t.projectId === p.id).length,
      })),
    [layerProjects, layerFolders, tasks],
  );

  const processItems = useMemo<ColorItem[]>(() => {
    if (!projectId) return [];
    return flattenGroupTree(groups, projectId).map((g) => ({
      id: g.id,
      name: g.name,
      color: groupColor(g.id, groups),
      depth: g.depth,
      count: tasks.filter((t) => t.groupId === g.id).length,
    }));
  }, [groups, projectId, tasks]);

  useLayoutEffect(() => {
    if (!open) {
      wasOpen.current = false;
      return;
    }
    if (wasOpen.current) return;
    wasOpen.current = true;
    const pid =
      initialProjectId && layerProjects.some((p) => p.id === initialProjectId)
        ? initialProjectId
        : (layerProjects[0]?.id ?? "");
    setProjectId(pid);
    const ids = flattenGroupTree(groups, pid).map((g) => g.id);
    setGroupId(pickDefaultGroupId(ids, initialGroupId));
    setName("");
    setMore(false);
    setDescription("");
    setDueDate("");
    setStatus("active");
    setTagIds([]);
    setTagDraft("");
    setPos(placePopupAtCursor(x, y, 280, 200));
  }, [open, x, y, initialProjectId, initialGroupId, layerProjects, groups]);

  useLayoutEffect(() => {
    if (!open) return;
    const el = boxRef.current;
    if (!el) return;
    setPos(placePopupAtCursor(x, y, el.offsetWidth, el.offsetHeight));
  }, [open, box, x, y, more, showSystemPicker, processItems.length]);

  // "More details" grows over ~160ms, so a one-time measure is too early.
  // Re-clamp whenever the box changes size so it never runs off the screen.
  useEffect(() => {
    if (!open) return;
    const el = box;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      const next = placePopupAtCursor(x, y, el.offsetWidth, el.offsetHeight);
      setPos((cur) =>
        Math.abs(cur.left - next.left) < 0.5 && Math.abs(cur.top - next.top) < 0.5
          ? cur
          : next,
      );
    });
    ro.observe(el);
    const onResize = () => {
      setPos(placePopupAtCursor(x, y, el.offsetWidth, el.offsetHeight));
    };
    window.addEventListener("resize", onResize);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", onResize);
    };
  }, [open, box, x, y]);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => nameRef.current?.focus(), 20);
    return () => window.clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (eventInQuickBuild(e)) return;
      onClose();
    };
    // pointerdown, not mousedown: the graph cancels pointerdown on the
    // background, which suppresses the mouse event.
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [open, onClose]);

  const onProjectChange = (id: string) => {
    setProjectId(id);
    const ids = flattenGroupTree(groups, id).map((g) => g.id);
    setGroupId(pickDefaultGroupId(ids, null));
    setTagIds([]);
  };

  const canAdd = name.trim().length > 0 && !!groupId && !!projectId;

  const add = () => {
    if (!canAdd) return;
    const trimmed = name.trim();
    const id = createTask(projectId, {
      name: trimmed,
      groupId,
      ...(description.trim() ? { description } : {}),
      ...(dueDate ? { dueDate } : {}),
      ...(status !== "active" ? { status } : {}),
      ...(tagIds.length ? { tagIds } : {}),
    });
    if (!id) return;
    setLastUsedGroupId(groupId);
    onCreated(id);
  };

  const addTag = () => {
    const t = tagDraft.trim();
    if (!t || !projectId) return;
    const existing = tags.find(
      (tag) => tag.name.toLowerCase() === t.toLowerCase(),
    );
    const id = existing?.id ?? createTag(projectId, t);
    if (!tagIds.includes(id)) setTagIds([...tagIds, id]);
    setTagDraft("");
  };

  return (
    <QuickPopPresence open={open} left={pos.left} top={pos.top}>
      <div
        ref={setBoxRef}
        role="dialog"
        aria-modal="true"
        aria-label="New Step"
        className={cn(
          "w-[18.5rem] rounded-lg border border-border bg-popover p-3 text-popover-foreground shadow-xl",
          "flex max-h-[calc(100vh-32px)] flex-col overflow-hidden",
        )}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            onClose();
          }
        }}
      >
        <p className="mb-2 shrink-0 text-sm font-semibold tracking-tight">New Step</p>
        <div className="flex min-h-0 flex-1 flex-col gap-2">
          <div className="shrink-0 space-y-2">
            {showSystemPicker ? (
              <ColorChoiceSelect
                label="System"
                items={systemItems}
                value={projectId}
                onChange={onProjectChange}
                empty="No Systems"
              />
            ) : null}
            <ColorChoiceSelect
              label="Process"
              items={processItems}
              value={groupId}
              onChange={setGroupId}
              empty="No Processes in this System"
            />
            <div className="space-y-1">
              <Label htmlFor="quick-build-step-name">Name</Label>
              <Input
                id="quick-build-step-name"
                ref={nameRef}
                size="sm"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Step name"
                autoComplete="off"
                autoCorrect="on"
                autoCapitalize="sentences"
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    add();
                  }
                }}
              />
            </div>
          </div>

          <div
            className="quick-build-more min-h-0 shrink"
            data-open={more ? "true" : "false"}
          >
            <div
              className="quick-build-more-inner overflow-y-auto overscroll-contain"
              inert={!more}
            >
              <div className="space-y-2 pt-1">
                <Field label="Description">
                  <Textarea
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Optional description"
                    rows={3}
                    className="min-h-[4.5rem] resize-none text-xs"
                  />
                </Field>
                <Field label="Due date">
                  <DateField
                    value={dueDate}
                    onChange={(v) => setDueDate(v)}
                  />
                </Field>
                <div className="space-y-1.5">
                  <Label>Status</Label>
                  <Select
                    value={status}
                    onValueChange={(v) => setStatus(v as TaskStatus)}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="active">Active</SelectItem>
                      <SelectItem value="completed">Completed</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Tags</Label>
                  <div className="flex flex-wrap gap-1">
                    {tags.map((tag) => {
                      const on = tagIds.includes(tag.id);
                      return (
                        <button
                          key={tag.id}
                          type="button"
                          onClick={() =>
                            setTagIds(
                              on
                                ? tagIds.filter((id) => id !== tag.id)
                                : [...tagIds, tag.id],
                            )
                          }
                          className={cn(
                            "rounded-full border px-2 py-0.5 text-[11px] transition-opacity",
                            on ? "opacity-100" : "opacity-45 hover:opacity-80",
                          )}
                          style={{
                            borderColor: `${tag.color}55`,
                            backgroundColor: on
                              ? `${tag.color}22`
                              : "transparent",
                            color: tag.color,
                          }}
                        >
                          {tag.name}
                        </button>
                      );
                    })}
                  </div>
                  <form
                    className="flex gap-1.5"
                    onSubmit={(e) => {
                      e.preventDefault();
                      addTag();
                    }}
                  >
                    <Input
                      size="sm"
                      value={tagDraft}
                      onChange={(e) => setTagDraft(e.target.value)}
                      placeholder="Add tag…"
                    />
                    <Button type="submit" size="icon-xs" variant="secondary">
                      <Plus className="h-3.5 w-3.5" />
                    </Button>
                  </form>
                </div>
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center justify-between gap-2 pt-1">
            <Button
              type="button"
              size="xs"
              variant="ghost"
              className="text-muted-foreground"
              aria-expanded={more}
              onClick={() => setMore((v) => !v)}
            >
              {more ? "Fewer details" : "More details"}
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!canAdd}
              onClick={add}
            >
              Add
            </Button>
          </div>
        </div>
      </div>
    </QuickPopPresence>
  );
}
