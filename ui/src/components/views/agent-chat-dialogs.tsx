import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { FoldVertical, Loader2, SendHorizontal } from "lucide-react";
import { ChatMarkdown } from "@/components/chat-markdown";
import { Button, IconButton } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { composerKeyAction, relativeTime, shouldStickToBottom } from "@/lib/agent-chat";
import {
  agentSendJob,
  errorText,
  useAgentConnection,
  type AgentConnectionInfo,
  type ChatEntry,
} from "@/lib/agent-connection";
import { SESSION_START, dropToJob } from "@/lib/agent-job";
import { effectiveMode } from "@/lib/agent-mode";
import { useSendAs } from "@/lib/agent-send-mode";
import { useBotDrag } from "@/lib/bot-drag-store";
import { useChecklistPrep } from "@/lib/checklist-prep";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

const NO_ENTRIES: ChatEntry[] = [];

/** Textarea + send button. Enter or Ctrl+Enter sends, Shift+Enter is a newline. Esc is handled by the dialog. */
function Composer({
  bot,
  rows,
  placeholder,
  inputRef,
  className,
}: {
  bot: AgentConnectionInfo;
  rows: number;
  placeholder: string;
  inputRef?: React.RefObject<HTMLTextAreaElement | null>;
  className?: string;
}) {
  const sendMessage = useAgentConnection((s) => s.sendMessage);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    setError(null);
    try {
      await sendMessage(bot.id, body);
      setText("");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (composerKeyAction({ ...e, isComposing: e.nativeEvent.isComposing }) === "send") {
      e.preventDefault();
      void send();
    }
  };

  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex items-end gap-2">
        <Textarea
          ref={inputRef}
          value={text}
          rows={rows}
          disabled={busy}
          placeholder={placeholder}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          className="min-h-0 flex-1 resize-none"
        />
        <Button type="button" onClick={() => void send()} disabled={busy || !text.trim()}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <SendHorizontal className="h-4 w-4" />}
          Send
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** One chat message. Both sides render as markdown (lists, bold, code, links). */
export function Bubble({ entry, now }: { entry: ChatEntry; now: number }) {
  const mine = entry.role === "user";
  return (
    <div className={cn("flex flex-col gap-1", mine ? "items-end" : "items-start")}>
      <div
        className={cn(
          "max-w-[85%] break-words rounded-xl px-3 py-2",
          mine ? "bg-primary text-primary-foreground" : "border border-border bg-secondary text-secondary-foreground",
        )}
      >
        <ChatMarkdown
          content={entry.text}
          className={cn(
            "text-inherit [&>:last-child]:mb-0",
            mine && "[&_.md-link]:text-inherit [&_.md-code]:text-foreground [&_.md-pre]:text-foreground",
            !mine && "[&_.md-code]:bg-background/60 [&_.md-pre]:bg-background/60",
          )}
        />
      </div>
      <span className="px-1 text-[10px] text-muted-foreground">{relativeTime(entry.at, now)}</span>
    </div>
  );
}

/** Scrollable history + composer. Two grid rows: used by the chat dialog and the full-page view. */
export function ChatThread({ bot, autoFocus = false }: { bot: AgentConnectionInfo; autoFocus?: boolean }) {
  const entries = useAgentConnection((s) => s.chats[bot.id]) ?? NO_ENTRIES;
  const scroller = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const seen = useRef<number | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);

  const stick = useRef(true);
  const onScroll = () => {
    const el = scroller.current;
    if (el) stick.current = shouldStickToBottom(el.scrollTop, el.clientHeight, el.scrollHeight, false);
  };

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (seen.current === null) {
      el.scrollTop = el.scrollHeight;
    } else if (entries.length > seen.current) {
      if (stick.current || entries[entries.length - 1]?.role === "user") {
        stick.current = true;
        el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
      }
    }
    seen.current = entries.length;
  }, [entries]);

  return (
    <>
      <div
        ref={scroller}
        onScroll={onScroll}
        className="task-detail-scroll min-h-0 space-y-3 overflow-y-auto overscroll-y-contain rounded-lg border border-border bg-background/40 p-3"
      >
        {entries.length === 0 ? (
          <p className="py-8 text-center text-xs text-muted-foreground">No messages yet.</p>
        ) : (
          entries.map((entry) => <Bubble key={entry.id} entry={entry} now={now} />)
        )}
      </div>
      <Composer bot={bot} rows={2} placeholder="Write a message…" inputRef={composer} />
      {autoFocus ? <FocusOnMount target={composer} /> : null}
    </>
  );
}

