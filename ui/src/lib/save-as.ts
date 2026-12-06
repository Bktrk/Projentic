import { saveTextLocal, writeTextAtPath } from "@/lib/local-files";
import { outlineToMarkdown } from "@/lib/outline-md";
import { safeMarkdownStem } from "@/lib/markdown-io";
import { isOutlineJsonPath } from "@/lib/save-io";
import { useStore } from "@/lib/store";
import {
  markWatchedMemoryClean,
  suppressWatchReloads,
  watchOpenedFile,
} from "@/lib/watched-file";

export type SaveLoadedResult = {
  saved: number;
  unbound: number;
};

export type SaveProjectResult = {
  saved: boolean;
  path?: string;
};

/**
 * The one outline blob both Ctrl+S and Export write.
 * Always `exportOutline` → `outlineToMarkdown` — nowhere else should rebuild this.
 */
export function projectOutlineMarkdown(projectId: string): string {
  return outlineToMarkdown(useStore.getState().exportOutline(projectId));
}

async function bindAndWatch(projectId: string, path: string): Promise<void> {
  useStore.getState().updateProject(projectId, { sourcePath: path });
  await watchOpenedFile(path);
}

export type SaveProjectMarkdownOpts = {
  /** true = always open the location picker (Export). false/omit = overwrite bound path when present (Ctrl+S). */
  pickLocation?: boolean;
};

/**
 * Shared project markdown save.
 * - Ctrl+S: pickLocation false → write sourcePath only (no picker)
 * - Export: pickLocation true → always picker
 * Content is always projectOutlineMarkdown(projectId).
 */
export async function saveProjectMarkdown(
  projectId: string,
  opts?: SaveProjectMarkdownOpts,
): Promise<SaveProjectResult> {
  const pickLocation = opts?.pickLocation === true;
  const md = projectOutlineMarkdown(projectId);
  const project = useStore.getState().projects.find((p) => p.id === projectId);
  const rawPath = project?.sourcePath?.trim();

  if (!pickLocation) {
    // Legacy .json outline bindings are not migrated; treat as unbound.
    if (!rawPath || isOutlineJsonPath(rawPath)) return { saved: false };
    suppressWatchReloads();
    await writeTextAtPath(rawPath, md);
    markWatchedMemoryClean();
    return { saved: true, path: rawPath };
  }

  const safe = safeMarkdownStem(project?.name || "project");
  const date = new Date().toISOString().slice(0, 10);
  try {
    const result = await saveTextLocal(`${safe}-${date}.md`, md);
    if (result.path) {
      await bindAndWatch(projectId, result.path);
      markWatchedMemoryClean();
      return { saved: true, path: result.path };
    }
    return { saved: false };
  } catch (err) {
    if (err instanceof Error && String(err.message).includes("cancelled")) {
      return { saved: false };
    }
    throw err;
  }
}

/**
 * Ctrl+S — overwrite every bound outline in place.
 * Never opens a file picker (that flashes the WebKit/GTK window white).
 */
export async function saveAllLoadedProjects(): Promise<SaveLoadedResult> {
  suppressWatchReloads();
  let saved = 0;
  let unbound = 0;

  for (const project of [...useStore.getState().projects]) {
    const path = project.sourcePath?.trim();
    if (!path || isOutlineJsonPath(path)) {
      unbound += 1;
      continue;
    }
    const result = await saveProjectMarkdown(project.id, {
      pickLocation: false,
    });
    if (result.saved) saved += 1;
  }

  return { saved, unbound };
}
