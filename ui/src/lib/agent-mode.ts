export type ProjectMode = "review" | "build";
/** "project" = use the project's saved mode. */
export type SendAs = "project" | ProjectMode;

/** The mode a send goes out with: the Send as choice, else the project's mode (review when unset). */
export function effectiveMode(
  project: ProjectMode | null | undefined,
  override: SendAs,
): ProjectMode {
  return override === "project" ? (project ?? "review") : override;
}

/** Label under Send as. Always names the effective mode; "(project)" only when Send as is Project. */
export function sendAsLine(project: ProjectMode | null | undefined, override: SendAs): string {
  const mode = effectiveMode(project, override);
  return override === "project"
    ? `Sends go out as ${mode} (project)`
    : `Sends go out as ${mode}`;
}

