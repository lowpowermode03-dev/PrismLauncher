/**
 * Instance health checks — the "why won't it launch" lint pass the desktop
 * launcher does by inspecting jars and mmc-pack.json. Here we use the metadata
 * we kept when installing from the catalogue, so the checks are honest about
 * what they can and cannot know.
 */
import type { Instance, InstalledResource } from "./types";

export type IssueLevel = "error" | "warn" | "info";

export interface Issue {
  level: IssueLevel;
  title: string;
  detail: string;
}

/** Modrinth loader names → what we store on an instance. */
const LOADER_ALIASES: Record<string, string[]> = {
  vanilla: [],
  fabric: ["fabric", "quilt"],
  quilt: ["quilt", "fabric"],
  forge: ["forge", "neoforge"],
  neoforge: ["neoforge", "forge"],
};

const FABRIC_API = "P7dR8mSH";
const NEEDS_FABRIC_API = new Set([
  "AANobbMI", // Sodium
  "YL57xq9U", // Iris
  "1IjD5062", // Mod Menu
  "gvQqBUqZ", // Sodium Extra
]);

function allResources(instance: Instance): InstalledResource[] {
  return [...instance.mods, ...instance.resourcePacks, ...instance.shaderPacks];
}

export function verifyInstance(instance: Instance): Issue[] {
  const issues: Issue[] = [];
  const mods = instance.mods;

  if (instance.loader === "vanilla" && mods.length > 0) {
    issues.push({
      level: "error",
      title: `${mods.length} mod${mods.length === 1 ? "" : "s"} on a vanilla instance`,
      detail: "Vanilla Minecraft loads no mods. Switch the instance to Fabric, Forge, NeoForge or Quilt, or remove them.",
    });
  }

  const allowed = LOADER_ALIASES[instance.loader] ?? [];
  for (const mod of mods) {
    if (!mod.loaders?.length || instance.loader === "vanilla") continue;
    const ok = mod.loaders.some((l) => allowed.includes(l.toLowerCase()));
    if (!ok) {
      issues.push({
        level: "error",
        title: `${mod.title} is built for ${mod.loaders.join("/")}`,
        detail: `This instance runs ${instance.loader}. The mod will be ignored or crash the loader at start-up.`,
      });
    }
  }

  for (const mod of mods) {
    if (!mod.mcVersions?.length) continue;
    if (!mod.mcVersions.includes(instance.mcVersion)) {
      issues.push({
        level: "warn",
        title: `${mod.title} does not list ${instance.mcVersion}`,
        detail: `Published for ${mod.mcVersions.slice(0, 6).join(", ")}${mod.mcVersions.length > 6 ? "…" : ""}. It may still work, but a crash is more likely than a bug report is useful.`,
      });
    }
  }

  if (instance.loader === "fabric" || instance.loader === "quilt") {
    const hasApi = mods.some((m) => m.projectId === FABRIC_API || /fabric api/i.test(m.title));
    const needsApi = mods.some((m) => NEEDS_FABRIC_API.has(m.projectId) || /sodium|iris|mod menu/i.test(m.title));
    if (needsApi && !hasApi) {
      issues.push({
        level: "error",
        title: "Fabric API is missing",
        detail: "Sodium, Iris and Mod Menu all need Fabric API installed alongside them. Add it from Browse → Mods.",
      });
    }
  }

  if (mods.length > 0 && mods.every((m) => !m.enabled)) {
    issues.push({
      level: "info",
      title: "Every mod is disabled",
      detail: "The instance will start as vanilla. Enable the ones you want in the Mods tab.",
    });
  }

  if (instance.memoryMb < 2048) {
    issues.push({
      level: "warn",
      title: `${instance.memoryMb} MB is tight`,
      detail: "Minecraft needs about 2 GB to start comfortably; large modpacks want 4–8 GB.",
    });
  }

  if (instance.worlds.length === 0) {
    issues.push({
      level: "info",
      title: "No worlds yet",
      detail: "The Worlds tab can add one, and the browser can preview it without a JVM.",
    });
  }

  const duplicates = new Set<string>();
  for (const r of allResources(instance)) {
    const key = r.filename.toLowerCase();
    if (duplicates.has(key)) {
      issues.push({
        level: "warn",
        title: `Duplicate file: ${r.filename}`,
        detail: "Two entries share a filename; the loader will only see one of them.",
      });
    }
    duplicates.add(key);
  }

  return issues;
}

/**
 * What would break if the instance moved to a different version/loader: the
 * mods whose declared loaders or Minecraft versions no longer match.
 */
export function incompatibleResources(
  instance: Instance,
  next: { mcVersion: string; loader: Instance["loader"] },
): InstalledResource[] {
  const allowed = LOADER_ALIASES[next.loader] ?? [];
  return instance.mods.filter((mod) => {
    const loaderOk =
      next.loader === "vanilla"
        ? false
        : !mod.loaders?.length || mod.loaders.some((l) => allowed.includes(l.toLowerCase()));
    const versionOk = !mod.mcVersions?.length || mod.mcVersions.includes(next.mcVersion);
    return next.loader === "vanilla" || !loaderOk || !versionOk;
  });
}

export function issueCounts(issues: Issue[]): { errors: number; warnings: number; info: number } {
  return {
    errors: issues.filter((i) => i.level === "error").length,
    warnings: issues.filter((i) => i.level === "warn").length,
    info: issues.filter((i) => i.level === "info").length,
  };
}
