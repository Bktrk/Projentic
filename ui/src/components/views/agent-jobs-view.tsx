import { useEffect, useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DetailPanel } from "@/components/ui/detail-panel";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useStore } from "@/lib/store";
import { errorText, useAgentConnection } from "@/lib/agent-connection";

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
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1">
        <div className="min-w-0 flex-1" />
        <DetailPanel>{null}</DetailPanel>
      </div>
      <div
        aria-label="Agent jobs toolbar"
        className="h-[calc(2rem+2*var(--header-pad-y))] shrink-0 border-t border-border bg-elevated/90 shadow-[var(--app-shadow-panel)]"
      />
    </div>
  );
}
