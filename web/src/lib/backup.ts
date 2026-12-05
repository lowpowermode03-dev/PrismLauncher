/**
 * Whole-launcher backup: every instance, account and setting in one JSON file.
 *
 * The zip export in `exporter.ts` is what desktop Prism Launcher can import per
 * instance; this is the browser's own round-trip ("move my library to another
 * browser"). `hydrateImportedState` validates whatever comes back in.
 */
import type { AppState } from "./types";

export const BACKUP_KIND = "prism-web-backup";
export const BACKUP_VERSION = 1;

export interface BackupFile extends AppState {
  kind: typeof BACKUP_KIND;
  exportedAt: string;
}

export function buildBackup(state: AppState): BackupFile {
  return {
    kind: BACKUP_KIND,
    exportedAt: new Date().toISOString(),
    ...state,
    version: BACKUP_VERSION,
  };
}

export function backupFilename(date = new Date()): string {
  const stamp = date.toISOString().slice(0, 19).replace(/[:T]/g, "-");
  return `prism-web-backup-${stamp}.json`;
}

export function downloadBackup(state: AppState) {
  const json = JSON.stringify(buildBackup(state), null, 2);
  const a = document.createElement("a");
  a.download = backupFilename();
  try {
    const blob = new Blob([json], { type: "application/json" });
    if (typeof URL.createObjectURL !== "function") throw new Error("no object URLs");
    const url = URL.createObjectURL(blob);
    a.href = url;
    a.click();
    URL.revokeObjectURL(url);
  } catch {
    // Older/webview environments (and jsdom) have no object URLs — a data URL
    // still downloads the same bytes.
    a.href = `data:application/json;charset=utf-8,${encodeURIComponent(json)}`;
    a.click();
  }
}
