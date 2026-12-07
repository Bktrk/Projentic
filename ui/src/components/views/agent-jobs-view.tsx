import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type PointerEvent } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DetailPanel } from "@/components/ui/detail-panel";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useStore } from "@/lib/store";
import { errorText, useAgentConnection } from "@/lib/agent-connection";
import { graphEaseDt, graphEaseK } from "@/lib/graph-ease";

function ConnectAgentPanel() {
  const connect = useAgentConnection((s) => s.connect);
  const adopt = useAgentConnection((s) => s.adopt);
  const [name, setName] = useState("Org");
  const [webhookUrl, setWebhookUrl] = useState("");
  const [senderKey, setSenderKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || success) return;
    setBusy(true);
    setError(null);
    try {
      const status = await connect(name, webhookUrl, senderKey);
      setSenderKey("");
      setSuccess(`Connected to ${status.name ?? "agent"}.`);
      window.setTimeout(() => adopt(status), 700);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-1 items-center justify-center overflow-y-auto p-6">
      <form
        onSubmit={(e) => void submit(e)}
        className="w-full max-w-md space-y-4 rounded-xl border border-border bg-card p-5"
      >
        <div>
          <h2 className="text-sm font-semibold tracking-tight">Connect agent</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Copy both from the routine panel in Grok Bot.
          </p>
        </div>
        <Field label="Agent name">
          <Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
        </Field>
        <Field label="Webhook URL">
          <Input
            value={webhookUrl}
            onChange={(e) => setWebhookUrl(e.target.value)}
            placeholder="https://"
            autoComplete="off"
            spellCheck={false}
          />
        </Field>
        <Field label="Sender key">
          <Input
            type="password"
            value={senderKey}
            onChange={(e) => setSenderKey(e.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
        </Field>
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={busy || !!success || !webhookUrl.trim() || !senderKey.trim()}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {busy ? "Connecting…" : "Connect"}
          </Button>
          {success ? <p className="text-xs text-emerald-500">{success}</p> : null}
        </div>
        {error ? (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        ) : null}
      </form>
    </div>
  );
}

const TOOLBAR_HEIGHT_KEY = "projentic.agentJobs.toolbarHeight";
const TOOLBAR_MAX_FRACTION = 0.5;
const TOOLBAR_EASE_TAU = 0.05;
const TOOLBAR_SETTLE_PX = 0.4;

/**
 * Bottom toolbar with a drag handle on its top edge. Height runs from the
 * resting toolbar height up to half the window. The pointer only sets a
 * target; a rAF loop eases the real height toward it, so it never jumps.
 */
function ResizableToolbar() {
  const bar = useRef<HTMLDivElement>(null);
  const probe = useRef<HTMLDivElement>(null);
  const state = useRef({ current: 0, target: 0, last: 0, raf: 0, startY: 0, startH: 0, dragging: false });

  const limits = () => ({
    min: probe.current?.offsetHeight || 40,
    max: Math.max(probe.current?.offsetHeight || 40, window.innerHeight * TOOLBAR_MAX_FRACTION),
  });
  const clamp = (h: number) => {
    const { min, max } = limits();
    return Math.max(min, Math.min(max, h));
  };
  const save = () => {
    try {
      localStorage.setItem(TOOLBAR_HEIGHT_KEY, String(Math.round(state.current.target)));
    } catch {
      /* storage unavailable */
    }
  };

  const tick = (now: number) => {
    const s = state.current;
    s.target = clamp(s.target);
    const dt = graphEaseDt(now, s.last);
    s.last = now;
    s.current += (s.target - s.current) * graphEaseK(dt, TOOLBAR_EASE_TAU);
    const settled = Math.abs(s.target - s.current) < TOOLBAR_SETTLE_PX;
    if (settled) s.current = s.target;
    if (bar.current) bar.current.style.height = `${s.current}px`;
    if (settled && !s.dragging) {
      s.raf = 0;
      s.last = 0;
      save();
      return;
    }
    s.raf = requestAnimationFrame(tick);
  };
  const run = () => {
    if (!state.current.raf) state.current.raf = requestAnimationFrame(tick);
  };

  useLayoutEffect(() => {
    const s = state.current;
    let saved = 0;
    try {
      saved = Number(localStorage.getItem(TOOLBAR_HEIGHT_KEY)) || 0;
    } catch {
      /* storage unavailable */
    }
    s.current = s.target = clamp(saved || limits().min);
    if (bar.current) bar.current.style.height = `${s.current}px`;
    const onResize = () => {
      s.target = clamp(s.target);
      run();
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      if (s.raf) cancelAnimationFrame(s.raf);
      s.raf = 0;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const s = state.current;
    e.currentTarget.setPointerCapture(e.pointerId);
    s.dragging = true;
    s.startY = e.clientY;
    s.startH = s.target;
    run();
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const s = state.current;
    if (!s.dragging) return;
    s.target = clamp(s.startH + (s.startY - e.clientY));
  };
  const onUp = () => {
    state.current.dragging = false;
    run();
  };

  return (
    <div
      ref={bar}
      aria-label="Agent jobs toolbar"
      className="relative shrink-0 border-t border-border bg-elevated/90 shadow-[var(--app-shadow-panel)]"
    >
      <div
        ref={probe}
        aria-hidden
        className="pointer-events-none invisible absolute left-0 top-0 h-[calc(2rem+2*var(--header-pad-y))] w-0"
      />
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize toolbar"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onDoubleClick={() => {
          state.current.target = limits().min;
          run();
        }}
        className="absolute inset-x-0 -top-[3px] z-10 h-[7px] cursor-row-resize touch-none transition-colors hover:bg-accent active:bg-accent"
      />
    </div>
  );
}

export function AgentJobsView() {
  const active = useStore((s) => s.activeView === "agent-jobs");
  const status = useAgentConnection((s) => s.status);
  const refresh = useAgentConnection((s) => s.refresh);

  useEffect(() => {
    if (active) void refresh();
  }, [active, refresh]);

  if (!status) return <div className="flex-1" />;
  if (!status.connected) return <ConnectAgentPanel />;

  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="min-h-0 flex-1" />
        <ResizableToolbar />
      </div>
      <DetailPanel>{null}</DetailPanel>
    </div>
  );
}
