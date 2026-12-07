import { useEffect, useState } from "react";
import { Check, ChevronDown, Loader2, Plus, X } from "lucide-react";
import { ChatMarkdown } from "@/components/chat-markdown";
import { Button, IconButton } from "@/components/ui/button";
import { PROJECT_MODE_OPTIONS, Segmented } from "@/components/ui/segmented";
import { DetailPanelBody, DetailPanelHeader } from "@/components/ui/detail-panel";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { deriveBotStatus, latestBotEntry, relativeTime, type BotStatus } from "@/lib/agent-chat";
import {
  agentSendJob,
  errorText,
  useAgentConnection,
  useSelectedBot,
  type AgentConnectionInfo,
  type ChatEntry,
} from "@/lib/agent-connection";
import { SESSION_START, buildJobInstruction, newJobId, pickSessionChecklist } from "@/lib/agent-job";
import { useBotDrag } from "@/lib/bot-drag-store";
import type { SendAs } from "@/lib/agent-mode";
import { currentSendContext, useSendAs } from "@/lib/agent-send-mode";
import { useBotsDock } from "@/lib/bots-dock";
import { buildProcessRequestsInstruction, openReports } from "@/lib/reports";
import { reportsMarkSent, reportsRead, useOpenReportCount, useReports } from "@/lib/reports-store";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { AgentChecklistCreator } from "./agent-checklist-creator";
import { ChatDialog } from "./agent-chat-dialogs";
import { ConnectBotForm } from "./connect-bot-form";

const NO_ENTRIES: ChatEntry[] = [];

const STATUS_STYLE: Record<BotStatus, { dot: string; text: string }> = {
  idle: { dot: "bg-muted-foreground/50", text: "text-muted-foreground" },
  waiting: { dot: "bg-amber-500", text: "text-amber-500" },
  replied: { dot: "bg-emerald-500", text: "text-emerald-500" },
  error: { dot: "bg-destructive", text: "text-destructive" },
};

function useBotStatus(id: string): BotStatus {
  const entries = useAgentConnection((s) => s.chats[id]) ?? NO_ENTRIES;
  const sendError = useAgentConnection((s) => s.sendErrors[id]);
  return deriveBotStatus(entries, sendError);
}

function StatusLabel({ status }: { status: BotStatus }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs", STATUS_STYLE[status].text)}>
      <span className={cn("h-1.5 w-1.5 rounded-full", STATUS_STYLE[status].dot)} aria-hidden />
      {status}
    </span>
  );
}