function FocusOnMount({ target }: { target: React.RefObject<HTMLTextAreaElement | null> }) {
  useEffect(() => {
    target.current?.focus({ preventScroll: true });
  }, [target]);
  return null;
}


/** Header control for the chat dialog and the full-page thread. */
export function CompressChatButton({ bot }: { bot: AgentConnectionInfo }) {
  const entries = useAgentConnection((s) => s.chats[bot.id]) ?? NO_ENTRIES;
  const compressing = useAgentConnection((s) => !!s.compressing[bot.id]);
  const compressChat = useAgentConnection((s) => s.compressChat);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const disabled = entries.length < 2 || compressing;

  const run = async () => {
    setConfirm(false);
    setError(null);
    try {
      await compressChat(bot.id);
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <>
      <div className="flex items-center gap-2">
        {compressing ? <span className="text-[10px] text-muted-foreground">compressing…</span> : null}
        {error ? (
          <span role="alert" className="max-w-[12rem] truncate text-[10px] text-destructive">
            {error}
          </span>
        ) : null}
        <IconButton
          type="button"
          size="icon-sm"
          title="Compress chat"
          aria-label="Compress chat"
          disabled={disabled}
          onClick={() => setConfirm(true)}
        >
          <FoldVertical />
        </IconButton>
      </div>
      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Compress chat?</DialogTitle>
            <DialogDescription>Replace this chat with a short summary from {bot.name}?</DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setConfirm(false)}>
              Cancel
            </Button>
            <Button type="button" onClick={() => void run()}>
              Compress
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Larger centered popup: scrollable history and a compact composer. */
export function ChatDialog({
  bot,
  open,
  onOpenChange,
}: {
  bot: AgentConnectionInfo | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open && !!bot} onOpenChange={onOpenChange}>
      <DialogContent
        className="h-[min(80vh,42rem)] max-w-2xl grid-rows-[auto_minmax(0,1fr)_auto]"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        {bot ? (
          <>
            <DialogHeader className="flex-row items-start justify-between gap-2 pr-8">
              <div className="min-w-0 space-y-1.5">
                <DialogTitle>{bot.name}</DialogTitle>
                <DialogDescription>Chat history. Enter sends, Shift+Enter adds a line.</DialogDescription>
              </div>
              <CompressChatButton bot={bot} />
            </DialogHeader>
            <ChatThread bot={bot} autoFocus />
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/** Opens when a bot card is dropped on a task: send that task as a job, or prepare it first. */
export function BotDropDialog() {
  const drop = useBotDrag((s) => s.drop);
  const clear = useBotDrag((s) => s.clearDrop);
  const bot = useAgentConnection((s) => (s.connections ?? []).find((c) => c.id === drop?.botId)) ?? null;
  const task = useStore((s) => s.tasks.find((t) => t.id === drop?.taskId)) ?? null;
  const select = useAgentConnection((s) => s.select);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    clear();
    setError(null);
  };
  const send = async () => {
    if (!bot || !task || busy) return;
    const s = useStore.getState();
    const project = s.projects.find((p) => p.id === task.projectId);
    const job = dropToJob({
      task,
      tasks: s.tasks,
      project,
      mode: effectiveMode(project?.markdownMode, useSendAs.getState().sendAs),
      checklists: s.customChecklists ?? [],
      sinceISO: SESSION_START,
    });
    if (!job.ok) return setError(job.error);
    setBusy(true);
    try {
      await agentSendJob({ id: bot.id, ...job.payload });
      close();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const prepare = () => {
    if (!bot || !task) return;
    select(bot.id);
    useStore.getState().selectTasks([task.id]);
    useChecklistPrep.getState().requestRefill();
    close();
  };

  return (
    <Dialog open={!!bot && !!task} onOpenChange={(o) => (o ? undefined : close())}>
      <DialogContent>
        {bot && task ? (
          <>
            <DialogHeader>
              <DialogTitle className="break-words">
                {bot.name} → {task.name}
              </DialogTitle>
              <DialogDescription>Send this task as a job, or prepare it further first.</DialogDescription>
            </DialogHeader>
            {error ? (
              <p role="alert" className="text-xs text-destructive">
                {error}
              </p>
            ) : null}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={prepare} disabled={busy}>
                Prepare further
              </Button>
              <Button type="button" onClick={() => void send()} disabled={busy}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <SendHorizontal className="h-4 w-4" />}
                Send
              </Button>
            </div>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
