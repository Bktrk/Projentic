import { useEffect, useMemo, useState } from "react";
import { PanelRightOpen, Pencil, Upload } from "lucide-react";
import { useStore } from "@/lib/store";
import {
  eventsForStory,
  erasInStory,
  formatEventDate,
  indexForStory,
} from "@/lib/story-data";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { ViewHeader } from "@/components/ui/view-header";
import { BottomSheet } from "@/components/ui/sheet";
import {
  DetailPanel,
  DetailPanelBody,
  DetailPanelHeader,
} from "@/components/ui/detail-panel";
import { IndexListPanel } from "@/components/stories/index-list-panel";
import { IndexDetail } from "@/components/stories/index-detail";
import { LinkedText } from "@/components/stories/linked-text";
import { WorldDateFields } from "@/components/stories/world-date-fields";
import { cn } from "@/lib/utils";
import { openOutlineLocal } from "@/lib/local-files";
import { importFailMessage } from "@/lib/save-io";
import { markWatchedMemoryClean } from "@/lib/watched-file";

export function TimelineView({ storyId }: { storyId: string }) {
  const allEvents = useStore((s) => s.storyEvents);
  const allIndex = useStore((s) => s.storyIndexEntries);
  const events = useMemo(
    () => eventsForStory(allEvents, storyId),
    [allEvents, storyId],
  );
  const entries = useMemo(
    () => indexForStory(allIndex, storyId),
    [allIndex, storyId],
  );
  const eras = useMemo(
    () => erasInStory(allEvents, storyId),
    [allEvents, storyId],
  );
  const updateStoryEvent = useStore((s) => s.updateStoryEvent);
  const openEditTimeline = useStore((s) => s.openEditTimeline);
  const importSave = useStore((s) => s.importSave);
  const selectedIndexId = useStore((s) => s.selectedIndexId);
  const selectIndexEntry = useStore((s) => s.selectIndexEntry);
  const selectedEventId = useStore((s) => s.selectedEventId);
  const selectStoryEvent = useStore((s) => s.selectStoryEvent);
  const [panelOpen, setPanelOpen] = useState(true);
  const [detailOpen, setDetailOpen] = useState(false);

  const selectedEvent = events.find((e) => e.id === selectedEventId) ?? null;
  const showDetail = detailOpen && !!selectedIndexId;

  const openDetail = (id: string) => {
    selectIndexEntry(id);
    setDetailOpen(true);
  };

  const closeDetail = () => setDetailOpen(false);

  useEffect(() => {
    if (!selectedEventId) return;
    const node = document.querySelector(`[data-event-id="${selectedEventId}"]`);
    node?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [selectedEventId]);

  const pickAndImportStory = async () => {
    const result = await openOutlineLocal();
    if (!result.ok) {
      const msg = importFailMessage(result.reason);
      if (msg) window.alert(msg);
      return;
    }
    try {
      importSave(result.data, { intoStoryId: storyId });
      markWatchedMemoryClean();
    } catch (err) {
      window.alert(
        err instanceof Error
          ? err.message
          : "Could not import story. Check the file format.",
      );
    }
  };

  const detail = showDetail ? (
    <DetailPanel>
      <DetailPanelHeader title="Entry" onClose={closeDetail} />
      <DetailPanelBody>
        <IndexDetail entryId={selectedIndexId!} />
      </DetailPanelBody>
    </DetailPanel>
  ) : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <ViewHeader subtitle="Sorted by year, then month, then day. Era is just a name.">
        <Button
          size="sm"
          variant="ghost"
          className="h-7 gap-1.5"
          onClick={() => void pickAndImportStory()}
          title="Import events and index from a story file"
        >
          <Upload className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Import</span>
        </Button>
        <Button size="sm" variant="secondary" className="h-7 gap-1.5" onClick={() => openEditTimeline()}>
          <Pencil className="h-3.5 w-3.5" />
          Edit timeline
        </Button>
        {!panelOpen && (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setPanelOpen(true)}
          >
            <PanelRightOpen className="h-4 w-4" />
            Index
          </Button>
        )}
      </ViewHeader>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-y-contain p-4 sm:p-6">
          {events.length === 0 ? (
            <EmptyState
              title="No events"
              description="Press Esc or Edit timeline to add events and index entries."
            >
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Button onClick={() => openEditTimeline()}>
                  <Pencil className="h-4 w-4" />
                  Edit timeline
                </Button>
                <Button
                  variant="outline"
                  onClick={() => void pickAndImportStory()}
                >
                  <Upload className="h-4 w-4" />
                  Import
                </Button>
              </div>
            </EmptyState>
          ) : (
            <ol className="relative mx-auto max-w-2xl space-y-0 border-l border-border pl-6">
              {events.map((ev) => {
                const active = selectedEventId === ev.id;
                return (
                  <li key={ev.id} className="relative pb-6 last:pb-0">
                    <span
                      className={cn(
                        "absolute -left-[1.55rem] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-background",
                        active ? "bg-primary" : "bg-muted-foreground/50",
                      )}
                    />
                    <div
                      data-event-id={ev.id}
                      role="button"
                      tabIndex={0}
                      onClick={() =>
                        selectStoryEvent(active ? null : ev.id)
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          selectStoryEvent(active ? null : ev.id);
                        }
                      }}
                      className={cn(
                        "w-full cursor-pointer rounded-xl border px-3 py-2.5 text-left transition-colors",
                        active
                          ? "border-primary/40 bg-primary/10"
                          : "border-border bg-card hover:bg-secondary/40",
                      )}
                    >
                      <p className="text-[11px] tabular text-muted-foreground">
                        {formatEventDate(ev) || "No date"}
                      </p>
                      <p className="text-sm font-medium tracking-tight">
                        {ev.name}
                      </p>
                      {ev.description.trim() ? (
                        <p className="mt-1 line-clamp-3 text-xs text-muted-foreground">
                          {ev.description}
                        </p>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}

          {selectedEvent && (
            <div className="mx-auto mt-6 max-w-2xl space-y-3 rounded-xl border border-border bg-card p-3 sm:p-4">
              <p className="text-sm font-semibold tracking-tight">
                {selectedEvent.name}
              </p>
              <WorldDateFields
                event={selectedEvent}
                eras={eras}
                onChange={(partial) =>
                  updateStoryEvent(selectedEvent.id, partial)
                }
              />
              <Field
                label="Description"
                hint="Type an index name and it links automatically."
              >
                <Textarea
                  rows={4}
                  value={selectedEvent.description}
                  onChange={(e) =>
                    updateStoryEvent(selectedEvent.id, {
                      description: e.target.value,
                    })
                  }
                  placeholder="What happens? Name the places, creatures, and objects."
                />
              </Field>
              {selectedEvent.description.trim() ? (
                <p className="text-xs leading-relaxed text-muted-foreground">
                  <LinkedText
                    text={selectedEvent.description}
                    entries={entries}
                    onOpen={openDetail}
                  />
                </p>
              ) : null}
            </div>
          )}
        </div>

        {panelOpen && !showDetail && (
          <IndexListPanel
            storyId={storyId}
            hint="Hover for description · double-click for full info"
            onCollapse={() => setPanelOpen(false)}
            onOpen={openDetail}
            clickOpens={false}
          />
        )}
        {panelOpen && showDetail && (
          <div className="hidden min-h-0 md:flex">{detail}</div>
        )}
      </div>

      {showDetail && (
        <BottomSheet label="Entry" onClose={closeDetail}>
          {detail}
        </BottomSheet>
      )}
    </div>
  );
}