function BotRow({
  bot,
  selected,
  onPick,
  draggable = true,
}: {
  bot: AgentConnectionInfo;
  selected: boolean;
  onPick: () => void;
  draggable?: boolean;
}) {
  const disconnect = useAgentConnection((s) => s.disconnect);
  const status = useBotStatus(bot.id);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = async () => {
    try {
      await disconnect(bot.id);
    } catch (e) {
      setError(errorText(e));
      setConfirming(false);
    }
  };

  if (confirming) {
    return (
      <div className="flex items-center gap-2 rounded-md bg-secondary px-2.5 py-1.5 text-xs">
        <span className="min-w-0 flex-1 truncate">Disconnect {bot.name}?</span>
        <Button type="button" size="xs" variant="destructive" onClick={() => void remove()}>
          Disconnect
        </Button>
        <Button type="button" size="xs" variant="ghost" onClick={() => setConfirming(false)}>
          Cancel
        </Button>
      </div>
    );
  }

  return (
    <div>
      <div
        className={cn(
          "group flex items-center gap-1 rounded-md transition-colors hover:bg-secondary",
          selected && "bg-secondary",
        )}
      >
        <button
          type="button"
          onClick={onPick}
          onPointerDown={draggable ? (e) => dragBot(e, bot.id) : undefined}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-2.5 py-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
        >
          <span className="flex w-4 shrink-0 justify-center">
            {selected ? <Check className="h-3.5 w-3.5" /> : null}
          </span>
          <span className="min-w-0 flex-1 truncate text-sm">{bot.name}</span>
          <StatusLabel status={status} />
        </button>
        <IconButton
          type="button"
          size="icon-xs"
          title={`Disconnect ${bot.name}`}
          aria-label={`Disconnect ${bot.name}`}
          className="mr-1 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
          onClick={() => setConfirming(true)}
        >
          <X />
        </IconButton>
      </div>
      {error ? (
        <p role="alert" className="px-2.5 pt-1 text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Every connected bot (select one) plus the connect-bot entry. */
export function BotList({
  bots,
  selectedId,
  onPick,
  onConnect,
  draggable = true,
  className,
}: {
  bots: AgentConnectionInfo[];
  selectedId: string;
  onPick: (bot: AgentConnectionInfo) => void;
  onConnect: () => void;
  draggable?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("space-y-0.5 p-1.5", className)}>
      {bots.map((bot) => (
        <BotRow
          key={bot.id}
          bot={bot}
          selected={bot.id === selectedId}
          draggable={draggable}
          onPick={() => onPick(bot)}
        />
      ))}
      <button
        type="button"
        onClick={onConnect}
        className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
      >
        <Plus className="h-3.5 w-3.5" />
        connect bot
      </button>
    </div>
  );
}

/** Selected bot as a card; unfolds into the list of connected bots. */
function BotPicker({ bots, selected, onConnect }: { bots: AgentConnectionInfo[]; selected: AgentConnectionInfo; onConnect: () => void }) {
  const select = useAgentConnection((s) => s.select);
  const [open, setOpen] = useState(false);
  const status = useBotStatus(selected.id);

  return (
    <section aria-label="Connected bots" className="rounded-xl border border-border bg-card">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        onPointerDown={(e) => dragBot(e, selected.id)}
        className="flex w-full items-start gap-2 rounded-xl px-3 py-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{selected.name}</span>
          <span className="mt-0.5 block truncate text-xs text-muted-foreground">no job</span>
          <span className="mt-1.5 block">
            <StatusLabel status={status} />
          </span>
        </span>
        <ChevronDown
          className={cn(
            "mt-0.5 h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 ease-out",
            open && "rotate-180",
          )}
        />
      </button>
      <div
        className={cn(
          "grid transition-[grid-template-rows,opacity] duration-200 ease-out",
          open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
        )}
        aria-hidden={!open}
        inert={!open}
      >
        <div className="min-h-0 overflow-hidden">
          <BotList
            bots={bots}
            selectedId={selected.id}
            className="border-t border-border"
            onPick={(bot) => {
              select(bot.id);
              setOpen(false);
            }}
            onConnect={onConnect}
          />
        </div>
      </div>
    </section>
  );
}

function LatestMessage({ bot, onOpen }: { bot: AgentConnectionInfo; onOpen: () => void }) {
  const entries = useAgentConnection((s) => s.chats[bot.id]) ?? NO_ENTRIES;
  const latest = latestBotEntry(entries);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen();
        }
      }}
      aria-label={`Open chat with ${bot.name}`}
      className="block w-full cursor-pointer rounded-xl border border-border bg-card px-3 py-2.5 text-left transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
    >
      <span className="flex items-baseline justify-between gap-2">
        <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
          Latest message
        </span>
        {latest ? (
          <span className="shrink-0 text-[10px] text-muted-foreground">{relativeTime(latest.at, now)}</span>
        ) : null}
      </span>
      {latest ? (
        <ChatMarkdown
          content={latest.text}
          className="mt-1 line-clamp-4 break-words text-inherit [&>:last-child]:mb-0"
        />
      ) : (
        <span className="mt-1 block text-sm text-muted-foreground">No replies yet.</span>
      )}
    </div>
  );
}

