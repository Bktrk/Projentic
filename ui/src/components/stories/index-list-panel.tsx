import { useMemo, type ReactNode } from "react";
import { useStore } from "@/lib/store";
import { groupIndexByKind, indexForStory } from "@/lib/story-data";
import { GroupHeader } from "@/components/ui/group-header";
import { ListRow, ListRowTitle } from "@/components/ui/list-row";
import { SidePanel } from "@/components/ui/side-panel";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

export function IndexGroupedList({
  storyId,
  onOpen,
  clickOpens,
}: {
  storyId: string;
  onOpen: (id: string) => void;
  clickOpens: boolean;
}) {
  const all = useStore((s) => s.storyIndexEntries);
  const selectedId = useStore((s) => s.selectedIndexId);
  const selectIndexEntry = useStore((s) => s.selectIndexEntry);
  const entries = useMemo(() => indexForStory(all, storyId), [all, storyId]);
  const groups = useMemo(() => groupIndexByKind(entries), [entries]);

  if (entries.length === 0) {
    return (
      <p className="px-2 py-6 text-center text-xs text-muted-foreground">
        No index entries yet. Press Esc to edit the timeline.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {groups.map((g) =>
        g.items.length === 0 ? null : (
          <div key={g.id}>
            <GroupHeader
              name={g.label}
              color={
                g.id === "place"
                  ? "#2a9db8"
                  : g.id === "creature"
                    ? "#4caf7a"
                    : "#c47b4a"
              }
              count={g.items.length}
              className="mb-1"
            />
            <ul className="space-y-1">
              {g.items.map((entry) => {
                const tip = entry.description.trim();
                const row = (
                  <ListRow
                    selected={selectedId === entry.id}
                    onClick={() => {
                      if (clickOpens) onOpen(entry.id);
                      else selectIndexEntry(entry.id);
                    }}
                    onDoubleClick={(e) => {
                      e.preventDefault();
                      onOpen(entry.id);
                    }}
                    className="rounded-lg px-2 py-1.5"
                  >
                    <ListRowTitle className="flex-1">{entry.name}</ListRowTitle>
                  </ListRow>
                );
                if (!tip) return <li key={entry.id}>{row}</li>;
                return (
                  <li key={entry.id}>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <div>{row}</div>
                      </TooltipTrigger>
                      <TooltipContent
                        side="left"
                        className="max-w-64 text-left leading-snug"
                      >
                        {tip}
                      </TooltipContent>
                    </Tooltip>
                  </li>
                );
              })}
            </ul>
          </div>
        ),
      )}
    </div>
  );
}

export function IndexListPanel({
  storyId,
  hint,
  onCollapse,
  onOpen,
  clickOpens,
  footer,
}: {
  storyId: string;
  hint: string;
  onCollapse?: () => void;
  onOpen: (id: string) => void;
  clickOpens: boolean;
  footer?: ReactNode;
}) {
  return (
    <SidePanel
      title="Index"
      hint={hint}
      onCollapse={onCollapse}
      collapseLabel="Collapse index"
      footer={footer}
    >
      <IndexGroupedList
        storyId={storyId}
        onOpen={onOpen}
        clickOpens={clickOpens}
      />
    </SidePanel>
  );
}
