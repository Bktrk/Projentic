import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { create } from "zustand";
import { resolveSelectedId } from "@/lib/agent-chat";
import type { ProjectMode } from "@/lib/agent-mode";
import { currentSendContext } from "@/lib/agent-send-mode";

/** Mirrors `AgentConnectionInfo` in src-tauri (camelCase). The sender key never comes back. */
export type AgentConnectionInfo = {
  id: string;
  name: string;
  webhookHost: string;
  chatPath: string;
};

export type ChatRole = "user" | "bot";

/** Mirrors `ChatEntry` in src-tauri. `at` is ISO-8601 UTC. */
export type ChatEntry = {
  id: string;
  role: ChatRole;
  at: string;
  text: string;
};

type Commands = {
  agent_connections_list: { args: undefined; result: AgentConnectionInfo[] };
  agent_connect: {
    args: { name: string; webhookUrl: string; senderKey: string };
    result: AgentConnectionInfo;
  };
  agent_disconnect: { args: { id: string }; result: void };
  agent_chat_read: { args: { id: string }; result: ChatEntry[] };
  agent_send_message: {
    args: { id: string; text: string; project: string; mode: ProjectMode };
    result: ChatEntry;
  };
  agent_send_job: {
    args: { id: string; jobId: string; project: string; mode: ProjectMode; instruction: string };
    result: void;
  };
  agent_compress_chat: { args: { id: string }; result: void };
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

const SELECTED_KEY = "projentic.agentJobs.selectedBot";

function readSelected(): string | null {
  try {
    return localStorage.getItem(SELECTED_KEY);
  } catch {
    return null;
  }
}

function writeSelected(id: string | null) {
  try {
    if (id) localStorage.setItem(SELECTED_KEY, id);
    else localStorage.removeItem(SELECTED_KEY);
  } catch {
    /* storage unavailable */
  }
}

type AgentConnectionState = {
  /** null until the first load finishes. */
  connections: AgentConnectionInfo[] | null;
  chats: Record<string, ChatEntry[]>;
  /** Last send failure per bot id; cleared by the next successful send. */
  sendErrors: Record<string, string>;
  /** True after a compress post until the next agent-chat-changed for that id. */
  compressing: Record<string, boolean>;
  /** The id the user picked (may be stale). Use `resolveSelectedId` for the effective one. */
  selectedId: string | null;
  refresh: () => Promise<void>;
  refreshChat: (id: string) => Promise<void>;
  connect: (name: string, webhookUrl: string, senderKey: string) => Promise<AgentConnectionInfo>;
  disconnect: (id: string) => Promise<void>;
  select: (id: string) => void;
  sendMessage: (id: string, text: string) => Promise<ChatEntry>;
  compressChat: (id: string) => Promise<void>;
};

export const useAgentConnection = create<AgentConnectionState>((set, get) => ({
  connections: null,
  chats: {},
  sendErrors: {},
  compressing: {},
  selectedId: readSelected(),
  refresh: async () => {
    let list: AgentConnectionInfo[];
    try {
      list = await call("agent_connections_list");
    } catch {
      list = get().connections ?? [];
    }
    set((s) => {
      const keep = new Set(list.map((c) => c.id));
      const chats = Object.fromEntries(Object.entries(s.chats).filter(([id]) => keep.has(id)));
      const sendErrors = Object.fromEntries(Object.entries(s.sendErrors).filter(([id]) => keep.has(id)));
      const compressing = Object.fromEntries(Object.entries(s.compressing).filter(([id]) => keep.has(id)));
      return { connections: list, chats, sendErrors, compressing };
    });
    await Promise.all(list.map((c) => get().refreshChat(c.id)));
  },
  refreshChat: async (id) => {
    try {
      const entries = await call("agent_chat_read", { id });
      set((s) => ({ chats: { ...s.chats, [id]: entries } }));
    } catch {
      /* keep what we have */
    }
  },
  connect: async (name, webhookUrl, senderKey) => {
    const info = await call("agent_connect", { name, webhookUrl, senderKey });
    writeSelected(info.id);
    set((s) => ({
      selectedId: info.id,
      connections: [...(s.connections ?? []).filter((c) => c.id !== info.id), info],
    }));
    return info;
  },
  disconnect: async (id) => {
    await call("agent_disconnect", { id });
    set((s) => {
      const connections = (s.connections ?? []).filter((c) => c.id !== id);
      const { [id]: _chat, ...chats } = s.chats;
      const { [id]: _err, ...sendErrors } = s.sendErrors;
      const { [id]: _comp, ...compressing } = s.compressing;
      return { connections, chats, sendErrors, compressing };
    });
  },
  select: (id) => {
    writeSelected(id);
    set({ selectedId: id });
  },
  sendMessage: async (id, text) => {
    try {
      const { project, mode } = currentSendContext();
      const entry = await call("agent_send_message", { id, text, project, mode });
      set((s) => {
        const { [id]: _err, ...sendErrors } = s.sendErrors;
        const existing = s.chats[id] ?? [];
        const chats = existing.some((e) => e.id === entry.id)
          ? s.chats
          : { ...s.chats, [id]: [...existing, entry] };
        return { sendErrors, chats };
      });
      return entry;
    } catch (e) {
      set((s) => ({ sendErrors: { ...s.sendErrors, [id]: errorText(e) } }));
      await get().refreshChat(id);
      throw e;
    }
  },
  compressChat: async (id) => {
    set((s) => ({ compressing: { ...s.compressing, [id]: true } }));
    try {
      await call("agent_compress_chat", { id });
    } catch (e) {
      set((s) => {
        const { [id]: _gone, ...compressing } = s.compressing;
        return { compressing };
      });
      throw e;
    }
  },
}));

/** Effective selected bot: the stored pick if it still exists, else the first one. */
export function useSelectedBot(): AgentConnectionInfo | null {
  return useAgentConnection((s) => {
    const id = resolveSelectedId(s.selectedId, s.connections ?? []);
    return (s.connections ?? []).find((c) => c.id === id) ?? null;
  });
}

/** Refetch on backend events. Returns a cleanup. */
export function startAgentLiveUpdates(): () => void {
  let disposed = false;
  const unlisten: Array<() => void> = [];
  const keep = (p: Promise<() => void>) =>
    void p.then((fn) => (disposed ? fn() : unlisten.push(fn))).catch(() => undefined);
  keep(
    listen<{ id: string }>("agent-chat-changed", (event) => {
      const id = event.payload?.id;
      if (!id) return;
      useAgentConnection.setState((s) => {
        if (!s.compressing[id]) return s;
        const { [id]: _gone, ...compressing } = s.compressing;
        return { compressing };
      });
      void useAgentConnection.getState().refreshChat(id);
    }),
  );
  keep(listen("agent-connections-changed", () => void useAgentConnection.getState().refresh()));
  return () => {
    disposed = true;
    unlisten.forEach((fn) => fn());
  };
}
