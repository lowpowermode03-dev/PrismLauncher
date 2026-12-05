import type {
  CatalogHit,
  CatalogType,
  CatalogVersion,
  LoaderFlavour,
  LoaderVersion,
  NewsPost,
  Source,
  VersionGroup,
} from "./types";

async function get<T>(path: string): Promise<T> {
  const res = await fetch(path, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`${path} -> ${res.status}`);
  return (await res.json()) as T;
}

export interface MinecraftVersionsResponse {
  versions: { id: string; type: string; releaseTime: string; url?: string }[];
  latest: { release: string; snapshot: string };
  tree: VersionGroup[];
  source: Source;
}

export function fetchMinecraftVersions() {
  return get<MinecraftVersionsResponse>("/api/minecraft/versions");
}

export function fetchLoaderVersions(flavour: LoaderFlavour, mc: string) {
  return get<{
    flavour: LoaderFlavour;
    name: string;
    mc: string;
    loaders: LoaderVersion[];
    source: Source;
  }>(`/api/loaders?flavour=${encodeURIComponent(flavour)}&mc=${encodeURIComponent(mc)}`);
}

export interface CatalogResponse {
  hits: CatalogHit[];
  total: number;
  source: Source;
}

export function searchCatalog(params: {
  q?: string;
  type: CatalogType;
  mc?: string;
  loader?: string;
  sort?: string;
  limit?: number;
  offset?: number;
}) {
  const qs = new URLSearchParams();
  if (params.q) qs.set("q", params.q);
  qs.set("type", params.type);
  if (params.mc) qs.set("mc", params.mc);
  if (params.loader) qs.set("loader", params.loader);
  if (params.sort) qs.set("sort", params.sort);
  if (params.limit) qs.set("limit", String(params.limit));
  if (params.offset) qs.set("offset", String(params.offset));
  return get<CatalogResponse>(`/api/catalog?${qs.toString()}`);
}

export function fetchCatalogVersions(projectId: string, opts: { mc?: string; loader?: string } = {}) {
  const qs = new URLSearchParams({ project: projectId });
  if (opts.mc) qs.set("mc", opts.mc);
  if (opts.loader) qs.set("loader", opts.loader);
  return get<{ versions: CatalogVersion[]; source: Source }>(`/api/catalog/versions?${qs.toString()}`);
}

export function fetchNews() {
  return get<{ posts: NewsPost[]; source: Source }>("/api/news");
}
