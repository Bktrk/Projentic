import { create } from "zustand";
import { effectiveMode, type ProjectMode, type SendAs } from "./agent-mode";
import { useStore } from "./store";

/** Per-send "Send as" choice. Not saved; goes back to "project" when the active project changes. */
export const useSendAs = create<{ sendAs: SendAs; setSendAs: (v: SendAs) => void }>((set) => ({
  sendAs: "project",
  setSendAs: (sendAs) => set({ sendAs }),
}));

let lastProject = useStore.getState().activeProjectId;
useStore.subscribe((s) => {
  if (s.activeProjectId === lastProject) return;
  lastProject = s.activeProjectId;
  useSendAs.setState({ sendAs: "project" });
});

export function projectModeOf(projectId: string | null): ProjectMode {
  const p = useStore.getState().projects.find((x) => x.id === projectId);
  return p?.markdownMode ?? "review";
}

/** What the next send carries: the active project's md path and the effective mode. */
export function currentSendContext(): { project: string; mode: ProjectMode } {
  const s = useStore.getState();
  const p = s.projects.find((x) => x.id === s.activeProjectId);
  return {
    project: p?.sourcePath ?? "",
    mode: effectiveMode(p?.markdownMode, useSendAs.getState().sendAs),
  };
}
