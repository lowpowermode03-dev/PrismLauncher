import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type {
  Account,
  AppState,
  CatalogHit,
  CatalogVersion,
  InstalledResource,
  Instance,
  LoaderFlavour,
  SavedWorld,
  Settings,
  ThemeMode,
} from "./types";
import { accentFor, uid } from "./format";

const STORAGE_KEY = "prism-web-state-v1";

const DEFAULT_SETTINGS: Settings = {
  theme: "dark",
  accent: "#8a6ee8",
  defaultMemoryMb: 4096,
  language: "en_US",
  showSnapshots: true,
  confirmDeletes: true,
  animate: true,
};

function seedInstances(): Instance[] {
  const now = Date.now();
  const base = (partial: Partial<Instance> & { name: string; mcVersion: string }): Instance => ({
    id: uid("inst"),
    group: "Default",
    loader: "vanilla",
    loaderVersion: null,
    icon: "grass",
    accent: accentFor(partial.name),
    createdAt: new Date(now - 1000 * 60 * 60 * 24 * 40).toISOString(),
    lastPlayed: null,
    playTimeSeconds: 0,
    memoryMb: 4096,
    javaArgs: "",
    notes: "",
    mods: [],
    resourcePacks: [],
    shaderPacks: [],
    worlds: [],
    ...partial,
  });

  const createInstance = base({ name: "Create: Above and Beyond", mcVersion: "1.18.2", group: "Modpacks" });
  createInstance.loader = "forge";
  createInstance.loaderVersion = "40.2.0";
  createInstance.accent = "#e0b04a";
  createInstance.lastPlayed = new Date(now - 1000 * 60 * 60 * 26).toISOString();
  createInstance.playTimeSeconds = 60 * 60 * 43 + 60 * 12;
  createInstance.icon = "cog";
  createInstance.memoryMb = 6144;
  createInstance.mods = [
    makeResource({ projectId: "mOgUt4GM", title: "Create", versionNumber: "0.5.1", kind: "mod", accent: "#e0b04a", days: 12, sizeKb: 12800 }),
    makeResource({ projectId: "P3R8sXtD", title: "Just Enough Items", versionNumber: "10.2.1", kind: "mod", accent: "#d9a34f", days: 12, sizeKb: 920 }),
    makeResource({ projectId: "9s6osm5g", title: "Cloth Config API", versionNumber: "6.4.90", kind: "mod", accent: "#5cc2a8", days: 12, sizeKb: 640 }),
    makeResource({ projectId: "XpXpXpXp", title: "JourneyMap", versionNumber: "5.9.7", kind: "mod", accent: "#6ac2a0", days: 9, sizeKb: 2100 }),
  ];
  createInstance.shaderPacks = [
    makeResource({ projectId: "sh-complementary", title: "Complementary Reimagined", versionNumber: "r5.3", kind: "shader", accent: "#4bd6a3", days: 8, sizeKb: 4100 }),
  ];

  const fabric = base({ name: "Fabulously Optimized", mcVersion: "1.21.8", group: "Modpacks" });
  fabric.loader = "fabric";
  fabric.loaderVersion = "0.17.2";
  fabric.accent = "#6bd6a3";
  fabric.icon = "rocket";
  fabric.lastPlayed = new Date(now - 1000 * 60 * 60 * 3).toISOString();
  fabric.playTimeSeconds = 60 * 60 * 12 + 60 * 31;
  fabric.mods = [
    makeResource({ projectId: "AANobbMI", title: "Sodium", versionNumber: "0.6.13", kind: "mod", accent: "#b8d94f", days: 20, sizeKb: 1450 }),
    makeResource({ projectId: "P7dR8mSH", title: "Fabric API", versionNumber: "0.138.3+1.21.8", kind: "mod", accent: "#dbd0b4", days: 20, sizeKb: 1980 }),
    makeResource({ projectId: "YL57xq9U", title: "Iris Shaders", versionNumber: "1.9.4", kind: "mod", accent: "#4f9bd9", days: 20, sizeKb: 3200 }),
    makeResource({ projectId: "1IjD5062", title: "Mod Menu", versionNumber: "15.0.0", kind: "mod", accent: "#7a5cd6", days: 20, sizeKb: 720 }),
    makeResource({ projectId: "gvQqBUqZ", title: "Sodium Extra", versionNumber: "0.6.1", kind: "mod", accent: "#f28fb7", days: 18, sizeKb: 410, enabled: false }),
  ];
  fabric.shaderPacks = [
    makeResource({ projectId: "sh-bsl", title: "BSL Shaders", versionNumber: "8.5.1", kind: "shader", accent: "#5cb8f2", days: 5, sizeKb: 2600 }),
  ];

  createInstance.worlds = [
    makeWorld("Above and Beyond", 4821993041, 68, "survival", 6),
    makeWorld("Creative flat test", 1337, 4, "creative", 24),
  ];
  fabric.worlds = [
    makeWorld("Survival island", 99201733, 122, "survival", 2),
    makeWorld("Shader showcase", 1337, 9, "creative", 31),
  ];

  const vanilla = base({ name: "Vanilla 1.21.8", mcVersion: "1.21.8", group: "Vanilla" });
  vanilla.worlds = [makeWorld("New world", 20250812, 12, "survival", 6)];
  vanilla.memoryMb = 2048;
  vanilla.playTimeSeconds = 60 * 24 + 900;
  vanilla.lastPlayed = new Date(now - 1000 * 60 * 60 * 24 * 6).toISOString();

  const modded = base({ name: "All the Mods 10", mcVersion: "1.21.1", group: "Modpacks" });
  modded.loader = "neoforge";
  modded.loaderVersion = "21.1.209";
  modded.accent = "#c774d6";
  modded.icon = "star";
  modded.memoryMb = 8192;
  modded.playTimeSeconds = 60 * 60 * 7 + 60 * 44;
  modded.lastPlayed = new Date(now - 1000 * 60 * 60 * 24 * 11).toISOString();
  modded.worlds = [makeWorld("ATM10 world", 771204, 341, "survival", 11)];
  modded.mods = [
    makeResource({ projectId: "P3R8sXtD", title: "Just Enough Items", versionNumber: "19.21.0", kind: "mod", accent: "#d9a34f", days: 30, sizeKb: 980 }),
    makeResource({ projectId: "9s6osm5g", title: "Cloth Config API", versionNumber: "15.0.140", kind: "mod", accent: "#5cc2a8", days: 30, sizeKb: 660 }),
    makeResource({ projectId: "hYyQzYqH", title: "Distant Horizons", versionNumber: "2.3.4", kind: "mod", accent: "#8fb0f2", days: 14, sizeKb: 5100 }),
  ];

  return [createInstance, fabric, vanilla, modded];
}

