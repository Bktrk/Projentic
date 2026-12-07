import { useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { errorText, useAgentConnection, type AgentConnectionInfo } from "@/lib/agent-connection";

/** Add-a-bot form. Used by the empty-state panel and the "+ connect bot" dialog. */
export function ConnectBotForm({
  defaultName,
  onConnected,
}: {
  defaultName: string;
  onConnected?: (info: AgentConnectionInfo) => void;
}) {
  const connect = useAgentConnection((s) => s.connect);
  const [name, setName] = useState(defaultName);
  const [webhookUrl, setWebhookUrl] = useState("");
  const [senderKey, setSenderKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const info = await connect(name, webhookUrl, senderKey);
      setSenderKey("");
      onConnected?.(info);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-4">
      <Field label="Bot name">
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
        <Button type="submit" disabled={busy || !name.trim() || !webhookUrl.trim() || !senderKey.trim()}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {busy ? "Connecting…" : "Connect"}
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </form>
  );
}

/** Shown when no bot is connected yet. */
export function ConnectAgentPanel() {
  return (
    <div className="flex flex-1 items-center justify-center overflow-y-auto p-6">
      <div className="w-full max-w-md space-y-4 rounded-xl border border-border bg-card p-5">
        <div>
          <h2 className="text-sm font-semibold tracking-tight">Connect agent</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Copy the webhook URL and sender key from the routine panel in Grok Bot.
          </p>
        </div>
        <ConnectBotForm defaultName="Org" />
      </div>
    </div>
  );
}
