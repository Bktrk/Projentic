export function importFailMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function importTextFailMessage(error: unknown): string {
  return importFailMessage(error);
}

export function isOutlineJsonPath(path: string): boolean {
  return path.endsWith(".json");
}