function makeResource(opts: {
  projectId: string;
  title: string;
  versionNumber: string;
  kind: InstalledResource["kind"];
  accent?: string;
  days: number;
  sizeKb: number;
  enabled?: boolean;
  filename?: string;
}): InstalledResource {
  return {
    id: uid("res"),
    projectId: opts.projectId,
    title: opts.title,
    versionNumber: opts.versionNumber,
    filename: opts.filename ?? `${opts.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${opts.versionNumber}.jar`,
    size: opts.sizeKb * 1024,
    enabled: opts.enabled ?? true,
    accent: opts.accent ?? accentFor(opts.title),
    iconSeed: opts.title.replace(/[^A-Za-z]/g, "").slice(0, 2).toUpperCase(),
    installedAt: new Date(Date.now() - opts.days * 864e5).toISOString(),
    kind: opts.kind,
  };
}

function makeWorld(
  name: string,
  seed: number,
  megabytes: number,
  gameMode: SavedWorld["gameMode"],
  daysAgo: number,
): SavedWorld {
  return {
    id: uid("world"),
    name,
    seed,
    sizeBytes: megabytes * 1024 * 1024,
    gameMode,
    lastPlayed: new Date(Date.now() - daysAgo * 864e5).toISOString(),
    previewable: true,
  };
}

