import { useEffect, useState } from "react";
import { Check, ChevronDown, Loader2, Plus, SendHorizontal, X } from "lucide-react";
import { Button, IconButton } from "@/components/ui/button";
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
import { buildJobInstruction, newJobId, pickSessionChecklist } from "@/lib/agent-job";
import { effectiveMode, type ProjectMode, type SendAs } from "@/lib/agent-mode";
import { currentSendContext, useSendAs } from "@/lib/agent-send-mode";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { AgentChecklistCreator } from "./agent-checklist-creator";
import { ChatDialog, SendMessageDialog } from "./agent-chat-dialogs";
import { ConnectBotForm } from "./connect-bot-form";

const NO_ENTRIES: ChatEntry[] = [];
/** Checklists created after the page loaded count as "this session". */
const SESSION_START = new Date(performance.timeOrigin).toISOString();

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
}: {
  bot: AgentConnectionInfo;
  selected: boolean;
  onPick: () => void;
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
          <div className="space-y-0.5 border-t border-border p-1.5">
            {bots.map((bot) => (
              <BotRow
                key={bot.id}
                bot={bot}
                selected={bot.id === selected.id}
                onPick={() => {
                  select(bot.id);
                  setOpen(false);
                }}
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
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Open chat with ${bot.name}`}
      className="block w-full rounded-xl border border-border bg-card px-3 py-2.5 text-left transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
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
        <span className="mt-1 line-clamp-4 block whitespace-pre-wrap break-words text-sm">{latest.text}</span>
      ) : (
        <span className="mt-1 block text-sm text-muted-foreground">No replies yet.</span>
      )}
    </button>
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

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{label}</span>
      <div role="radiogroup" aria-label={label} className="inline-flex gap-0.5 rounded-md border border-border p-0.5">
        {options.map((o) => (
          <Button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={o.value === value}
            size="xs"
            variant={o.value === value ? "secondary" : "ghost"}
            onClick={() => onChange(o.value)}
          >
            {o.label}
          </Button>
        ))}
      </div>
    </div>
  );
}

const PROJECT_MODES = [
  { value: "review", label: "Review" },
  { value: "build", label: "Build" },
] as const;
const SEND_AS = [{ value: "project", label: "Project" }, ...PROJECT_MODES] as const;

/** Project mode (saved in the md) and the per-send override (not saved). */
function ModeControls() {
  const projectId = useStore((s) => s.activeProjectId);
  const projectMode = useStore((s) => s.projects.find((p) => p.id === s.activeProjectId)?.markdownMode) ?? "review";
  const updateProject = useStore((s) => s.updateProject);
  const sendAs = useSendAs((s) => s.sendAs);
  const setSendAs = useSendAs((s) => s.setSendAs);
  if (!projectId) return null;
  return (
    <div className="space-y-1.5">
      <Segmented<ProjectMode>
        label="Project mode"
        value={projectMode}
        options={PROJECT_MODES}
        onChange={(m) => updateProject(projectId, { markdownMode: m })}
      />
      <Segmented<SendAs> label="Send as" value={sendAs} options={SEND_AS} onChange={setSendAs} />
      <p className="text-[10px] text-muted-foreground">Sends go out as {effectiveMode(projectMode, sendAs)}.</p>
    </div>
  );
}

export type BotsPanelDialogs = {
  sendOpen: boolean;
  setSendOpen: (open: boolean) => void;
};

/** Right-panel contents: bot picker, send msg / send job, latest message. */
export function AgentBotsPanel({ sendOpen, setSendOpen }: BotsPanelDialogs) {
  const bots = useAgentConnection((s) => s.connections) ?? [];
  const selected = useSelectedBot();
  const [chatOpen, setChatOpen] = useState(false);
  const [connectOpen, setConnectOpen] = useState(false);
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
  const canSend = !!selected && (selectedTaskIds.length > 0 || !!checklist);

  const sendJob = async () => {
    if (!selected || sending) return;
    const note = (ok: boolean, text: string) => setJobNote({ botId: selected.id, ok, text });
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
        id: selected.id,
        jobId,
        project: project.sourcePath,
        mode: currentSendContext().mode,
        instruction: buildJobInstruction({
          mdPath: project.sourcePath,
          tasks: picked,
          checklist: checklist ? { id: checklist.id, name: checklist.name, items } : null,
        }),
      });
      note(true, `Job ${jobId} sent to ${selected.name}.`);
    } catch (e) {
      note(false, errorText(e));
    } finally {
      setSending(false);
    }
  };

  if (!selected) return null;

  return (
    <>
      <DetailPanelHeader title="Bots" />
      <DetailPanelBody className="space-y-3">
        <BotPicker bots={bots} selected={selected} onConnect={() => setConnectOpen(true)} />
        <ModeControls />
        <div className="flex items-center gap-2">
          <Button type="button" className="flex-1" onClick={() => setSendOpen(true)}>
            <SendHorizontal className="h-4 w-4" />
            Send msg
          </Button>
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
        </div>
        {jobNote && jobNote.botId === selected.id ? (
          <p role={jobNote.ok ? "status" : "alert"} className={cn("text-xs", jobNote.ok ? "text-emerald-500" : "text-destructive")}>
            {jobNote.text}
          </p>
        ) : null}
        <LatestMessage bot={selected} onOpen={() => setChatOpen(true)} />
        <AgentChecklistCreator />
      </DetailPanelBody>
      <SendMessageDialog bot={selected} open={sendOpen} onOpenChange={setSendOpen} />
      <ChatDialog bot={selected} open={chatOpen} onOpenChange={setChatOpen} />
      <ConnectBotDialog open={connectOpen} onOpenChange={setConnectOpen} defaultName="" />
    </>
  );
}
