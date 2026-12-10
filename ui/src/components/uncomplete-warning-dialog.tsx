import { useStore } from "@/lib/store";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AlertTriangle } from "lucide-react";

export function UncompleteWarningDialog() {
  const warning = useStore((s) => s.uncompleteWarning);
  const confirm = useStore((s) => s.confirmUncompleteWarning);
  const cancel = useStore((s) => s.cancelUncompleteWarning);

  return (
    <Dialog
      open={!!warning}
      onOpenChange={(o) => {
        if (!o) cancel();
      }}
    >
      <DialogContent
        className="max-w-md"
        onPointerDownOutside={(e) => e.preventDefault()}
      >
        {warning && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-warning" />
                Uncomplete “{warning.taskName}”?
              </DialogTitle>
              <DialogDescription>
                These steps depend on it and are currently{" "}
                <strong>In Progress</strong>. If you continue, they will be
                locked in place (not moved) and hidden on the board until you
                unhide locked cards — and until this dependency is completed
                again.
              </DialogDescription>
            </DialogHeader>
            <ul className="max-h-40 space-y-1.5 overflow-y-auto rounded-lg border border-border bg-secondary/30 p-3 text-sm">
              {warning.dependents.map((d) => (
                <li key={d.id} className="flex justify-between gap-2">
                  <span className="font-medium">{d.name}</span>
                  <span className="text-[11px] uppercase tracking-wide text-muted-foreground">
                    In progress
                  </span>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <Button variant="outline" size="sm" onClick={cancel}>
                Cancel
              </Button>
              <Button size="sm" variant="destructive" onClick={confirm}>
                Confirm move
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