function seedAccounts(): Account[] {
  return [
    {
      id: uid("acc"),
      username: "PrismPlayer",
      kind: "offline",
      uuid: "0f1e2d3c4b5a69788796a5b4c3d2e1f0",
      accent: "#8a6ee8",
      createdAt: new Date(Date.now() - 864e5 * 120).toISOString(),
      active: true,
    },
  ];
}

function initialState(): AppState {
  return {
    version: 1,
    instances: seedInstances(),
    accounts: seedAccounts(),
    settings: DEFAULT_SETTINGS,
  };
}

/** Merge a persisted state with defaults so new fields never come back undefined. */
function hydrate(raw: unknown): AppState | null {
  if (!raw || typeof raw !== "object") return null;
  const s = raw as Partial<AppState>;
  if (!Array.isArray(s.instances)) return null;
  return {
    version: 1,
    instances: s.instances.map((i) => ({
      ...i,
      javaArgs: i.javaArgs ?? "",
      notes: i.notes ?? "",
      mods: Array.isArray(i.mods) ? i.mods : [],
      resourcePacks: Array.isArray(i.resourcePacks) ? i.resourcePacks : [],
      shaderPacks: Array.isArray(i.shaderPacks) ? i.shaderPacks : [],
      worlds: Array.isArray(i.worlds) ? i.worlds : [],
    })),
    accounts: Array.isArray(s.accounts) && s.accounts.length ? s.accounts : seedAccounts(),
    settings: { ...DEFAULT_SETTINGS, ...(s.settings || {}) },
  };
}

type Action =
  | { type: "add-instance"; instance: Instance }
  | { type: "update-instance"; id: string; patch: Partial<Instance> }
  | { type: "delete-instance"; id: string }
  | { type: "duplicate-instance"; id: string }
  | { type: "add-resource"; instanceId: string; resource: InstalledResource }
  | { type: "remove-resource"; instanceId: string; resourceId: string }
  | { type: "toggle-resource"; instanceId: string; resourceId: string }
  | { type: "play-instance"; id: string; seconds: number }
  | { type: "add-world"; instanceId: string; world: SavedWorld }
  | { type: "update-world"; instanceId: string; worldId: string; patch: Partial<SavedWorld> }
  | { type: "remove-world"; instanceId: string; worldId: string }
  | { type: "import-state"; state: AppState }
  | { type: "set-settings"; patch: Partial<Settings> }
  | { type: "add-account"; account: Account }
  | { type: "activate-account"; id: string }
  | { type: "remove-account"; id: string }
  | { type: "reset" };

function collectionKey(kind: InstalledResource["kind"]): "mods" | "resourcePacks" | "shaderPacks" {
  if (kind === "shader") return "shaderPacks";
  if (kind === "resourcepack") return "resourcePacks";
  return "mods";
}

