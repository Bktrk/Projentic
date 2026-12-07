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
