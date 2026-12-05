/**
 * Local persistence for the world preview: the blocks the player changed plus
 * where they were standing. Terrain is regenerated from the seed, so a save is
 * just a diff — a few kilobytes instead of megabytes.
 */
import type { PlayerSnapshot } from "./player";
import type { BlockEdit } from "./world";

const PREFIX = "prism-world-v1:";

export interface WorldSave {
  seed: number;
  edits: BlockEdit[];
  player: Partial<PlayerSnapshot> | null;
  savedAt: string;
}

function key(seed: number) {
  return `${PREFIX}${seed}`;
}

export function loadWorldSave(seed: number): WorldSave | null {
  try {
    const raw = localStorage.getItem(key(seed));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<WorldSave>;
    if (!parsed || !Array.isArray(parsed.edits)) return null;
    const edits = parsed.edits.filter(
      (e): e is BlockEdit =>
        Array.isArray(e) &&
        e.length === 4 &&
        e.every((n) => Number.isFinite(n)) &&
        (e[3] as number) >= 0 &&
        (e[3] as number) <= 11,
    );
    return {
      seed,
      edits,
      player: parsed.player && typeof parsed.player === "object" ? parsed.player : null,
      savedAt: typeof parsed.savedAt === "string" ? parsed.savedAt : new Date(0).toISOString(),
    };
  } catch {
    // Corrupt or unavailable storage must never break the screen.
    return null;
  }
}

export function saveWorld(
  seed: number,
  edits: BlockEdit[],
  player: Partial<PlayerSnapshot> | null,
): boolean {
  try {
    const payload: WorldSave = { seed, edits, player, savedAt: new Date().toISOString() };
    localStorage.setItem(key(seed), JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function clearWorldSave(seed: number) {
  try {
    localStorage.removeItem(key(seed));
  } catch {
    /* ignore */
  }
}

/** Seeds the player has built in, newest first. */
export function savedSeeds(): { seed: number; blocks: number; savedAt: string }[] {
  const out: { seed: number; blocks: number; savedAt: string }[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith(PREFIX)) continue;
      const seed = Number(k.slice(PREFIX.length));
      const save = loadWorldSave(seed);
      if (save) out.push({ seed, blocks: save.edits.length, savedAt: save.savedAt });
    }
  } catch {
    /* ignore */
  }
  return out.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}