function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case "add-instance":
      return { ...state, instances: [action.instance, ...state.instances] };
    case "update-instance":
      return {
        ...state,
        instances: state.instances.map((i) => (i.id === action.id ? { ...i, ...action.patch } : i)),
      };
    case "delete-instance":
      return { ...state, instances: state.instances.filter((i) => i.id !== action.id) };
    case "duplicate-instance": {
      const src = state.instances.find((i) => i.id === action.id);
      if (!src) return state;
      const copy: Instance = {
        ...src,
        id: uid("inst"),
        name: `${src.name} (copy)`,
        createdAt: new Date().toISOString(),
        lastPlayed: null,
        playTimeSeconds: 0,
        mods: src.mods.map((m) => ({ ...m, id: uid("res") })),
        resourcePacks: src.resourcePacks.map((m) => ({ ...m, id: uid("res") })),
        shaderPacks: src.shaderPacks.map((m) => ({ ...m, id: uid("res") })),
        worlds: src.worlds.map((w) => ({ ...w, id: uid("world") })),
      };
      return { ...state, instances: [copy, ...state.instances] };
    }
    case "add-resource":
      return {
        ...state,
        instances: state.instances.map((i) =>
          i.id === action.instanceId
            ? { ...i, [collectionKey(action.resource.kind)]: [action.resource, ...i[collectionKey(action.resource.kind)]] }
            : i,
        ),
      };
    case "remove-resource":
      return {
        ...state,
        instances: state.instances.map((i) => {
          if (i.id !== action.instanceId) return i;
          const patch: Partial<Instance> = {};
          for (const key of ["mods", "resourcePacks", "shaderPacks"] as const) {
            patch[key] = i[key].filter((r) => r.id !== action.resourceId);
          }
          return { ...i, ...patch };
        }),
      };
    case "toggle-resource":
      return {
        ...state,
        instances: state.instances.map((i) => {
          if (i.id !== action.instanceId) return i;
          const patch: Partial<Instance> = {};
          for (const key of ["mods", "resourcePacks", "shaderPacks"] as const) {
            patch[key] = i[key].map((r) => (r.id === action.resourceId ? { ...r, enabled: !r.enabled } : r));
          }
          return { ...i, ...patch };
        }),
      };
    case "play-instance":
      return {
        ...state,
        instances: state.instances.map((i) =>
          i.id === action.id
            ? {
                ...i,
                lastPlayed: new Date().toISOString(),
                playTimeSeconds: i.playTimeSeconds + action.seconds,
              }
            : i,
        ),
      };
    case "add-world":
      return {
        ...state,
        instances: state.instances.map((i) =>
          i.id === action.instanceId ? { ...i, worlds: [action.world, ...i.worlds] } : i,
        ),
      };
    case "update-world":
      return {
        ...state,
        instances: state.instances.map((i) =>
          i.id === action.instanceId
            ? {
                ...i,
                worlds: i.worlds.map((w) => (w.id === action.worldId ? { ...w, ...action.patch } : w)),
              }
            : i,
        ),
      };
    case "remove-world":
      return {
        ...state,
        instances: state.instances.map((i) =>
          i.id === action.instanceId ? { ...i, worlds: i.worlds.filter((w) => w.id !== action.worldId) } : i,
        ),
      };
    case "import-state":
      return action.state;
    case "set-settings":
      return { ...state, settings: { ...state.settings, ...action.patch } };
    case "add-account":
      return {
        ...state,
        accounts: [...state.accounts.map((a) => ({ ...a, active: false })), action.account],
      };
    case "activate-account":
      return { ...state, accounts: state.accounts.map((a) => ({ ...a, active: a.id === action.id })) };
    case "remove-account":
      return { ...state, accounts: state.accounts.filter((a) => a.id !== action.id) };
    case "reset":
      return initialState();
    default:
      return state;
  }
}

export interface Toast {
  id: string;
  title: string;
  detail?: string;
  tone: "ok" | "warn" | "error" | "info";
}

interface StoreValue {
  state: AppState;
  dispatch: React.Dispatch<Action>;
  toasts: Toast[];
  pushToast: (toast: Omit<Toast, "id">) => void;
  dismissToast: (id: string) => void;
  activeAccount: Account | undefined;
  resolvedTheme: "dark" | "light";
}

const StoreContext = createContext<StoreValue | null>(null);

