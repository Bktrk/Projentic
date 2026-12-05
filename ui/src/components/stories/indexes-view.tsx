import { useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ViewHeader } from "@/components/ui/view-header";
import { BottomSheet } from "@/components/ui/sheet";
import {
  DetailPanel,
  DetailPanelBody,
  DetailPanelHeader,
} from "@/components/ui/detail-panel";
import { IndexGroupedList } from "@/components/stories/index-list-panel";
import { IndexDetail } from "@/components/stories/index-detail";

export function IndexesView({ storyId }: { storyId: string }) {
  const selectedIndexId = useStore((s) => s.selectedIndexId);
  const selectIndexEntry = useStore((s) => s.selectIndexEntry);
  const all = useStore((s) => s.storyIndexEntries);
  const entries = useMemo(
    () => (all ?? []).filter((e) => e.storyId === storyId),
    [all, storyId],
  );
  const openEditTimeline = useStore((s) => s.openEditTimeline);
  const [panelOpen, setPanelOpen] = useState(true);

  const open = (id: string) => {
    selectIndexEntry(id);
    setPanelOpen(true);
  };

  const close = () => {
    setPanelOpen(false);
    selectIndexEntry(null);
  };

  const detail = selectedIndexId ? (
    <DetailPanel>
      <DetailPanelHeader title="Entry" onClose={close} />
      <DetailPanelBody>
        <IndexDetail entryId={selectedIndexId} />
      </DetailPanelBody>
    </DetailPanel>
  ) : (
    <DetailPanel>
      <DetailPanelHeader title="Entry" />
      <DetailPanelBody>
        <p className="py-8 text-center text-sm text-muted-foreground">
          Select an entry to edit its full info.
        </p>
      </DetailPanelBody>
    </DetailPanel>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <ViewHeader subtitle="Places, creatures, and important objects.">
        <Button size="sm" variant="outline" onClick={() => openEditTimeline()}>
          Edit timeline
        </Button>
      </ViewHeader>

      {entries.length === 0 ? (
        <EmptyState
          title="No index entries"
          description="Add places, creatures, or objects from Edit timeline."
        >
          <Button onClick={() => openEditTimeline()}>Edit timeline</Button>
        </EmptyState>
      ) : (
        <div className="flex min-h-0 flex-1 overflow-hidden">
          <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-y-contain px-2 py-2 sm:px-3">
            <IndexGroupedList
              storyId={storyId}
              onOpen={open}
              clickOpens
            />
          </div>
          {panelOpen && (
            <div className="hidden min-h-0 md:flex">{detail}</div>
          )}
        </div>
      )}

      {panelOpen && selectedIndexId && (
        <BottomSheet label="Entry" onClose={close}>
          {detail}
        </BottomSheet>
      )}
    </div>
  );
}
