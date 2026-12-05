/** Disk watching lives in the Rust core. These keep the old call sites compiling. */
export function markWatchedMemoryClean(): void {}
export function markWatchedMemoryDirty(): void {}
export function suppressWatchReloads(_ms?: number): void {}
export function unwatchOpenedFile(_path: string): void {}
export function restoreWatchedPaths(_paths: string[]): void {}
export async function watchOpenedFile(_path: string): Promise<void> {}
export function noteWatchedFileSaved(_path: string): void {}
export function prepareWatchedFileSave(_path: string): void {}
