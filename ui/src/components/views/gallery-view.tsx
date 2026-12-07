import { ImageIcon } from "lucide-react";
import { useStore } from "@/lib/store";
import { useLayerTasks } from "@/lib/selectors";
import { formatDate, safeImageSrc } from "@/lib/utils";
import { MiddleTruncate } from "@/components/ui/middle-truncate";

export function GalleryView() {
  const projectId = useStore((s) => s.activeProjectId);
  const tasks = useLayerTasks();
  const selectTask = useStore((s) => s.selectTask);
  const setView = useStore((s) => s.setView);

  const images = tasks.filter(
    (t) => safeImageSrc(t.completionImage) && t.status === "completed",
  );

  if (!projectId) {
    return (
      <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
        Select a project
      </div>
    );
  }

  if (images.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
        <ImageIcon className="h-8 w-8 text-muted-foreground/40" />
        <div>
          <p className="font-medium">No completion images yet</p>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">
            When you complete a task, open its details and attach an image.
            Those photos land here as a simple gallery.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto p-3 sm:p-4">
      <p className="mb-3 text-xs text-muted-foreground">
        {images.length} image{images.length === 1 ? "" : "s"} from completed
        tasks
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {images.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              selectTask(t.id);
              setView("list");
            }}
            className="group overflow-hidden rounded-xl border border-border bg-card text-left transition-colors hover:border-[var(--app-border-strong)]"
          >
            <div className="aspect-[4/3] overflow-hidden bg-secondary">
              <img
                src={safeImageSrc(t.completionImage)!}
                alt={t.name}
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
              />
            </div>
            <div className="p-3">
              <MiddleTruncate className="text-sm font-medium">{t.name}</MiddleTruncate>
              <p className="text-[11px] text-muted-foreground">
                Completed {formatDate(t.completedAt)}
              </p>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
