import { useCallback, useEffect, useMemo, useState } from "react";
import { Icon, type IconName } from "../lib/Icons";
import {
  fetchCatalogVersions,
  searchCatalog,
  type CatalogResponse,
} from "../lib/api";
import { LOADER_COLORS, LOADER_LABELS, compactNumber, relativeTime } from "../lib/format";
import { resourceFromVersion, useStore } from "../lib/store";
import type { CatalogHit, CatalogType, CatalogVersion, Instance, Source } from "../lib/types";
import { Modal, SourceNote, Tile, EmptyState, SkeletonCards } from "../components/Ui";

const SECTIONS: { type: CatalogType; label: string; icon: IconName; blurb: string }[] = [
  { type: "modpack", label: "Modpacks", icon: "box", blurb: "Complete, ready-to-play setups" },
  { type: "mod", label: "Mods", icon: "gamepad", blurb: "Gameplay changes and libraries" },
  { type: "resourcepack", label: "Resource packs", icon: "layer", blurb: "Retexture the whole game" },
  { type: "shader", label: "Shaders", icon: "sparkles", blurb: "Lighting and atmosphere" },
  { type: "datapack", label: "Data packs", icon: "terminal", blurb: "Recipes, loot, world rules" },
];

const SORTS: { value: string; label: string }[] = [
  { value: "relevance", label: "Relevance" },
  { value: "downloads", label: "Downloads" },
  { value: "follows", label: "Followers" },
  { value: "newest", label: "Newest" },
  { value: "updated", label: "Recently updated" },
];

const LOADER_FILTERS = ["fabric", "forge", "neoforge", "quilt"];