export function ConnectBotDialog({
  open,
  onOpenChange,
  defaultName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultName: string;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Connect bot</DialogTitle>
          <DialogDescription>
            Copy the webhook URL and sender key from the routine panel in Grok Bot.
          </DialogDescription>
        </DialogHeader>
        <ConnectBotForm defaultName={defaultName} onConnected={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

const SEND_AS = [{ value: "project", label: "Project" }, ...PROJECT_MODE_OPTIONS] as const;

/** Per-send override (not saved). Project mode is set at create time and in Settings. */
function ModeControls() {
  const sendAs = useSendAs((s) => s.sendAs);
  const setSendAs = useSendAs((s) => s.setSendAs);
  return <Segmented<SendAs> label="Send as" layout="stacked" value={sendAs} options={SEND_AS} onChange={setSendAs} />;
}

/** Start dragging a bot card; a press that never moves stays a normal click. */
const dragBot = (e: React.PointerEvent<HTMLElement>, botId: string) => {
  if (e.button !== 0) return;
  useBotDrag.getState().begin(botId, { x: e.clientX, y: e.clientY }, e.currentTarget.getBoundingClientRect());
};

/** Send as, Send job and its result line for one bot. Shared by the docked panel and the full page. */
export function JobControls({ bot }: { bot: AgentConnectionInfo }) {
  const [sending, setSending] = useState(false);
  const [jobNote, setJobNote] = useState<{ botId: string; ok: boolean; text: string } | null>(null);
  const selectedTaskIds = useStore((s) => s.selectedTaskIds);
  const customChecklists = useStore((s) => s.customChecklists);
  const activeProjectId = useStore((s) => s.activeProjectId);
  const checklist = pickSessionChecklist(
    customChecklists ?? [],
    activeProjectId ?? "",
    selectedTaskIds,
    SESSION_START,
  );
  const canSend = selectedTaskIds.length > 0 || !!checklist;
  const openCount = useOpenReportCount();

  const sendJob = async () => {
    if (sending) return;
    const note = (ok: boolean, text: string) => setJobNote({ botId: bot.id, ok, text });
    const { tasks: all, projects } = useStore.getState();
    const project = projects.find((p) => p.id === activeProjectId);
    if (!project?.sourcePath) return note(false, "This project has no md file yet, so there is nothing for the bot to read.");
    const byId = new Map(all.map((t) => [t.id, t]));
    const picked = selectedTaskIds.map((id) => byId.get(id)).filter((t) => !!t);
    if (picked.some((t) => t.projectId !== project.id))
      return note(false, "The selection spans more than one project. Select tasks from the active project.");
    const items = checklist ? checklist.taskIds.map((id) => byId.get(id)).filter((t) => !!t) : [];
    const jobId = newJobId();
    setSending(true);
    try {
      await agentSendJob({
        id: bot.id,
        jobId,
        project: project.sourcePath,
        mode: currentSendContext().mode,
        instruction: buildJobInstruction({
          mdPath: project.sourcePath,
          tasks: picked,
          checklist: checklist ? { id: checklist.id, name: checklist.name, items } : null,
        }),
      });
      note(true, `Job ${jobId} sent to ${bot.name}.`);
      useBotsDock.getState().closePopup();
    } catch (e) {
      note(false, errorText(e));
    } finally {
      setSending(false);
    }
  };

  /** Sends the open reports to the bot, then marks exactly those `sent`. Nothing is sent when none are open. */
  const processRequests = async () => {
    if (sending) return;
    const note = (ok: boolean, text: string) => setJobNote({ botId: bot.id, ok, text });
    const { projects } = useStore.getState();
    const project = projects.find((p) => p.id === activeProjectId);
    if (!project?.sourcePath) return note(false, "This project has no md file yet, so there are no reports to process.");
    setSending(true);
    try {
      const view = await reportsRead(project.sourcePath);
      const open = openReports(view.reports);
      if (open.length === 0) return note(true, "No open requests to process.");
      await agentSendJob({
        id: bot.id,
        jobId: newJobId(),
        project: project.sourcePath,
        mode: currentSendContext().mode,
        instruction: buildProcessRequestsInstruction({
          mdPath: project.sourcePath,
          reportsPath: view.path,
          projectName: project.name,
          reports: open,
        }),
      });
      await reportsMarkSent(project.sourcePath, open.map((r) => r.id)).catch(() => undefined);
      void useReports.getState().refresh();
      note(true, `${open.length} ${open.length === 1 ? "request" : "requests"} sent to ${bot.name}.`);
      useBotsDock.getState().closePopup();
    } catch (e) {
      note(false, errorText(e));
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <ModeControls />
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          className="flex-1"
          disabled={!canSend || sending}
          onClick={() => void sendJob()}
        >
          {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Send job
        </Button>
        <Button
          type="button"
          variant="outline"
          className="flex-1"
          disabled={sending}
          onClick={() => void processRequests()}
        >
          Process requests{openCount > 0 ? ` (${openCount})` : ""}
        </Button>
      </div>
      {jobNote && jobNote.botId === bot.id ? (
        <p role={jobNote.ok ? "status" : "alert"} className={cn("text-xs", jobNote.ok ? "text-emerald-500" : "text-destructive")}>
          {jobNote.text}
        </p>
      ) : null}
    </>
  );
}

/** Docked bots panel: bot picker, send job, latest message (opens the chat), checklist creator. */
export function BotsPanel({
  onClose,
  onHeaderPointerDown,
}: {
  onClose?: () => void;
  onHeaderPointerDown?: (e: React.PointerEvent<HTMLDivElement>) => void;
} = {}) {
  const connections = useAgentConnection((s) => s.connections);
  const bots = connections ?? [];
  const selected = useSelectedBot();
  const [chatOpen, setChatOpen] = useState(false);
  const [connectOpen, setConnectOpen] = useState(false);

  const header = (
    <div
      onPointerDown={onHeaderPointerDown}
      className={onHeaderPointerDown ? "cursor-grab active:cursor-grabbing" : undefined}
    >
      <DetailPanelHeader title="Bots" onClose={onClose} />
    </div>
  );

  if (!selected) {
    return (
      <>
        {header}
        <DetailPanelBody className="space-y-3">
          {connections ? (
            <>
              <p className="text-xs text-muted-foreground">
                Copy the webhook URL and sender key from the routine panel in Grok Bot.
              </p>
              <ConnectBotForm defaultName="Org" />
            </>
          ) : null}
        </DetailPanelBody>
      </>
    );
  }

  const jobs = (
    <>
      <BotPicker bots={bots} selected={selected} onConnect={() => setConnectOpen(true)} />
      <JobControls bot={selected} />
    </>
  );
  const afterJob = (
    <>
      <LatestMessage bot={selected} onOpen={() => setChatOpen(true)} />
      <AgentChecklistCreator />
    </>
  );

  return (
    <>
      {header}
      <DetailPanelBody className="space-y-3">
        {jobs}
        {afterJob}
      </DetailPanelBody>
      <ChatDialog bot={selected} open={chatOpen} onOpenChange={setChatOpen} />
      <ConnectBotDialog open={connectOpen} onOpenChange={setConnectOpen} defaultName="" />
    </>
  );
}
