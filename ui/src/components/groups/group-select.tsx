import { useMemo, useState } from "react";
import { Check, ChevronDown, Settings2 } from "lucide-react";
import {
  useLayerGroups,
  useOnLayerProjects,
} from "@/lib/selectors";
import { flattenGroupTree } from "@/lib/group-tree";
import { groupColor, projectColor } from "@/lib/types";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { SectionCount, SectionHeader } from "@/components/ui/section-header";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { GroupsEditorDialog } from "@/components/edit-panels-dialog";
import { ColorDot } from "@/components/ui/color-dot";
import { MiddleTruncate } from "@/components/ui/middle-truncate";

interface GroupSelectProps {
  projectId: string;
  value: string;
  onChange: (groupId: string) => void;
  className?: string;
}

export function GroupSelect({
  projectId,
  value,
  onChange,
  className,
}: GroupSelectProps) {
  const layerProjects = useOnLayerProjects();
  const layerFolders = useStore((s) => s.layerFolders ?? []);
  const groups = useLayerGroups();
  const tasks = useStore((s) => s.tasks);
  const sections = useMemo(() => {
    const showLabels = layerProjects.length > 1;
    return layerProjects
      .map((p) => ({
        project: p,
        label: showLabels ? p.name : "",
        flat: flattenGroupTree(groups, p.id),
      }))
      .filter((s) => s.flat.length > 0);
  }, [layerProjects, groups]);

  const [open, setOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const current = groups.find((g) => g.id === value) ?? groups[0];
  const editProjectId = current?.projectId ?? projectId;

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            className={cn(
              "flex h-9 w-full items-center justify-between gap-2 rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring/50",
              className,
            )}
          >
            <span className="flex min-w-0 items-center gap-2">
              {current && (
                <ColorDot color={groupColor(current.id, groups)} />
              )}
              <MiddleTruncate className="min-w-0">
                {current?.name ?? "Select process"}
              </MiddleTruncate>
              {current ? (
                <SectionCount
                  count={tasks.filter((t) => t.groupId === current.id).length}
                />
              ) : null}
            </span>
            <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-[var(--radix-popover-trigger-width)] min-w-[12rem] p-1" align="start">
          <div className="max-h-56 overflow-y-auto py-0.5">
            {sections.map((sec) => (
              <div key={sec.project.id}>
                {sec.label ? (
                  <SectionHeader
                    name={sec.label}
                    count={sec.flat.length}
                    systemColor={projectColor(sec.project, layerFolders)}
                    className="px-2 py-1"
                    nameClassName="text-[10px] font-medium"
                  />
                ) : null}
                {sec.flat.map((g) => {
                  const selected = g.id === value;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => {
                        onChange(g.id);
                        setOpen(false);
                      }}
                      className={cn(
                        "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-secondary",
                        selected && "bg-secondary/70",
                      )}
                      style={{ paddingLeft: 8 + g.depth * 12 }}
                    >
                      <ColorDot color={groupColor(g.id, groups)} />
                      <MiddleTruncate className="min-w-0">{g.name}</MiddleTruncate>
                      <SectionCount
                        count={tasks.filter((t) => t.groupId === g.id).length}
                      />
                      <span className="flex-1" />
                      {selected && (
                        <Check className="h-3.5 w-3.5 shrink-0 text-primary" />
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
          <div className="mt-1 border-t border-border pt-1">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setEditOpen(true);
              }}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              <Settings2 className="h-3.5 w-3.5" />
              Edit processes
            </button>
          </div>
        </PopoverContent>
      </Popover>
      <GroupsEditorDialog
        projectId={editProjectId}
        open={editOpen}
        onOpenChange={setEditOpen}
      />
    </>
  );
}
