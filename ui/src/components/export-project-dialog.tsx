import { useState } from "react";
import { FileText } from "lucide-react";
import { saveProjectMarkdown } from "@/lib/save-as";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";

/** Export = shared save with the location picker forced on. */
export async function exportProjectAs(projectId: string): Promise<void> {
  const result = await saveProjectMarkdown(projectId, { pickLocation: true });
  if (result.saved) {
    toast.success("Project exported as markdown");
  }
}

export function ExportProjectDialog({
  open,
  onOpenChange,
  projectId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string | null;
}) {
  const [busy, setBusy] = useState(false);

  const exportMd = async () => {
    if (!projectId || busy) return;
    setBusy(true);
    try {
      await exportProjectAs(projectId);
      onOpenChange(false);
    } catch (err) {
      if (err instanceof Error && err.message.includes("cancelled")) return;
      toast.error(err instanceof Error ? err.message : "Could not export");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Export project</DialogTitle>
          <DialogDescription>
            Save this project as a markdown outline. Same content as Ctrl+S —
            you just pick the file location.
          </DialogDescription>
        </DialogHeader>
        <Button
          variant="outline"
          className="w-full justify-start gap-2"
          disabled={busy || !projectId}
          onClick={() => void exportMd()}
        >
          <FileText className="h-4 w-4 shrink-0" />
          Markdown (.md)
        </Button>
      </DialogContent>
    </Dialog>
  );
}
