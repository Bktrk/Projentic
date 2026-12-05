import { useState } from "react";
import { MoreHorizontal, Pencil, Trash2, Palette } from "lucide-react";
import { useStore } from "@/lib/store";
import { rollGroupColor, groupColor } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export function GroupMenu({
  groupId,
  name,
  color,
  parentId = null,
  className,
}: {
  groupId: string;
  name: string;
  color?: string | null;
  parentId?: string | null;
  className?: string;
}) {
  const updateGroup = useStore((s) => s.updateGroup);
  const deleteGroup = useStore((s) => s.deleteGroup);
  const [open, setOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [draft, setDraft] = useState(name);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const applyRename = () => {
    const n = draft.trim();
    if (n) updateGroup(groupId, { name: n });
    setRenaming(false);
  };

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) {
          setRenaming(false);
          setConfirmDelete(false);
          setDraft(name);
        }
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          className={cn("h-7 w-7 shrink-0", className)}
          aria-label={`Task group menu for ${name}`}
          onClick={(e) => e.stopPropagation()}
        >
          <MoreHorizontal className="h-3.5 w-3.5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-52 p-1.5"
        onClick={(e) => e.stopPropagation()}
      >
        {renaming ? (
          <div className="space-y-1.5 p-1">
            <Input
              value={draft}
              autoFocus
              className="h-8 text-xs"
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") applyRename();
                if (e.key === "Escape") setRenaming(false);
              }}
            />
            <div className="flex gap-1">
              <Button size="sm" className="h-7 flex-1" onClick={applyRename}>
                Save
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-7"
                onClick={() => setRenaming(false)}
              >
                Cancel
              </Button>
            </div>
          </div>
        ) : confirmDelete ? (
          <div className="space-y-1.5 p-1.5">
            <p className="text-[11px] text-muted-foreground">
              Delete “{name}” and its nested task groups? Tasks move to parent or are
              removed if last group.
            </p>
            <div className="flex gap-1">
              <Button
                size="sm"
                variant="destructive"
                className="h-7 flex-1"
                onClick={() => {
                  deleteGroup(groupId);
                  setOpen(false);
                }}
              >
                Delete
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-7"
                onClick={() => setConfirmDelete(false)}
              >
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col">
            <button
              type="button"
              className="flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-secondary"
              onClick={() => {
                setDraft(name);
                setRenaming(true);
              }}
            >
              <Pencil className="h-3.5 w-3.5 text-muted-foreground" />
              Rename
            </button>
            {!parentId && (
            <button
              type="button"
              className="flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-secondary"
              onClick={() => {
                const all = useStore.getState().groups;
                const me = all.find((g) => g.id === groupId);
                const avoid = all
                  .filter(
                    (g) =>
                      g.id !== groupId &&
                      (!me || g.projectId === me.projectId) &&
                      !g.parentId,
                  )
                  .map((g) => g.color ?? groupColor(g.id));
                updateGroup(groupId, {
                  color: rollGroupColor(
                    color ?? groupColor(groupId),
                    avoid,
                  ),
                });
              }}
            >
              <Palette className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="flex-1">Roll color</span>
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ background: groupColor(groupId, color) }}
              />
            </button>
            )}
            <button
              type="button"
              className="flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-destructive hover:bg-secondary"
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete group
            </button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
