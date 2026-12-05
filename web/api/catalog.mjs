/**
 * Prism Web API middleware.
 *
 * The browser port keeps every network call on the server so that:
 *  - there is no CORS wrangling with Mojang / Modrinth / Fabric,
 *  - a single place can normalise the different APIs,
 *  - the app still boots with a fully usable catalogue when the sandbox (or
 *    the user's machine) has no internet: we transparently fall back to the
 *    bundled snapshot in ./fixtures.
 *
 * Mounted by vite.config.ts (dev + preview) and by server.mjs (production).
 */
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURES = join(HERE, "fixtures");

const UPSTREAMS = {
  versions: "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json",
  modrinthSearch: "https://api.modrinth.com/v2/search",
  modrinthProject: "https://api.modrinth.com/v2/project",
  fabric: "https://meta.fabricmc.net/v2/versions/loader",
  forge: "https://maven.minecraftforge.net/net/minecraftforge/forge/maven-metadata.xml",
  quilt: "https://meta.quiltmc.org/v3/versions/loader",
  neoforge: "https://maven.neoforged.net/releases/net/neoforged/neoforge/maven-metadata.xml",
};

const UA = "PrismWeb/0.1 (+https://prismlauncher.org)";
const TIMEOUT_MS = 6000;

/** fetch with timeout; throws on non-2xx so callers can fall back. */
async function getJson(url, { method = "GET", body, headers = {} } = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method,
      body,
      headers: { "User-Agent": UA, Accept: "application/json", ...headers },
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    return { data: await res.json(), source: "live" };
  } finally {
    clearTimeout(t);
  }
}

async function getText(url) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": UA },
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    return await res.text();
  } finally {
    clearTimeout(t);
  }
}

async function fixture(name) {
  const raw = await readFile(join(FIXTURES, name), "utf8");
  return JSON.parse(raw);
}

/* -------------------------------------------------------------------------- */
/* Version manifest (Minecraft)                                                */
/* -------------------------------------------------------------------------- */

// Snapshot of piston-meta taken 2026-12; used when piston-meta is unreachable.
async function minecraftManifest() {
  try {
    const { data, source } = await getJson(UPSTREAMS.versions);
    const versions = (data.versions || []).map((v) => ({
      id: v.id,
      type: v.type,
      releaseTime: v.releaseTime,
      url: v.url,
    }));
    return { versions, latest: data.latest, source };
  } catch {
    const data = await fixture("minecraft-versions.json");
    return { versions: data.versions, latest: data.latest, source: "snapshot" };
  }
}

/** Group the raw manifest into the flattened tree Prism shows in its combobox. */
function versionTree(manifest) {
  const releases = manifest.versions.filter((v) => v.type === "release");
  const snapshots = manifest.versions.filter((v) => v.type === "snapshot");
  const oldBeta = manifest.versions.filter((v) => v.type === "old_beta");
  const oldAlpha = manifest.versions.filter((v) => v.type === "old_alpha");
  return [
    { label: "Latest release", versions: releases.slice(0, 1) },
    { label: "Latest snapshot", versions: snapshots.slice(0, 1) },
    { label: "Releases", versions: releases },
    {
      label: "Snapshots",
      versions: snapshots.slice(0, 120),
    },
    { label: "Old beta", versions: oldBeta },
    { label: "Old alpha", versions: oldAlpha },
  ];
}

/* -------------------------------------------------------------------------- */
/* Mod loaders                                                                 */
/* -------------------------------------------------------------------------- */

function parseMavenMetadata(xml) {
  const out = [];
  const re = /<version>([^<]+)<\/version>/g;
  let m;
  while ((m = re.exec(xml))) out.push(m[1]);
  return out.reverse();
}

async function fabricLoaders(mc) {
  const tryUrls = [
    `${UPSTREAMS.fabric}/${mc}`,
    `${UPSTREAMS.fabric}`,
  ];
  for (const url of tryUrls) {
    try {
      const { data } = await getJson(url);
      const list = Array.isArray(data) ? data : [];
      const loaders = list
        .filter((l) => l?.loader?.stable !== false)
        .map((l) => ({ version: l.loader.version, stable: !!l.loader.stable }));
      if (loaders.length) return { loaders: loaders.slice(0, 40), source: "live" };
    } catch {
      /* try next */
    }
  }
  const snap = await fixture("loaders.json");
  return { loaders: snap.fabric, source: "snapshot" };
}

async function quiltLoaders(mc) {
  try {
    const { data } = await getJson(`${UPSTREAMS.quilt}/${mc}`);
    const loaders = (data || []).map((l) => ({
      version: l.loader?.version ?? l.version,
      stable: !(l.loader?.version ?? "").includes("beta"),
    }));
    if (loaders.length) return { loaders: loaders.slice(0, 40), source: "live" };
  } catch {
    /* fall through */
  }
  const snap = await fixture("loaders.json");
  return { loaders: snap.quilt, source: "snapshot" };
}

