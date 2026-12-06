import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

export type WorkspaceSnapshot = {
  examples: { fileName: string; path: string }[];
  suggestedPath: string | null;
};

export function workspaceSnapshot(): Promise<WorkspaceSnapshot> {
  return invoke("workspace_snapshot");
}

export function onWorkspaceSettled(handler: (path: string) => void): Promise<UnlistenFn> {
  return listen("workspace-settled", (event) => handler(String(event.payload ?? "")));
}
