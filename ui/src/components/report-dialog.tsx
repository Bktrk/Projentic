import { useEffect, useState } from "react";
import { Flag, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { ChatMarkdown } from "@/components/chat-markdown";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Textarea } from "@/components/ui/textarea";
import { relativeTime } from "@/lib/agent-chat";
import { errorText } from "@/lib/agent-connection";
import { KIND_LABEL, REPORT_KIND_OPTIONS, openReports, type Report, type ReportKind } from "@/lib/reports";
import { reportsAdd, startReportsSync, useReports } from "@/lib/reports-store";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

const TABS = [
  { value: "new", label: "New" },
  { value: "log", label: "Log" },
] as const;

const STATUS_CLASS: Record<Report["status"], string> = {
  open: "text-amber-500",
  sent: "text-sky-500",
  done: "text-emerald-500",
};

function ReportForm({ onSaved }: { onSaved: () => void }) {
  const project = useStore((s) => s.projects.find((p) => p.id === s.activeProjectId));
  const selected = useStore((s) => {
    if (s.selectedTaskIds.length !== 1) return null;
    const task = s.tasks.find((t) => t.id === s.selectedTaskIds[0]);
    return task && task.projectId === s.activeProjectId ? { id: task.id, title: task.name } : null;
  });
  const [kind, setKind] = useState<ReportKind>("bug");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [link, setLink] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sourcePath = project?.sourcePath ?? "";

  const save = async () => {
    if (busy || !project || !title.trim() || !sourcePath) return;
    setBusy(true);
    setError(null);
    try {
      await reportsAdd({
        project: sourcePath,
        projectName: project.name,
        kind,
        title,
        body,
        task: link && selected ? selected : null,
      });
      await useReports.getState().refresh();
      toast.message("Report saved. Nothing was sent to a bot.");
      setTitle("");
      setBody("");
      setLink(false);
      onSaved();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-3">
      <Segmented ariaLabel="Report type" value={kind} options={REPORT_KIND_OPTIONS} onChange={setKind} />
      <Input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Title"
        aria-label="Title"
        autoFocus
      />
      <Textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder="Details (markdown)"
        aria-label="Details"
        rows={6}
      />
      {selected ? (
        <label className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
          <input type="checkbox" checked={link} onChange={(e) => setLink(e.target.checked)} />
          <span className="min-w-0 truncate">Link selected task: {selected.title}</span>
        </label>
      ) : null}
      {!sourcePath ? (
        <p role="alert" className="text-xs text-destructive">
          This project has no md file yet, so there is nowhere to log reports.
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end">
        <Button type="button" disabled={busy || !title.trim() || !sourcePath} onClick={() => void save()}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Save report
        </Button>
      </div>
    </div>
  );
}

function ReportLog() {
  const view = useReports((s) => s.view);
  const reports = [...(view?.reports ?? [])].reverse();
  if (reports.length === 0) return <p className="text-sm text-muted-foreground">No reports logged.</p>;
  return (
    <ul className="grid max-h-[50vh] gap-3 overflow-y-auto pr-1">
      {reports.map((r) => (
        <li key={r.id} className="grid gap-1 rounded-md border border-border p-3">
          <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
            <span className="font-medium uppercase tracking-wide">{KIND_LABEL[r.kind]}</span>
            <span className={cn("font-medium", STATUS_CLASS[r.status])}>{r.status}</span>
            <span className="ml-auto">{relativeTime(r.at, Date.now())}</span>
          </div>
          <p className="text-sm font-medium">{r.title}</p>
          {r.task ? <p className="text-xs text-muted-foreground">Task: {r.task.title}</p> : null}
          {r.body ? <ChatMarkdown content={r.body} className="text-sm" /> : null}
        </li>
      ))}
    </ul>
  );
}

/** Top-bar button + dialog for writing and reading reports. It also keeps the log in sync with the file. */
export function ReportButton() {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<(typeof TABS)[number]["value"]>("new");
  const openCount = useReports((s) => openReports(s.view?.reports ?? []).length);
  useEffect(() => startReportsSync(), []);

  return (
    <>
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={() => setOpen(true)}
        aria-label="Report a bug or request a change"
        title="Report a bug or request a change"
        className="relative"
      >
        <Flag className="h-4 w-4" />
        {openCount > 0 ? (
          <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-amber-500" aria-hidden />
        ) : null}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reports</DialogTitle>
            <DialogDescription>Saved beside the project md. Saving does not send anything to a bot.</DialogDescription>
          </DialogHeader>
          <Segmented ariaLabel="Reports view" value={tab} options={TABS} onChange={setTab} />
          {tab === "new" ? <ReportForm onSaved={() => setTab("log")} /> : <ReportLog />}
        </DialogContent>
      </Dialog>
    </>
  );
}
