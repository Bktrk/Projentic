import { invoke } from "@tauri-apps/api/core";
import { create } from "zustand";

/** Mirrors `ConnectionStatus` in src-tauri/src/agent_connection.rs. The key never comes back. */
export type AgentConnectionStatus = {
  connected: boolean;
  name: string | null;
  webhook_host: string | null;
};

type Commands = {
  agent_connection_status: { args: undefined; result: AgentConnectionStatus };
  agent_connect: {
    args: { name: string; webhookUrl: string; senderKey: string };
    result: AgentConnectionStatus;
  };
  agent_disconnect: { args: undefined; result: void };
  agent_send_job: {
    args: { jobId: string; project: string; agent: string; instruction: string };
    result: void;
  };
};

function call<K extends keyof Commands>(
  command: K,
  ...args: Commands[K]["args"] extends undefined ? [] : [Commands[K]["args"]]
): Promise<Commands[K]["result"]> {
  return invoke<Commands[K]["result"]>(command, args[0] as Record<string, unknown> | undefined);
}

export const agentSendJob = (args: Commands["agent_send_job"]["args"]) =>
  call("agent_send_job", args);

export function errorText(error: unknown): string {
  return typeof error === "string" ? error : error instanceof Error ? error.message : "Something went wrong.";
}

type AgentConnectionState = {
  status: AgentConnectionStatus | null;
  refresh: () => Promise<void>;
  connect: (name: string, webhookUrl: string, senderKey: string) => Promise<AgentConnectionStatus>;
  /** Swap the view to connected once the form has shown its success line. */
  adopt: (status: AgentConnectionStatus) => void;
  disconnect: () => Promise<void>;
};

export const useAgentConnection = create<AgentConnectionState>((set) => ({
  status: null,
  refresh: async () => {
    try {
      set({ status: await call("agent_connection_status") });
    } catch {
      set({ status: { connected: false, name: null, webhook_host: null } });
    }
  },
  connect: (name, webhookUrl, senderKey) => call("agent_connect", { name, webhookUrl, senderKey }),
  adopt: (status) => set({ status }),
  disconnect: async () => {
    await call("agent_disconnect");
    set({ status: { connected: false, name: null, webhook_host: null } });
  },
}));