export function BrowseScreen({
  initialType,
  initialProject,
  openInstall,
  onOpenInstance,
}: {
  initialType?: string;
  initialProject?: string;
  openInstall: (pack: CatalogHit) => void;
  onOpenInstance: (id: string) => void;
}) {
  const { state, pushToast, dispatch } = useStore();
  const [type, setType] = useState<CatalogType>(
    (SECTIONS.find((s) => s.type === initialType)?.type ?? "modpack") as CatalogType,
  );
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [mc, setMc] = useState("");
  const [loader, setLoader] = useState("");
  const [sort, setSort] = useState("relevance");
  const [data, setData] = useState<CatalogResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<{ hit: CatalogHit; source: Source } | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query), 260);
    return () => clearTimeout(t);
  }, [query]);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    searchCatalog({
      q: debounced,
      type,
      mc: mc || undefined,
      loader: loader || undefined,
      sort,
      limit: 24,
    })
      .then((r) => setData(r))
      .catch((e) => setError(String(e.message || e)))
      .finally(() => setLoading(false));
  }, [debounced, type, mc, loader, sort]);

  useEffect(load, [load]);

  // Deep-link: #/browse?project=slug opens the detail panel once results land.
  useEffect(() => {
    if (!initialProject || !data) return;
    const hit = data.hits.find((h) => h.projectId === initialProject || h.slug === initialProject);
    if (hit && detail?.hit.projectId !== hit.projectId) setDetail({ hit, source: data.source });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialProject, data]);

  const share = (hit: CatalogHit) => {
    const url = `${location.origin}${location.pathname}#/browse?type=${hit.type}&project=${hit.projectId}`;
    navigator.clipboard?.writeText(url).then(
      () => pushToast({ tone: "ok", title: "Link copied", detail: url }),
      () => pushToast({ tone: "warn", title: "Could not copy", detail: url }),
    );
  };

  return (
    <div className="content-inner" data-wide="true">
      <div className="hstack" style={{ marginBottom: 14, flexWrap: "wrap", gap: 10 }}>
        <div>
          <h2 style={{ fontSize: 19, fontWeight: 720, letterSpacing: "-0.02em" }}>Browse</h2>
          <p className="small muted" style={{ marginTop: 2 }}>
            Modrinth catalogue — install straight into an instance
          </p>
        </div>
        <div className="grow" />
        <SourceNote source={data?.source} />
      </div>

      <div className="browse-layout">
        <div className="panel side-panel">
          <div>
            <div className="group-title">Content</div>
            <div className="stack">
              {SECTIONS.map((s) => (
                <button
                  key={s.type}
                  className="side-link"
                  data-active={type === s.type}
                  onClick={() => {
                    setType(s.type);
                    setLoader("");
                  }}
                >
                  <Icon name={s.icon} size={15} />
                  {s.label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="group-title">Loader</div>
            <div className="stack">
              <button className="side-link" data-active={!loader} onClick={() => setLoader("")}>
                Any loader
              </button>
              {(type === "shader" ? ["iris", "optifine", "canvas"] : LOADER_FILTERS).map((l) => (
                <button key={l} className="side-link" data-active={loader === l} onClick={() => setLoader(l)}>
                  <span className="dot" style={{ background: LOADER_COLORS[l] ?? "var(--text-mute)" }} />
                  {LOADER_LABELS[l] ?? (l === "iris" ? "Iris" : l === "optifine" ? "OptiFine" : l)}
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="group-title">Minecraft</div>
            <select className="select" value={mc} onChange={(e) => setMc(e.target.value)} style={{ height: 32 }}>
              <option value="">Any version</option>
              {["1.21.8", "1.21.4", "1.21.1", "1.20.1", "1.19.2", "1.18.2", "1.16.5", "1.12.2", "1.8.9"].map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          <div className="small muted" style={{ lineHeight: 1.55 }}>
            Installs go to an existing instance of the matching version, or you can create a new one from a modpack.
          </div>
        </div>

        <div>
          <div className="sticky-search">
            <div className="search">
              <Icon name="search" size={15} />
              <input
                className="input"
                placeholder={`Search ${SECTIONS.find((s) => s.type === type)?.label.toLowerCase()}…`}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <select className="select" style={{ width: 160, height: 34 }} value={sort} onChange={(e) => setSort(e.target.value)}>
              {SORTS.map((s) => (
                <option key={s.value} value={s.value}>
                  Sort: {s.label}
                </option>
              ))}
            </select>
            <button className="btn" data-size="icon" onClick={load} aria-label="Refresh">
              <Icon name="refresh" size={15} className={loading ? "spin" : undefined} />
            </button>
          </div>

          <div className="source-line">
            <Icon name="cloud" size={13} />
            {data ? `${data.total.toLocaleString()} results` : "Loading…"} ·{" "}
            {SECTIONS.find((s) => s.type === type)?.blurb}
            {mc && ` · ${mc}`}
            {loader && ` · ${LOADER_LABELS[loader] ?? loader}`}
          </div>

          {loading && !data ? (
            <SkeletonCards count={6} />
          ) : error ? (
            <EmptyState icon="cloud" title="Catalogue unavailable" body={error} />
          ) : !data?.hits.length ? (
            <EmptyState
              icon="search"
              title="Nothing matches"
              body="Try a different search term, or clear the version and loader filters."
              action={
                <button
                  className="btn"
                  onClick={() => {
                    setQuery("");
                    setMc("");
                    setLoader("");
                  }}
                >
                  Clear filters
                </button>
              }
            />
          ) : (
            <div className="catalog-grid">
              {data.hits.map((hit, i) => (
                <button
                  key={hit.projectId}
                  className="catalog-card"
                  style={{ animationDelay: `${Math.min(i, 12) * 22}ms` }}
                  onClick={() => setDetail({ hit, source: data.source })}
                >
                  <div className="head">
                    <Tile
                      label={hit.iconSeed ?? hit.title.slice(0, 2).toUpperCase()}
                      image={hit.iconUrl || undefined}
                      accent={hit.accent}
                    />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="title truncate">{hit.title}</div>
                      <div className="author">by {hit.author}</div>
                    </div>
                    {hit.type === "modpack" && (
                      <span className="badge" data-tone="accent">
                        <Icon name="box" size={11} />
                        Pack
                      </span>
                    )}
                  </div>
                  <p className="desc">{hit.description}</p>
                  <div className="foot">
                    <Icon name="download" size={12} />
                    {compactNumber(hit.downloads)}
                    <span style={{ opacity: 0.4 }}>·</span>
                    <Icon name="star" size={12} />
                    {compactNumber(hit.follows)}
                    <span className="spacer" />
                    {hit.versions.slice(0, 2).map((v) => (
                      <span key={v} className="tag">
                        {v}
                      </span>
                    ))}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {detail && (
        <ProjectDetail
          hit={detail.hit}
          source={detail.source}
          instances={state.instances}
          onClose={() => setDetail(null)}
          onShare={() => share(detail.hit)}
          onInstallPack={() => {
            const hit = detail.hit;
            setDetail(null);
            openInstall(hit);
          }}
          onInstallToInstance={(instance, version) => {
            const resource = resourceFromVersion(detail.hit, version, kindFor(detail.hit.type));
            dispatch({ type: "add-resource", instanceId: instance.id, resource });
            pushToast({
              tone: "ok",
              title: "Installed",
              detail: `${detail.hit.title} ${version.versionNumber} → ${instance.name}`,
            });
            setDetail(null);
            onOpenInstance(instance.id);
          }}
        />
      )}
    </div>
  );
}

function kindFor(type: CatalogType) {
  if (type === "shader") return "shader" as const;
  if (type === "resourcepack") return "resourcepack" as const;
  return "mod" as const;
}

function ProjectDetail({
  hit,
  source,
  instances,
  onClose,
  onInstallPack,
  onInstallToInstance,
  onShare,
}: {
  hit: CatalogHit;
  source: Source;
  instances: Instance[];
  onClose: () => void;
  onInstallPack: () => void;
  onInstallToInstance: (instance: Instance, version: CatalogVersion) => void;
  onShare: () => void;
}) {
  const [versions, setVersions] = useState<CatalogVersion[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [target, setTarget] = useState<string>("");

  const compatible = useMemo(
    () =>
      instances.filter((i) => {
        if (!hit.versions.length) return true;
        if (!hit.versions.includes(i.mcVersion)) return false;
        if (["mod", "modpack"].includes(hit.type) && hit.loaders.length) {
          return hit.loaders.includes(i.loader) || i.loader === "vanilla";
        }
        return true;
      }),
    [instances, hit],
  );

  useEffect(() => {
    let alive = true;
    fetchCatalogVersions(hit.projectId, {})
      .then((r) => {
        if (!alive) return;
        setVersions(r.versions);
        setSelected(r.versions[0]?.id ?? null);
      })
      .catch(() => alive && setVersions([]));
    return () => {
      alive = false;
    };
  }, [hit.projectId]);

  useEffect(() => {
    if (!target && compatible[0]) setTarget(compatible[0].id);
  }, [compatible, target]);

  const chosen = versions?.find((v) => v.id === selected) ?? null;
  const targetInstance = instances.find((i) => i.id === target) ?? null;

  return (
    <Modal
      size="lg"
      title={hit.title}
      subtitle={`by ${hit.author} · ${hit.type}`}
      onClose={onClose}
      footer={
        <>
          <SourceNote source={source} />
          <div className="grow" />
          <button className="btn" data-variant="ghost" onClick={onShare}>
            <Icon name="copy" size={14} />
            Share
          </button>
          {hit.type === "modpack" ? (
            <button className="btn" data-variant="primary" onClick={onInstallPack}>
              <Icon name="box" size={14} />
              Install modpack
            </button>
          ) : (
            <>
              {compatible.length > 0 && (
                <select
                  className="select"
                  style={{ width: 200, height: 34 }}
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                >
                  {compatible.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name} ({i.mcVersion})
                    </option>
                  ))}
                </select>
              )}
              <button
                className="btn"
                data-variant="primary"
                disabled={!chosen || !targetInstance}
                onClick={() => {
                  if (!versions || !targetInstance) return;
                  // Prefer a build that actually matches the target instance.
                  const match =
                    versions.find(
                      (v) =>
                        v.gameVersions.includes(targetInstance.mcVersion) &&
                        (!v.loaders.length ||
                          v.loaders.includes(targetInstance.loader) ||
                          targetInstance.loader === "vanilla"),
                    ) ?? chosen;
                  if (match) onInstallToInstance(targetInstance, match);
                }}
              >
                <Icon name="download" size={14} />
                Install
              </button>
            </>
          )}
        </>
      }
    >
      <div style={{ display: "flex", gap: 16, alignItems: "flex-start", flexWrap: "wrap" }}>
        <Tile
          label={hit.iconSeed ?? hit.title.slice(0, 2).toUpperCase()}
          image={hit.iconUrl || undefined}
          accent={hit.accent}
          size="xl"
        />
        <div style={{ flex: 1, minWidth: 220 }}>
          <div className="hstack" style={{ gap: 6, flexWrap: "wrap" }}>
            <span className="badge" data-tone="accent">
              {hit.type}
            </span>
            {hit.loaders.map((l) => (
              <span key={l} className="badge">
                <span className="dot" style={{ background: LOADER_COLORS[l] ?? "var(--text-mute)" }} />
                {LOADER_LABELS[l] ?? l}
              </span>
            ))}
          </div>
          <div className="hstack small muted" style={{ gap: 14, marginTop: 10, flexWrap: "wrap" }}>
            <span>
              <Icon name="download" size={12} /> {compactNumber(hit.downloads)} downloads
            </span>
            <span>
              <Icon name="star" size={12} /> {compactNumber(hit.follows)}
            </span>
            <span>
              <Icon name="gamepad" size={12} /> {hit.versions.slice(0, 4).join(", ")}
            </span>
          </div>
        </div>
      </div>

      <p className="soft" style={{ fontSize: 13, lineHeight: 1.65 }}>
        {hit.description}
      </p>

      <div>
        <div className="section-title">Versions</div>
        {!versions ? (
          <div className="shimmer" style={{ height: 76 }} />
        ) : versions.length === 0 ? (
          <p className="small muted">No published versions found.</p>
        ) : (
          <div className="vstack" style={{ gap: 6, maxHeight: 240, overflow: "auto" }}>
            {versions.slice(0, 25).map((v) => (
              <label
                key={v.id}
                className="res-row"
                style={{
                  cursor: "pointer",
                  borderColor: selected === v.id ? "color-mix(in srgb, var(--accent) 48%, var(--border))" : undefined,
                  background: selected === v.id ? "color-mix(in srgb, var(--accent) 8%, var(--surface))" : undefined,
                }}
              >
                <input
                  type="radio"
                  name="version"
                  checked={selected === v.id}
                  onChange={() => setSelected(v.id)}
                  style={{ accentColor: "var(--accent)" }}
                />
                <div className="body">
                  <div className="name">{v.versionNumber}</div>
                  <div className="small muted">
                    {v.gameVersions.slice(0, 5).join(", ")} · {v.loaders.join(", ")} · {relativeTime(v.datePublished)}
                  </div>
                </div>
                {v.versionType !== "release" && (
                  <span className="badge" data-tone="warn">
                    {v.versionType}
                  </span>
                )}
              </label>
            ))}
          </div>
        )}
      </div>

      {hit.type !== "modpack" && (
        <div className="panel" style={{ padding: 12, background: "var(--surface-2)" }}>
          {compatible.length ? (
            <div className="small soft">
              Compatible instances: <b>{compatible.map((i) => i.name).join(", ")}</b>
            </div>
          ) : (
            <div className="small warn">
              No instances match this project's game version {hit.versions.slice(0, 1)}. Create one first, or change the
              version filter.
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
