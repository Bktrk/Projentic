/** File import/export helpers. The open outline path is the Rust shell, so these decline. */
type OpenResult<T> =
  | { ok: true; data: T; filename?: string; method?: string }
  | { ok: false; reason: string };

export async function openOutlineLocal<T = unknown>(): Promise<OpenResult<T>> {
  return { ok: false, reason: "cancelled" };
}

export async function openTextLocal(): Promise<OpenResult<string>> {
  return { ok: false, reason: "cancelled" };
}

export async function saveTextLocal(
  _suggestedName: string,
  _content: string,
): Promise<{ method: string; path?: string }> {
  return { method: "cancelled" };
}