async function forgeLoaders(mc, flavour) {
  const url = flavour === "neo" ? UPSTREAMS.neoforge : UPSTREAMS.forge;
  try {
    const xml = await getText(url);
    const all = parseMavenMetadata(xml);
    const prefix = flavour === "neo" ? `${mc.split(".").slice(0, 2).join(".")}.` : `${mc}-`;
    const versions = all
      .filter((v) => v.startsWith(prefix))
      .map((v) => ({ version: v.slice(prefix.length), stable: true }));
    if (versions.length) return { loaders: versions.slice(0, 40), source: "live" };
  } catch {
    /* fall through */
  }
  const snap = await fixture("loaders.json");
  return { loaders: snap[flavour === "neo" ? "neoforge" : "forge"], source: "snapshot" };
}

const LOADERS = {
  vanilla: { name: "Vanilla", supports: () => true },
  fabric: { name: "Fabric", supports: () => true },
  quilt: { name: "Quilt", supports: () => true },
  forge: { name: "Forge", supports: () => true },
  neoforge: { name: "NeoForge", supports: (mc) => /^1\.(2[01]|[0-9]{2})/.test(mc) },
};

async function loaderVersions(flavour, mc) {
  if (flavour === "fabric") return fabricLoaders(mc);
  if (flavour === "quilt") return quiltLoaders(mc);
  if (flavour === "forge") return forgeLoaders(mc, "forge");
  if (flavour === "neoforge") return forgeLoaders(mc, "neo");
  return { loaders: [], source: "live" };
}

/* -------------------------------------------------------------------------- */
/* Modrinth                                                                    */
/* -------------------------------------------------------------------------- */

const PROJECT_TYPES = ["mod", "modpack", "resourcepack", "shader", "datapack"];

function normaliseHit(hit, type) {
  return {
    projectId: hit.project_id,
    slug: hit.slug,
    title: hit.title,
    author: hit.author,
    description: hit.description,
    iconUrl: hit.icon_url,
    downloads: hit.downloads,
    follows: hit.follows,
    categories: hit.display_categories?.length ? hit.display_categories : hit.categories || [],
    versions: hit.versions || [],
    loaders: hit.categories?.filter((c) => ["fabric", "forge", "quilt", "neoforge"].includes(c)) || [],
    type,
  };
}

async function modrinthSearch({ q, type = "mod", mc, loader, limit = 20, offset = 0, sort = "relevance" }) {
  const facets = [];
  if (PROJECT_TYPES.includes(type)) facets.push([`project_type:${type}`]);
  if (mc) facets.push([`versions:${mc}`]);
  if (loader) facets.push([`categories:${loader}`]);

  const url = new URL(UPSTREAMS.modrinthSearch);
  url.searchParams.set("query", q || "");
  url.searchParams.set("limit", String(limit));
  url.searchParams.set("offset", String(offset));
  url.searchParams.set("index", sort);
  if (facets.length) url.searchParams.set("facets", JSON.stringify(facets));

  try {
    const { data, source } = await getJson(url.toString());
    return {
      hits: (data.hits || []).map((h) => normaliseHit(h, type)),
      total: data.total_hits ?? 0,
      source,
    };
  } catch {
    const snap = await fixture("modrinth.json");
    const needle = (q || "").toLowerCase();
    const hits = snap.hits
      .filter((h) => h.type === type)
      .filter((h) => (mc ? h.versions.includes(mc) || h.versions.length === 0 : true))
      .filter((h) => (loader ? h.loaders.includes(loader) : true))
      .filter(
        (h) =>
          !needle ||
          h.title.toLowerCase().includes(needle) ||
          h.description.toLowerCase().includes(needle),
      );
    return { hits, total: hits.length, source: "snapshot" };
  }
}

async function modrinthVersions(projectId, { mc, loader } = {}) {
  const url = new URL(`${UPSTREAMS.modrinthProject}/${projectId}/version`);
  if (mc) url.searchParams.set("game_versions", JSON.stringify([mc]));
  if (loader) url.searchParams.set("loaders", JSON.stringify([loader]));
  try {
    const { data, source } = await getJson(url.toString());
    const versions = (data || []).map((v) => ({
      id: v.id,
      name: v.name,
      versionNumber: v.version_number,
      versionType: v.version_type,
      gameVersions: v.game_versions,
      loaders: v.loaders,
      downloads: v.downloads,
      datePublished: v.date_published,
      dependencies: v.dependencies,
      files: (v.files || []).map((f) => ({
        url: f.url,
        filename: f.filename,
        size: f.size,
        primary: f.primary,
        hashes: f.hashes,
      })),
    }));
    return { versions, source };
  } catch {
    const snap = await fixture("modrinth.json");
    const project = snap.hits.find((h) => h.projectId === projectId || h.slug === projectId);
    if (!project) return { versions: [], source: "snapshot" };
    return { versions: project.versionList || [], source: "snapshot" };
  }
}