function load(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return initialState();
    return hydrate(JSON.parse(raw)) ?? initialState();
  } catch {
    return initialState();
  }
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, load);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timers = useRef<Map<string, number>>(new Map());

  const pushToast = useCallback((toast: Omit<Toast, "id">) => {
    const id = uid("toast");
    setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
    const t = window.setTimeout(() => {
      setToasts((prev) => prev.filter((x) => x.id !== id));
      timers.current.delete(id);
    }, 5200);
    timers.current.set(id, t);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((x) => x.id !== id));
    const t = timers.current.get(id);
    if (t) window.clearTimeout(t);
    timers.current.delete(id);
  }, []);

  // Persist. Fails silently in private-mode / quota-exceeded browsers.
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      /* ignore */
    }
  }, [state]);

  const resolvedTheme = useMemo<"dark" | "light">(() => {
    const t = state.settings.theme;
    if (t === "system") {
      return window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark";
    }
    return t;
  }, [state.settings.theme]);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = resolvedTheme;
    root.dataset.motion = state.settings.animate ? "on" : "off";
    root.style.setProperty("--accent", state.settings.accent);
  }, [resolvedTheme, state.settings.accent, state.settings.animate]);

  // Follow the OS theme live when set to "system".
  useEffect(() => {
    if (state.settings.theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const onChange = () => {
      document.documentElement.dataset.theme = mq.matches ? "light" : "dark";
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [state.settings.theme]);

  const value = useMemo<StoreValue>(
    () => ({
      state,
      dispatch,
      toasts,
      pushToast,
      dismissToast,
      activeAccount: state.accounts.find((a) => a.active) ?? state.accounts[0],
      resolvedTheme,
    }),
    [state, toasts, pushToast, dismissToast, resolvedTheme],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore must be used inside <StoreProvider>");
  return ctx;
}

/** Build an Instance from a Modrinth/catalogue entry (used by the New Instance wizard). */
export function instanceFromCatalog(opts: {
  name: string;
  group: string;
  mcVersion: string;
  loader: LoaderFlavour;
  loaderVersion: string | null;
  memoryMb: number;
  source?: CatalogHit;
}): Instance {
  const now = new Date().toISOString();
  const accent = opts.source?.accent ?? accentFor(opts.name);
  return {
    id: uid("inst"),
    name: opts.name,
    group: opts.group || "Default",
    mcVersion: opts.mcVersion,
    loader: opts.loader,
    loaderVersion: opts.loaderVersion,
    icon: opts.source ? "star" : "grass",
    accent,
    createdAt: now,
    lastPlayed: null,
    playTimeSeconds: 0,
    memoryMb: opts.memoryMb,
    javaArgs: "",
    notes: opts.source ? `Created from ${opts.source.title} by ${opts.source.author}.` : "",
    mods: [],
    resourcePacks: [],
    shaderPacks: [],
    // Every instance starts with one world, the way the desktop launcher does.
    worlds: [
      {
        id: uid("world"),
        name: "New world",
        seed: Math.floor(Math.random() * 1_000_000_000),
        sizeBytes: 0,
        gameMode: "survival",
        lastPlayed: null,
        previewable: true,
      },
    ],
  };
}

/** Convert a catalogue version into an installed resource for an instance. */
export function resourceFromVersion(
  hit: CatalogHit,
  version: CatalogVersion,
  kind: InstalledResource["kind"],
): InstalledResource {
  const file = version.files.find((f) => f.primary) ?? version.files[0];
  return {
    id: uid("res"),
    projectId: hit.projectId,
    title: hit.title,
    versionNumber: version.versionNumber,
    filename: file?.filename ?? `${hit.slug}-${version.versionNumber}.jar`,
    size: file?.size ?? 0,
    enabled: true,
    accent: hit.accent,
    iconSeed: hit.iconSeed ?? hit.title.replace(/[^A-Za-z]/g, "").slice(0, 2).toUpperCase(),
    iconUrl: hit.iconUrl,
    installedAt: new Date().toISOString(),
    kind,
    downloadUrl: file?.url,
    mcVersions: version.gameVersions,
    loaders: version.loaders,
  };
}

export const THEME_OPTIONS: { value: ThemeMode; label: string; icon: "moon" | "sun" | "monitor" }[] = [
  { value: "dark", label: "Dark", icon: "moon" },
  { value: "light", label: "Light", icon: "sun" },
  { value: "system", label: "System", icon: "monitor" },
];

export const ACCENT_OPTIONS = ["#8a6ee8", "#4bd6a3", "#f2a34b", "#5cb8f2", "#f26a9a", "#c774d6", "#6ad6c2", "#e05c5c"];
