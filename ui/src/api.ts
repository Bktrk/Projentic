import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { RustOutline } from "./bridge";

export type OpenedOutline = { path: string; outline: RustOutline };
export type WorkspaceSnapshot = { examples: { fileName: string; path: string }[]; suggestedPath: string | null };

export function workspaceSnapshot(): Promise<WorkspaceSnapshot> {
  return invoke("workspace_snapshot");
}

export function openOutline(path: string): Promise<OpenedOutline> {
  return invoke("open_outline", { path });
}

export function saveOutline(path: string, outline: RustOutline): Promise<void> {
  return invoke("save_outline", { path, outline });
}

export function onProjectSettled(
  handler: (event: { path: string; outline: RustOutline }) => void,
): Promise<UnlistenFn> {
  return listen("project-settled", (event) => handler(event.payload as { path: string; outline: RustOutline }));
}
