import { useEffect, useState } from "react";
import { DetailPanelBody, DetailPanelHeader } from "@/components/ui/detail-panel";
import { useAgentConnection, useSelectedBot } from "@/lib/agent-connection";
import { useStore } from "@/lib/store";
import { AgentChecklistCreator } from "./agent-checklist-creator";
import { BotList, ConnectBotDialog, JobControls } from "./agent-bots-panel";
import { ChatThread, CompressChatButton } from "./agent-chat-dialogs";
import { ConnectAgentPanel } from "./connect-bot-form";

/**
 * Full-page bots view. Left: every bot (pick one), then its Send as, Send job and checklist
 * creator. Right: that bot's chat thread with a composer. The docked panel is hidden here.
 */
export function AgentJobsView() {
  const active = useStore((s) => s.activeView === "agent-jobs");
  const connections = useAgentConnection((s) => s.connections);
  const refresh = useAgentConnection((s) => s.refresh);
  const select = useAgentConnection((s) => s.select);
  const selected = useSelectedBot();
  const [connectOpen, setConnectOpen] = useState(false);

  useEffect(() => {
    if (active) void refresh();
  }, [active, refresh]);

  if (!connections) return <div className="flex-1" />;
  if (connections.length === 0 || !selected) return <ConnectAgentPanel />;

  return (
    <div className="flex min-h-0 flex-1">
      <aside className="box-border flex h-full min-h-0 w-[var(--side-panel-rail,22rem)] max-w-full shrink-0 flex-col overflow-hidden border-r border-border bg-[var(--app-elevated)]">
        <DetailPanelHeader title="Bots" />
        <DetailPanelBody className="space-y-3">
          <section aria-label="Connected bots" className="rounded-xl border border-border bg-card">
            <BotList
              bots={connections}
              selectedId={selected.id}
              draggable={false}
              onPick={(bot) => select(bot.id)}
              onConnect={() => setConnectOpen(true)}
            />
          </section>
          <JobControls bot={selected} />
          <AgentChecklistCreator />
        </DetailPanelBody>
      </aside>
      <section aria-label={`Chat with ${selected.name}`} className="flex min-h-0 min-w-0 flex-1 flex-col">
        <DetailPanelHeader title={selected.name}>
          <CompressChatButton bot={selected} />
        </DetailPanelHeader>
        <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)_auto] gap-3 p-4">
          <ChatThread key={selected.id} bot={selected} />
        </div>
      </section>
      <ConnectBotDialog open={connectOpen} onOpenChange={setConnectOpen} defaultName="" />
    </div>
  );
}
