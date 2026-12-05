import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import type { OpenedOutline, Outline, SettledEvent, WorkspaceSnapshot } from "./types";

export function workspaceSnapshot(): Promise<WorkspaceSnapshot> {
  return invoke<WorkspaceSnapshot>("workspace_snapshot");
}

export function openOutline(path: string): Promise<OpenedOutline> {
  return invoke<OpenedOutline>("open_outline", { path });
}

export function saveOutline(path: string, outline: Outline): Promise<void> {
  return invoke("save_outline", { path, outline });
}

export function onProjectSettled(handler: (event: SettledEvent) => void): Promise<UnlistenFn> {
  return listen<SettledEvent>("project-settled", (event) => handler(event.payload));
}

export async function pickMarkdownFile(): Promise<string | null> {
  const picked = await open({
    multiple: false,
    directory: false,
    filters: [{ name: "Markdown outline", extensions: ["md"] }],
  });
  return typeof picked === "string" ? picked : null;
}