async function modrinthProject(projectId) {
  try {
    const { data, source } = await getJson(`${UPSTREAMS.modrinthProject}/${projectId}`);
    return {
      project: {
        projectId: data.id,
        slug: data.slug,
        title: data.title,
        description: data.description,
        body: data.body,
        iconUrl: data.icon_url,
        downloads: data.downloads,
        follows: data.followers,
        categories: data.categories,
        loaders: data.loaders,
        gameVersions: data.game_versions,
        sourceUrl: data.source_url,
        issuesUrl: data.issues_url,
        type: data.project_type,
      },
      source,
    };
  } catch {
    const snap = await fixture("modrinth.json");
    const project = snap.hits.find((h) => h.projectId === projectId || h.slug === projectId);
    return { project, source: "snapshot" };
  }
}

/* -------------------------------------------------------------------------- */
/* News                                                                        */
/* -------------------------------------------------------------------------- */

async function news() {
  try {
    const { data, source } = await getJson("https://prismlauncher.org/api/v1/news");
    return { posts: data, source };
  } catch {
    const snap = await fixture("news.json");
    return { posts: snap.posts, source: "snapshot" };
  }
}

/* -------------------------------------------------------------------------- */
/* Router                                                                      */
/* -------------------------------------------------------------------------- */

function send(res, status, payload, req) {
  // Trim heavy version strings (up to 1000 releases × ~120 bytes each) so the
  // wizard payload stays small; the UI only needs id/type/date for the picker.
  let data = payload;
  if (payload && Array.isArray(payload.versions) && payload.tree) {
    data = {
      ...payload,
      versions: payload.versions.map((v) => ({ id: v.id, type: v.type, releaseTime: v.releaseTime })),
      tree: payload.tree.map((group) => ({
        ...group,
        versions: group.versions.map((v) => ({ id: v.id, type: v.type, releaseTime: v.releaseTime })),
      })),
    };
  }
  const body = JSON.stringify(data);
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(body);
}

export function catalogApi() {
  return async function handler(req, res, next) {
    const url = new URL(req.url || "/", "http://localhost");
    if (!url.pathname.startsWith("/api/")) return next();

    try {
      switch (url.pathname) {
        case "/api/health":
          return send(res, 200, { ok: true, service: "prism-web", version: "0.1.0" });

        case "/api/minecraft/versions": {
          const manifest = await minecraftManifest();
          return send(res, 200, {
            ...manifest,
            tree: versionTree(manifest),
            source: manifest.source,
          });
        }

        case "/api/loaders": {
          const mc = url.searchParams.get("mc") || "1.21.4";
          const flavour = url.searchParams.get("flavour") || "fabric";
          if (!LOADERS[flavour]) return send(res, 400, { error: "unknown loader" });
          const result = await loaderVersions(flavour, mc);
          return send(res, 200, {
            flavour,
            name: LOADERS[flavour].name,
            mc,
            ...result,
          });
        }

        case "/api/catalog": {
          const type = url.searchParams.get("type") || "mod";
          const result = await modrinthSearch({
            q: url.searchParams.get("q") || "",
            type,
            mc: url.searchParams.get("mc") || undefined,
            loader: url.searchParams.get("loader") || undefined,
            limit: Number(url.searchParams.get("limit") || 20),
            offset: Number(url.searchParams.get("offset") || 0),
            sort: url.searchParams.get("sort") || "relevance",
          });
          return send(res, 200, result);
        }

        case "/api/catalog/versions": {
          const id = url.searchParams.get("project");
          if (!id) return send(res, 400, { error: "project required" });
          const result = await modrinthVersions(id, {
            mc: url.searchParams.get("mc") || undefined,
            loader: url.searchParams.get("loader") || undefined,
          });
          return send(res, 200, result);
        }

        case "/api/catalog/project": {
          const id = url.searchParams.get("project");
          if (!id) return send(res, 400, { error: "project required" });
          const result = await modrinthProject(id);
          return send(res, 200, result);
        }

        case "/api/news": {
          const result = await news();
          return send(res, 200, result);
        }

        default:
          return send(res, 404, { error: "not found" });
      }
    } catch (err) {
      return send(res, 500, { error: String(err?.message || err) });
    }
  };
}
