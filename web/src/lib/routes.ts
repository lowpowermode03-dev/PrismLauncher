/** Hash-based routes so the app works from any static host without rewrites. */
export type Route = "instances" | "instance" | "browse" | "world" | "news" | "accounts" | "settings";

export interface RouteState {
  route: Route;
  instanceId?: string;
  /** Browse deep-link: which catalogue section is open. */
  browseType?: string;
  browseProject?: string;
  /** World preview deep-link: which seed to generate. */
  worldSeed?: number;
}

export function parseHash(hash: string): RouteState {
  const clean = hash.replace(/^#\/?/, "");
  const [path, query = ""] = clean.split("?");
  const params = new URLSearchParams(query);
  const [root, id] = path.split("/");
  const route: Route = (["instances", "instance", "browse", "world", "news", "accounts", "settings"] as Route[]).includes(
    root as Route,
  )
    ? (root as Route)
    : "instances";
  return {
    route,
    instanceId: route === "instance" ? id : undefined,
    browseType: params.get("type") ?? undefined,
    browseProject: params.get("project") ?? undefined,
    worldSeed: route === "world" && params.get("seed") && Number.isFinite(Number(params.get("seed")))
      ? Number(params.get("seed"))
      : undefined,
  };
}

export function toHash(state: RouteState): string {
  switch (state.route) {
    case "instance":
      return `#/instance/${state.instanceId ?? ""}`;
    case "world":
      return state.worldSeed !== undefined ? `#/world?seed=${state.worldSeed}` : "#/world";
    case "browse": {
      const p = new URLSearchParams();
      if (state.browseType) p.set("type", state.browseType);
      if (state.browseProject) p.set("project", state.browseProject);
      const qs = p.toString();
      return `#/browse${qs ? `?${qs}` : ""}`;
    }
    default:
      return `#/${state.route}`;
  }
}
