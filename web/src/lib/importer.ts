import type { AppState } from "./types";

/**
 * Validate + normalise a Prism Web JSON backup before it hits the reducer.
 * Returns null for anything that is not a plausible backup so we never
 * half-import garbage into local storage.
 */
export function hydrateImportedState(raw: unknown): AppState | null {
  if (!raw || typeof raw !== "object") return null;
  const s = raw as Partial<AppState>;
  if (!Array.isArray(s.instances)) return null;

  const instances = s.instances
    .filter((i): i is NonNullable<typeof i> => !!i && typeof i === "object" && typeof i.name === "string")
    .map((i) => ({
      id: typeof i.id === "string" ? i.id : `inst-${Math.random().toString(36).slice(2, 10)}`,
      name: i.name,
      group: i.group ?? "Default",
      mcVersion: i.mcVersion ?? "1.21.8",
      loader: i.loader ?? "vanilla",
      loaderVersion: i.loaderVersion ?? null,
      icon: i.icon ?? "grass",
      accent: i.accent ?? "#8a6ee8",
      createdAt: i.createdAt ?? new Date().toISOString(),
      lastPlayed: i.lastPlayed ?? null,
      playTimeSeconds: i.playTimeSeconds ?? 0,
      memoryMb: i.memoryMb ?? 4096,
      javaArgs: i.javaArgs ?? "",
      notes: i.notes ?? "",
      mods: Array.isArray(i.mods) ? i.mods : [],
      resourcePacks: Array.isArray(i.resourcePacks) ? i.resourcePacks : [],
      shaderPacks: Array.isArray(i.shaderPacks) ? i.shaderPacks : [],
      worlds: Array.isArray(i.worlds)
        ? i.worlds.filter((w) => w && typeof w.name === "string").map((w) => ({
            id: typeof w.id === "string" ? w.id : `world-${Math.random().toString(36).slice(2, 10)}`,
            name: w.name,
            seed: Number.isFinite(w.seed) ? Number(w.seed) : 0,
            sizeBytes: Number.isFinite(w.sizeBytes) ? Number(w.sizeBytes) : 0,
            gameMode: (w.gameMode === "creative" || w.gameMode === "hardcore" ? w.gameMode : "survival") as
              | "survival"
              | "creative"
              | "hardcore",
            lastPlayed: typeof w.lastPlayed === "string" ? w.lastPlayed : null,
            previewable: w.previewable !== false,
          }))
        : [],
    }));

  const accounts = (Array.isArray(s.accounts) ? s.accounts : []).filter(
    (a) => a && typeof a.username === "string",
  );

  return {
    version: 1,
    instances,
    accounts: accounts.map((a, i) => ({
      id: a.id ?? `acc-${i}`,
      username: a.username,
      kind: (a.kind === "microsoft" ? "microsoft" : "offline") as "offline" | "microsoft",
      uuid: a.uuid ?? "",
      accent: a.accent ?? "#8a6ee8",
      createdAt: a.createdAt ?? new Date().toISOString(),
      active: !!a.active,
    })),
    settings: {
      theme: s.settings?.theme === "light" || s.settings?.theme === "system" ? s.settings.theme : "dark",
      accent: s.settings?.accent ?? "#8a6ee8",
      defaultMemoryMb: s.settings?.defaultMemoryMb ?? 4096,
      language: s.settings?.language ?? "en_US",
      showSnapshots: s.settings?.showSnapshots ?? true,
      confirmDeletes: s.settings?.confirmDeletes ?? true,
      animate: s.settings?.animate ?? true,
    },
  };
}
