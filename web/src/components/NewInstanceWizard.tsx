import { useEffect, useMemo, useState } from "react";
import { Icon } from "../lib/Icons";
import { fetchLoaderVersions, fetchMinecraftVersions, searchCatalog, type MinecraftVersionsResponse } from "../lib/api";
import { LOADER_COLORS, LOADER_LABELS, accentFor, compactNumber, memoryLabel } from "../lib/format";
import { instanceFromCatalog, useStore } from "../lib/store";
import type { CatalogHit, LoaderFlavour, LoaderVersion } from "../lib/types";
import { Modal, SourceNote, Tile } from "./Ui";

const LOADERS: LoaderFlavour[] = ["vanilla", "fabric", "quilt", "forge", "neoforge"];

export function NewInstanceWizard({
  onClose,
  onCreated,
  initialPack,
}: {
  onClose: () => void;
  onCreated: (id: string) => void;
  initialPack?: CatalogHit | null;
}) {
  const { state, dispatch, pushToast } = useStore();
  const [step, setStep] = useState(0);
  const [name, setName] = useState(initialPack ? initialPack.title : "");
  const [group, setGroup] = useState("Default");
  const [mcVersion, setMcVersion] = useState("1.21.8");
  const [loader, setLoader] = useState<LoaderFlavour>("fabric");
  const [loaderVersion, setLoaderVersion] = useState<string | null>(null);
  const [memory, setMemory] = useState(state.settings.defaultMemoryMb);

  const [manifest, setManifest] = useState<MinecraftVersionsResponse | null>(null);
  const [manifestError, setManifestError] = useState(false);
  const [loaders, setLoaders] = useState<LoaderVersion[]>([]);
  const [loadingLoaders, setLoadingLoaders] = useState(false);
  const [loaderSource, setLoaderSource] = useState<"live" | "snapshot" | null>(null);
  const [showAllVersions, setShowAllVersions] = useState(state.settings.showSnapshots);
  const [packs, setPacks] = useState<CatalogHit[] | null>(null);
  const [packQuery, setPackQuery] = useState("");

  // Manifest on mount.
  useEffect(() => {
    let alive = true;
    fetchMinecraftVersions()
      .then((m) => alive && setManifest(m))
      .catch(() => alive && setManifestError(true));
    return () => {
      alive = false;
    };
  }, []);

  // Loader list whenever the MC version or flavour changes.
  useEffect(() => {
    if (loader === "vanilla") {
      setLoaders([]);
      setLoaderVersion(null);
      return;
    }
    let alive = true;
    setLoadingLoaders(true);
    fetchLoaderVersions(loader, mcVersion)
      .then((r) => {
        if (!alive) return;
        setLoaders(r.loaders);
        setLoaderSource(r.source);
        setLoaderVersion(r.loaders[0]?.version ?? null);
      })
      .catch(() => alive && setLoaders([]))
      .finally(() => alive && setLoadingLoaders(false));
    return () => {
      alive = false;
    };
  }, [loader, mcVersion]);

  // Modpack list for the "from modpack" path.
  useEffect(() => {
    if (step !== 1 || !initialPack) return;
    let alive = true;
    searchCatalog({ type: "modpack", mc: mcVersion, limit: 8 })
      .then((r) => alive && setPacks(r.hits))
      .catch(() => alive && setPacks([]));
    return () => {
      alive = false;
    };
  }, [step, mcVersion, initialPack]);

  const releaseGroups = useMemo(() => {
    if (!manifest) return [];
    const releases = manifest.tree.find((g) => g.label === "Releases")?.versions ?? [];
    const snapshots = manifest.tree.find((g) => g.label === "Snapshots")?.versions ?? [];
    const list = showAllVersions ? [...releases, ...snapshots] : releases;
    return list;
  }, [manifest, showAllVersions]);

  const steps = initialPack ? ["Pack", "Version", "Details"] : ["Version", "Loader", "Details"];

  const canNext = step === 0 ? !!mcVersion : step === 1 ? loader === "vanilla" || !!loaderVersion : !!name.trim();

  const create = () => {
    const instance = instanceFromCatalog({
      name: name.trim() || `${LOADER_LABELS[loader]} ${mcVersion}`,
      group,
      mcVersion,
      loader,
      loaderVersion,
      memoryMb: memory,
      source: initialPack ?? undefined,
    });
    dispatch({ type: "add-instance", instance });
    pushToast({
      tone: "ok",
      title: "Instance created",
      detail: `${instance.name} · ${instance.mcVersion} ${LOADER_LABELS[instance.loader]}`,
    });
    onCreated(instance.id);
  };

  return (
    <Modal
      size="lg"
      title={initialPack ? `Install ${initialPack.title}` : "New instance"}
      subtitle={`Step ${step + 1} of ${steps.length} · ${steps[step]}`}
      icon="plus"
      onClose={onClose}
      footer={
        <>
          <div className="hstack small muted">
            <span className="dot" style={{ background: LOADER_COLORS[loader] }} />
            {mcVersion} · {LOADER_LABELS[loader]}
            {loaderVersion ? ` ${loaderVersion}` : ""}
          </div>
          <div className="grow" />
          {step > 0 && (
            <button className="btn" onClick={() => setStep((s) => s - 1)}>
              <Icon name="chevron-left" size={15} />
              Back
            </button>
          )}
          {step < steps.length - 1 ? (
            <button className="btn" data-variant="primary" disabled={!canNext} onClick={() => setStep((s) => s + 1)}>
              Continue
              <Icon name="chevron-right" size={15} />
            </button>
          ) : (
            <button className="btn" data-variant="primary" disabled={!canNext} onClick={create}>
              <Icon name="check" size={15} />
              Create instance
            </button>
          )}
        </>
      }
    >
      <div>
        {/* Progress pills */}
        <div className="hstack" style={{ gap: 6, marginBottom: 16 }}>
          {steps.map((s, i) => (
            <div key={s} className="hstack" style={{ gap: 6 }}>
              <span
                className="badge"
                data-tone={i === step ? "accent" : i < step ? "ok" : undefined}
                style={{ height: 22 }}
              >
                {i < step ? <Icon name="check" size={11} /> : i + 1}
                {s}
              </span>
              {i < steps.length - 1 && <span className="muted" style={{ fontSize: 11 }}>→</span>}
            </div>
          ))}
        </div>

        {/* Step 0 — Minecraft version */}
        {step === 0 && (
          <div className="vstack" style={{ gap: 14 }}>
            <div className="hstack">
              <div className="field grow">
                <label>Minecraft version</label>
                <select className="select" value={mcVersion} onChange={(e) => setMcVersion(e.target.value)}>
                  {manifest
                    ? releaseGroups.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.id} {v.type === "snapshot" ? "(snapshot)" : v.type === "release" ? "(release)" : ""}
                        </option>
                      ))
                    : ["1.21.8", "1.21.4", "1.20.1", "1.18.2", "1.8.9", "1.7.10"].map((v) => (
                        <option key={v} value={v}>
                          {v}
                        </option>
                      ))}
                </select>
              </div>
              <button
                className="btn"
                style={{ marginTop: 22 }}
                onClick={() => setShowAllVersions((v) => !v)}
              >
                <Icon name="layer" size={14} />
                {showAllVersions ? "Releases only" : "Include snapshots"}
              </button>
            </div>
            <div className="hstack small muted" style={{ gap: 8 }}>
              <Icon name="cloud" size={13} />
              Version manifest
              <SourceNote source={manifest?.source ?? (manifestError ? "snapshot" : undefined)} />
              {manifest?.latest && <span className="muted">latest release {manifest.latest.release}</span>}
            </div>
            <div className="panel" style={{ padding: 12, background: "var(--surface-2)" }}>
              <div className="hstack" style={{ gap: 8, marginBottom: 8 }}>
                <Icon name="gamepad" size={14} />
                <b style={{ fontSize: 12.5 }}>Recently popular</b>
              </div>
              <div className="hstack" style={{ gap: 6, flexWrap: "wrap" }}>
                {["1.21.8", "1.21.4", "1.21.1", "1.20.1", "1.19.2", "1.18.2", "1.16.5", "1.12.2", "1.8.9"].map((v) => (
                  <button key={v} className="chip" data-active={mcVersion === v} onClick={() => setMcVersion(v)}>
                    {v}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Step 1 — loader (or modpack versions when installing a pack) */}
        {step === 1 && !initialPack && (
          <div className="vstack" style={{ gap: 14 }}>
            <div>
              <label className="section-title">Mod loader</label>
              <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8 }}>
                {LOADERS.map((l) => (
                  <button
                    key={l}
                    onClick={() => setLoader(l)}
                    className="panel"
                    style={{
                      padding: "11px 12px",
                      textAlign: "left",
                      borderColor: loader === l ? `color-mix(in srgb, ${LOADER_COLORS[l]} 55%, transparent)` : undefined,
                      background:
                        loader === l
                          ? `color-mix(in srgb, ${LOADER_COLORS[l]} 12%, var(--surface))`
                          : "var(--surface)",
                    }}
                  >
                    <div className="hstack" style={{ gap: 7 }}>
                      <span className="dot" style={{ background: LOADER_COLORS[l] }} />
                      <b style={{ fontSize: 13 }}>{LOADER_LABELS[l]}</b>
                      {loader === l && <Icon name="check" size={13} style={{ marginLeft: "auto", color: LOADER_COLORS[l] }} />}
                    </div>
                    <div className="small muted" style={{ marginTop: 4 }}>
                      {l === "vanilla"
                        ? "No mods, pristine game"
                        : l === "fabric"
                          ? "Lightweight, fast updates"
                          : l === "quilt"
                            ? "Fabric-compatible fork"
                            : l === "forge"
                              ? "Classic modding standard"
                              : "Modern Forge fork"}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {loader !== "vanilla" && (
              <div className="field">
                <label>Loader version</label>
                <select
                  className="select"
                  value={loaderVersion ?? ""}
                  onChange={(e) => setLoaderVersion(e.target.value)}
                  disabled={loadingLoaders || !loaders.length}
                >
                  {loadingLoaders && <option>Loading {LOADER_LABELS[loader]} versions…</option>}
                  {!loadingLoaders && !loaders.length && <option>No builds for {mcVersion}</option>}
                  {loaders.map((l) => (
                    <option key={l.version} value={l.version}>
                      {l.version} {l.stable ? "" : "(beta)"}
                    </option>
                  ))}
                </select>
                <div className="hstack small muted" style={{ gap: 6 }}>
                  <Icon name="cloud" size={12} />
                  <span>
                    {loader === "fabric" ? "meta.fabricmc.net" : loader === "quilt" ? "meta.quiltmc.org" : "Maven metadata"}
                  </span>
                  <SourceNote source={loaderSource ?? undefined} />
                </div>
              </div>
            )}
          </div>
        )}

        {/* Step 1 with a pack — pick a pack build */}
        {step === 1 && initialPack && (
          <div className="vstack" style={{ gap: 12 }}>
            <div className="hstack panel" style={{ padding: 12, gap: 11 }}>
              <Tile label={initialPack.title.slice(0, 2)} accent={initialPack.accent} size="lg" />
              <div style={{ minWidth: 0 }}>
                <b style={{ fontSize: 13.5 }}>{initialPack.title}</b>
                <div className="small muted">by {initialPack.author}</div>
                <div className="hstack" style={{ gap: 5, marginTop: 6, flexWrap: "wrap" }}>
                  {initialPack.loaders.map((l) => (
                    <span key={l} className="tag">
                      {LOADER_LABELS[l] ?? l}
                    </span>
                  ))}
                  {initialPack.versions.slice(0, 5).map((v) => (
                    <span key={v} className="tag">
                      {v}
                    </span>
                  ))}
                </div>
              </div>
              <div className="grow" />
              <div className="small muted" style={{ textAlign: "right" }}>
                <div>
                  <b style={{ color: "var(--text-soft)" }}>{compactNumber(initialPack.downloads)}</b> downloads
                </div>
                <div style={{ marginTop: 2 }}>{initialPack.follows ? `${compactNumber(initialPack.follows)} followers` : ""}</div>
              </div>
            </div>

            <div className="field">
              <label>Install for Minecraft version</label>
              <select
                className="select"
                value={mcVersion}
                onChange={(e) => {
                  setMcVersion(e.target.value);
                  const l = initialPack.loaders[0] as LoaderFlavour | undefined;
                  if (l && LOADERS.includes(l)) setLoader(l);
                }}
              >
                {initialPack.versions.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
              <span className="hint">The pack author declares these versions; Prism Web pins the matching loader build.</span>
            </div>

            <div className="field">
              <label>Loader</label>
              <div className="hstack" style={{ flexWrap: "wrap" }}>
                {initialPack.loaders
                  .filter((l) => LOADERS.includes(l as LoaderFlavour))
                  .map((l) => (
                    <button key={l} className="chip" data-active={loader === l} onClick={() => setLoader(l as LoaderFlavour)}>
                      <span className="dot" style={{ background: LOADER_COLORS[l] }} />
                      {LOADER_LABELS[l] ?? l}
                    </button>
                  ))}
              </div>
              <div className="hstack small muted" style={{ gap: 6, marginTop: 4 }}>
                <Icon name="cloud" size={12} />
                {loadingLoaders ? "Resolving loader build…" : loaderVersion ?? "—"}
                <SourceNote source={loaderSource ?? undefined} />
              </div>
            </div>

            {packs && packs.length > 1 && (
              <div>
                <div className="section-title">Also try</div>
                <div className="hstack" style={{ flexWrap: "wrap", gap: 6 }}>
                  {packs
                    .filter((p) => p.projectId !== initialPack.projectId)
                    .slice(0, 4)
                    .map((p) => (
                      <span key={p.projectId} className="chip">
                        {p.title}
                      </span>
                    ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Details */}
        {step === 2 && (
          <div className="vstack" style={{ gap: 14 }}>
            <div className="field">
              <label>Instance name</label>
              <input
                className="input"
                value={name}
                autoFocus
                placeholder={`${LOADER_LABELS[loader]} ${mcVersion}`}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="field">
              <label>Group</label>
              <input
                className="input"
                value={group}
                list="groups"
                onChange={(e) => setGroup(e.target.value)}
                placeholder="Default"
              />
              <datalist id="groups">
                {[...new Set(state.instances.map((i) => i.group))].map((g) => (
                  <option key={g} value={g} />
                ))}
              </datalist>
              <span className="hint">Groups behave like folders on the Instances page.</span>
            </div>
            <div className="field">
              <div className="hstack">
                <label className="grow" style={{ margin: 0 }}>
                  Memory allocation
                </label>
                <span className="badge" data-tone="accent">
                  {memoryLabel(memory)}
                </span>
              </div>
              <input
                type="range"
                min={1024}
                max={16384}
                step={512}
                value={memory}
                onChange={(e) => setMemory(Number(e.target.value))}
                style={{ accentColor: "var(--accent)" }}
              />
              <div className="hstack small muted" style={{ justifyContent: "space-between" }}>
                <span>1 GB</span>
                <span>16 GB</span>
              </div>
            </div>
            <div className="panel" style={{ padding: 12, background: "var(--surface-2)" }}>
              <div className="small" style={{ lineHeight: 1.6 }}>
                <b>{name.trim() || `${LOADER_LABELS[loader]} ${mcVersion}`}</b>
                <div className="muted">
                  Minecraft {mcVersion} · {LOADER_LABELS[loader]}
                  {loaderVersion ? ` ${loaderVersion}` : ""} · {memoryLabel(memory)} heap
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
