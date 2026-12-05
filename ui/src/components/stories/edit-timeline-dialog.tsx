import { useEffect, useRef } from "react";
import { BookOpen, CalendarRange } from "lucide-react";
import { EventsEditor } from "@/components/stories/events-editor";
import { IndexEntriesEditor } from "@/components/stories/index-entries-editor";
import { Button } from "@/components/ui/button";
import { ColumnHeader } from "@/components/ui/column-header";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useStore } from "@/lib/store";

export function EditTimelineDialog({
  storyId,
  open,
  onOpenChange,
}: {
  storyId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          "flex max-h-[min(90vh,52rem)] w-[calc(100%-1.5rem)] max-w-5xl flex-col gap-3 p-4 sm:p-5",
        )}
      >
        <DialogHeader className="pr-6">
          <DialogTitle>Edit timeline</DialogTitle>
          <DialogDescription>
            Events and index entries side by side — scaffold the story from one
            place.
          </DialogDescription>
        </DialogHeader>

        <div className="grid min-h-0 flex-1 gap-3 overflow-hidden md:grid-cols-2">
          <section className="flex min-h-0 min-w-0 flex-col rounded-xl border border-border bg-background/40 p-2.5 sm:p-3">
            <ColumnHeader
              icon={CalendarRange}
              title="Events"
              hint="Name + Enter. Set year / month / day on the timeline — that’s the sort."
            />
            <div className="min-h-0 flex-1 overflow-y-auto pr-0.5">
              <EventsEditor storyId={storyId} compact />
            </div>
          </section>

          <section className="flex min-h-0 min-w-0 flex-col rounded-xl border border-border bg-background/40 p-2.5 sm:p-3">
            <ColumnHeader
              icon={BookOpen}
              title="Index"
              hint="Name + type + Enter. Typing an entry’s name in an event links it."
            />
            <div className="min-h-0 flex-1 overflow-y-auto pr-0.5">
              <IndexEntriesEditor storyId={storyId} compact />
            </div>
          </section>
        </div>

        <div className="flex shrink-0 justify-end border-t border-border pt-2">
          <Button type="button" size="sm" onClick={() => onOpenChange(false)}>
            Done
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Escape toggles Edit timeline on the Timeline tab. */
export function useEditTimelineHotkey() {
  const storyId = useStore((s) => s.activeStoryId);
  const view = useStore((s) => s.storiesView);
  const open = useStore((s) => s.editTimelineOpen);
  const openEdit = useStore((s) => s.openEditTimeline);
  const closeEdit = useStore((s) => s.closeEditTimeline);
  const openRef = useRef(open);
  openRef.current = open;
  const blockUntilKeyup = useRef(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;

      if (blockUntilKeyup.current) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }

      if (openRef.current) {
        e.preventDefault();
        e.stopPropagation();
        blockUntilKeyup.current = true;
        closeEdit();
        return;
      }

      if (!storyId || view !== "timeline") return;

      const t = e.target as HTMLElement | null;
      if (
        t &&
        (t.tagName === "INPUT" ||
          t.tagName === "TEXTAREA" ||
          t.tagName === "SELECT" ||
          t.isContentEditable)
      ) {
        return;
      }

      e.preventDefault();
      e.stopPropagation();
      openEdit();
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === "Escape") blockUntilKeyup.current = false;
    };

    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
    };
  }, [storyId, view, openEdit, closeEdit]);
}

export function SharedEditTimelineDialog() {
  const storyId = useStore((s) => s.activeStoryId);
  const open = useStore((s) => s.editTimelineOpen);
  const setOpen = useStore((s) => s.setEditTimelineOpen);
  if (!storyId) return null;
  return (
    <EditTimelineDialog
      storyId={storyId}
      open={open}
      onOpenChange={setOpen}
    />
  );
}
