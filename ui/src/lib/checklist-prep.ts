import { create } from "zustand";

/**
 * Bumped by "Prepare further" so the checklist creator refills the walk-back
 * even when the dropped task was already selected.
 */
export const useChecklistPrep = create<{ nonce: number; requestRefill: () => void }>((set) => ({
  nonce: 0,
  requestRefill: () => set((s) => ({ nonce: s.nonce + 1 })),
}));
