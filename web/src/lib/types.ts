export type LoaderFlavour = "vanilla" | "fabric" | "quilt" | "forge" | "neoforge";
export type CatalogType = "mod" | "modpack" | "resourcepack" | "shader" | "datapack";
export type Source = "live" | "snapshot";

export interface InstalledResource {
  id: string;
  projectId: string;
  title: string;
  versionNumber: string;
  filename: string;
  size: number;
  enabled: boolean;
  accent?: string;
  iconSeed?: string;
  iconUrl?: string;
  installedAt: string;
  kind: CatalogType;
  downloadUrl?: string;
  /** Catalogue metadata kept for compatibility checks. */
  mcVersions?: string[];
  loaders?: string[];
}

/** A save in an instance — the launcher's "Worlds" tab. */
export interface SavedWorld {
  id: string;
  name: string;
  seed: number;
  sizeBytes: number;
  gameMode: "survival" | "creative" | "hardcore";
  lastPlayed: string | null;
  /** Maps to the browser preview's seed. */
  previewable: boolean;
}

export interface Instance {
  id: string;
  name: string;
  group: string;
  mcVersion: string;
  loader: LoaderFlavour;
  loaderVersion: string | null;
  icon: string;
  accent: string;
  createdAt: string;
  lastPlayed: string | null;
  playTimeSeconds: number;
  memoryMb: number;
  javaArgs: string;
  notes: string;
  mods: InstalledResource[];
  resourcePacks: InstalledResource[];
  shaderPacks: InstalledResource[];
  worlds: SavedWorld[];
}

export interface Account {
  id: string;
  username: string;
  kind: "offline" | "microsoft";
  uuid: string;
  accent: string;
  createdAt: string;
  active: boolean;
}

export type ThemeMode = "dark" | "light" | "system";

export interface Settings {
  theme: ThemeMode;
  accent: string;
  defaultMemoryMb: number;
  language: string;
  showSnapshots: boolean;
  confirmDeletes: boolean;
  animate: boolean;
}

export interface AppState {
  version: 1;
  instances: Instance[];
  accounts: Account[];
  settings: Settings;
}

export interface VersionEntry {
  id: string;
  type: "release" | "snapshot" | "old_beta" | "old_alpha";
  releaseTime: string;
  /** Only present on the raw /api/minecraft/versions response, not the tree. */
  url?: string;
}

export interface VersionGroup {
  label: string;
  versions: VersionEntry[];
}

export interface LoaderVersion {
  version: string;
  stable: boolean;
}

export interface CatalogHit {
  projectId: string;
  slug: string;
  title: string;
  author: string;
  description: string;
  iconUrl: string;
  iconSeed?: string;
  accent: string;
  downloads: number;
  follows: number;
  categories: string[];
  loaders: string[];
  versions: string[];
  type: CatalogType;
}

export interface CatalogFile {
  url: string;
  filename: string;
  size: number;
  primary?: boolean;
  hashes?: Record<string, string>;
}

export interface CatalogVersion {
  id: string;
  name: string;
  versionNumber: string;
  versionType: string;
  gameVersions: string[];
  loaders: string[];
  downloads: number;
  datePublished: string;
  dependencies: { project_id?: string; version_id?: string; dependency_type: string }[];
  files: CatalogFile[];
}

export interface NewsPost {
  title: string;
  author: string;
  date: string;
  category: string;
  summary: string;
  url: string;
}
