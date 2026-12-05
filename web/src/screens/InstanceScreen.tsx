import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../lib/Icons";
import {
  LOADER_COLORS,
  LOADER_LABELS,
  bytes,
  memoryLabel,
  playTime,
  relativeTime,
} from "../lib/format";
import { useStore } from "../lib/store";
import { downloadInstance } from "../lib/exporter";
import type { InstalledResource, Instance, LoaderFlavour } from "../lib/types";
import type { SavedWorld } from "../lib/types";
import { incompatibleResources, issueCounts, verifyInstance } from "../lib/verify";
import { fetchLoaderVersions, fetchMinecraftVersions } from "../lib/api";
import type { LoaderVersion } from "../lib/types";
import { ConfirmDialog, EmptyState, Modal, Switch, Tile } from "../components/Ui";
import { JavaSourceViewer } from "../components/JavaSourceViewer";
import type { LaunchController } from "../lib/launch";
import { phaseLabel } from "../lib/launch";

type Tab = "overview" | "worlds" | "mods" | "resourcepacks" | "shaderpacks" | "console" | "settings";

const TAB_LABELS: Record<Tab, string> = {
  overview: "Overview",
  worlds: "Worlds",
  mods: "Mods",
  resourcepacks: "Resource packs",
  shaderpacks: "Shader packs",
  console: "Console",
  settings: "Settings",
};

export function InstanceScreen({
  instanceId,
  launch,
  initialTab,
  onBack,
  onBrowse,
  onPreviewWorld,
  onPlayBrowser,
}: {
  instanceId: string;
  launch: LaunchController;
  initialTab?: Tab;
  onBack: () => void;
  onBrowse: (type: string, mc: string) => void;
  onPreviewWorld: (seed: number) => void;
  onPlayBrowser: (mcVersion: string) => void;
}) {
  const { state, dispatch, pushToast } = useStore();
  const instance = state.instances.find((i) => i.id === instanceId);
  const [tab, setTab] = useState<Tab>(initialTab ?? "overview");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const sourcesRequested = useRef(false);
  const [resToRemove, setResToRemove] = useState<InstalledResource | null>(null);

  useEffect(() => {
    if (initialTab) setTab(initialTab);
  }, [initialTab]);

  if (!instance) {
    return (
      <div className="content-inner">
        <EmptyState
          icon="instances"
          title="Instance not found"
          body="It may have been deleted in another tab."
          action={
            <button className="btn" onClick={onBack}>
              Back to instances
            </button>
          }
        />
      </div>
    );
  }

  const running = launch.isRunning(instance.id);
  const stateForLaunch = launch.states[instance.id];
  const logs = launch.logs[instance.id] ?? [];

  const update = (patch: Partial<Instance>) => dispatch({ type: "update-instance", id: instance.id, patch });

  const removeNow = (resource: InstalledResource) => {
    dispatch({ type: "remove-resource", instanceId: instance.id, resourceId: resource.id });
    pushToast({ tone: "warn", title: "Removed", detail: resource.title });
    setResToRemove(null);
  };

  return (
    <div className="content-inner">
      <button className="btn" data-variant="ghost" data-size="sm" onClick={onBack} style={{ marginBottom: 10 }}>
        <Icon name="chevron-left" size={14} />
        All instances
      </button>

      <div className="detail-hero" style={{ ["--tile-accent" as string]: instance.accent }}>
        <div className="inner">
          <Tile
            label={instance.name.slice(0, 2).toUpperCase()}
            accent={instance.accent}
            size="xl"
          />
          <div className="info">
            <h2>{instance.name}</h2>
            <div className="tags">
              <span className="badge" data-tone="accent">
                <Icon name="gamepad" size={11} />
                Minecraft {instance.mcVersion}
              </span>
              <span className="badge">
                <span className="dot" style={{ background: LOADER_COLORS[instance.loader] }} />
                {LOADER_LABELS[instance.loader]}
                {instance.loaderVersion ? ` ${instance.loaderVersion}` : ""}
              </span>
              <span className="badge">
                <Icon name="folder" size={11} />
                {instance.group}
              </span>
              {running && (
                <span className="badge" data-tone="ok">
                  <span className="dot" />
                  {phaseLabel(stateForLaunch?.phase ?? "preparing")}
                </span>
              )}
            </div>
            {stateForLaunch && (
              <div style={{ marginTop: 12, maxWidth: 420 }}>
                <div className="hstack small muted" style={{ justifyContent: "space-between", marginBottom: 5 }}>
                  <span>{stateForLaunch.step}</span>
                  <span className="mono">{stateForLaunch.progress}%</span>
                </div>
                <div className="progress-line">
                  <span style={{ width: `${stateForLaunch.progress}%`, background: "var(--ok)" }} />
                </div>
              </div>
            )}
            <div className="actions">
              <button
                className="btn"
                data-variant="primary"
                data-size="lg"
                onClick={() => launch.launch(instance.id)}
                disabled={running}
              >
                <Icon name={running ? "refresh" : "play"} size={16} className={running ? "spin" : undefined} />
                {running ? "Launching…" : "Launch"}
              </button>
              <button
                className="btn"
                data-size="lg"
                onClick={() => onPlayBrowser(instance.mcVersion)}
                title={`Open this instance's version (${instance.mcVersion}) in the browser client`}
              >
                <Icon name="cloud" size={15} /> Play in browser
              </button>
              <button className="btn" data-size="lg" onClick={() => onBrowse("mod", instance.mcVersion)}>
                <Icon name="download" size={15} />
                Add content
              </button>
              <button className="btn" data-size="lg" data-variant="ghost" onClick={() => setTab("settings")}>
                <Icon name="settings" size={15} />
                Settings
              </button>
              <button
                className="btn"
                data-size="lg"
                data-variant="ghost"
                onClick={async () => {
                  await downloadInstance(instance);
                  pushToast({ tone: "ok", title: "Export ready", detail: "Prism-compatible .zip downloaded." });
                }}
              >
                <Icon name="download" size={15} />
                Export
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="stat-row">
        <Stat icon="clock" label="Last played" value={instance.lastPlayed ? relativeTime(instance.lastPlayed) : "Never"} />
        <Stat icon="gamepad" label="Play time" value={playTime(instance.playTimeSeconds)} />
        <Stat icon="memory" label="Memory" value={memoryLabel(instance.memoryMb)} />
        <Stat icon="box" label="Mods" value={`${instance.mods.length} (${instance.mods.filter((m) => m.enabled).length} on)`} />
        <Stat icon="layer" label="Packs" value={`${instance.resourcePacks.length + instance.shaderPacks.length}`} />
      </div>

      <div className="tabs">
        {(["overview", "worlds", "mods", "resourcepacks", "shaderpacks", "console", "settings"] as Tab[]).map((t) => (
          <button key={t} className="tab" data-active={tab === t} onClick={() => setTab(t)}>
            {TAB_LABELS[t]}
            {t === "worlds" && <span className="count">{instance.worlds.length}</span>}
            {t === "mods" && <span className="count">{instance.mods.length}</span>}
            {t === "resourcepacks" && instance.resourcePacks.length > 0 && (
              <span className="count">{instance.resourcePacks.length}</span>
            )}
            {t === "shaderpacks" && instance.shaderPacks.length > 0 && (
              <span className="count">{instance.shaderPacks.length}</span>
            )}
          </button>
        ))}
      </div>

      {tab === "overview" && (
        <OverviewTab
          instance={instance}
          onUpdate={update}
          onBrowse={onBrowse}
          onOpenConsole={() => setTab("console")}
          onOpenSources={() => {
            setTab("console");
            sourcesRequested.current = true;
          }}
        />
      )}

      {tab === "worlds" && (
        <WorldsTab
          instance={instance}
          onPreview={onPreviewWorld}
          onAdd={(world) => dispatch({ type: "add-world", instanceId: instance.id, world })}
          onRename={(id, name) =>
            dispatch({ type: "update-world", instanceId: instance.id, worldId: id, patch: { name } })
          }
          onDelete={(id) => dispatch({ type: "remove-world", instanceId: instance.id, worldId: id })}
        />
      )}

      {(tab === "mods" || tab === "resourcepacks" || tab === "shaderpacks") && (
        <ResourceTab
          instance={instance}
          kind={tab}
          onToggle={(r) => dispatch({ type: "toggle-resource", instanceId: instance.id, resourceId: r.id })}
          onRemove={(r) => (state.settings.confirmDeletes ? setResToRemove(r) : removeNow(r))}
          onBrowse={() =>
            onBrowse(tab === "mods" ? "mod" : tab === "resourcepacks" ? "resourcepack" : "shader", instance.mcVersion)
          }
        />
      )}

      {tab === "console" && (
        <ConsoleTab
          instance={instance}
          launch={launch}
          logs={logs}
          running={running}
          openSources={sourcesRequested.current}
          onSourcesShown={() => (sourcesRequested.current = false)}
        />
      )}

      {tab === "settings" && (
        <SettingsTab
          instance={instance}
          onUpdate={update}
          onDelete={() => {
            if (state.settings.confirmDeletes) {
              setConfirmDelete(true);
            } else {
              dispatch({ type: "delete-instance", id: instance.id });
              pushToast({ tone: "warn", title: "Instance deleted", detail: instance.name });
              onBack();
            }
          }}
        />
      )}

      {confirmDelete && (
        <ConfirmDialog
          title="Delete this instance?"
          body={`“${instance.name}” will be removed from this browser, along with ${instance.mods.length} mods and ${
            instance.resourcePacks.length + instance.shaderPacks.length
          } packs. Export first if you want to keep it.`}
          confirmLabel="Delete instance"
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() => {
            dispatch({ type: "delete-instance", id: instance.id });
            pushToast({ tone: "warn", title: "Instance deleted", detail: instance.name });
            onBack();
          }}
        />
      )}

      {resToRemove && (
        <ConfirmDialog
          title="Remove file?"
          body={`${resToRemove.title} ${resToRemove.versionNumber} will be deleted from ${instance.name}.`}
          confirmLabel="Remove"
          onCancel={() => setResToRemove(null)}
          onConfirm={() => {
            removeNow(resToRemove);
          }}
        />
      )}
    </div>
  );
}

function Stat({ icon, label, value }: { icon: Parameters<typeof Icon>[0]["name"]; label: string; value: string }) {
  return (
    <div className="stat-cell">
      <span className="ico">
        <Icon name={icon} size={17} />
      </span>
      <div>
        <div className="label">{label}</div>
        <div className="value">{value}</div>
      </div>
    </div>
  );
}

function OverviewTab({
  instance,
  onUpdate,
  onBrowse,
  onOpenConsole,
  onOpenSources,
}: {
  instance: Instance;
  onUpdate: (patch: Partial<Instance>) => void;
  onBrowse: (type: string, mc: string) => void;
  onOpenConsole: () => void;
  onOpenSources: () => void;
}) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.4fr) minmax(0, 1fr)", gap: 16 }} className="overview-grid">
      <div className="panel" style={{ padding: 16 }}>
        <div className="section-title">About this instance</div>
        <textarea
          className="textarea"
          value={instance.notes}
          placeholder="Notes, version pins, config reminders…"
          onChange={(e) => onUpdate({ notes: e.target.value })}
          rows={4}
        />
        <div className="hstack small muted" style={{ marginTop: 8, gap: 6 }}>
          <Icon name="info" size={12} />
          Saved automatically as you type.
        </div>

        <div className="section-title" style={{ marginTop: 20 }}>
          Quick facts
        </div>
        <div className="vstack" style={{ gap: 0 }}>
          <Row label="Created" value={new Date(instance.createdAt).toLocaleDateString()} />
          <Row label="Game version" value={instance.mcVersion} />
          <Row label="Loader" value={`${LOADER_LABELS[instance.loader]}${instance.loaderVersion ? ` ${instance.loaderVersion}` : ""}`} />
          <Row label="Instance id" value={<span className="mono small">{instance.id}</span>} />
          <Row
            label="Disk usage"
            value={bytes(
              [...instance.mods, ...instance.resourcePacks, ...instance.shaderPacks].reduce((n, r) => n + r.size, 0),
            )}
          />
        </div>
      </div>

      <div className="vstack" style={{ gap: 16 }}>
        <div className="panel" style={{ padding: 16 }}>
          <div className="section-title">Top content</div>
          {instance.mods.length === 0 && instance.shaderPacks.length === 0 ? (
            <div className="small muted" style={{ lineHeight: 1.55 }}>
              No content installed yet. Browse Modrinth to add optimisation mods, shaders or a full modpack.
            </div>
          ) : (
            <div className="vstack" style={{ gap: 7 }}>
              {[...instance.mods, ...instance.shaderPacks].slice(0, 5).map((r) => (
                <div key={r.id} className="hstack" style={{ gap: 9 }}>
                  <Tile label={r.iconSeed ?? r.title.slice(0, 2)} image={r.iconUrl || undefined} accent={r.accent ?? "#8a6ee8"} size="sm" />
                  <div style={{ minWidth: 0 }}>
                    <div className="small truncate" style={{ fontWeight: 620 }}>
                      {r.title}
                    </div>
                    <div className="small muted truncate">{r.versionNumber}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
          <button className="btn" style={{ marginTop: 12, width: "100%" }} onClick={() => onBrowse("mod", instance.mcVersion)}>
            <Icon name="browse" size={14} />
            Browse content
          </button>
        </div>

        <div className="panel" style={{ padding: 16 }}>
          <div className="section-title">Latest run</div>
          <div className="small muted" style={{ lineHeight: 1.55 }}>
            {instance.lastPlayed
              ? `Pre-launch pipeline last ran ${relativeTime(instance.lastPlayed)}.`
              : "This instance has never been launched."}
          </div>
          <button className="btn" style={{ marginTop: 10, width: "100%" }} onClick={onOpenConsole}>
            <Icon name="terminal" size={14} />
            Open console
          </button>
        </div>

        <div
          className="panel"
          style={{
            padding: 16,
            background:
              "linear-gradient(140deg, color-mix(in srgb, var(--accent) 14%, var(--surface)), var(--surface) 62%)",
          }}
        >
          <div className="hstack" style={{ gap: 8, marginBottom: 6 }}>
            <Icon name="terminal" size={15} />
            <b style={{ fontSize: 12.5 }}>Launcher sources</b>
          </div>
          <p className="small muted" style={{ lineHeight: 1.55 }}>
            The Java entry point the launcher would execute, converted to syntax-highlighted HTML by Pygments. A browser
            can read the code — it just cannot start the JVM.
          </p>
          <button className="btn" style={{ marginTop: 10, width: "100%" }} onClick={onOpenSources}>
            <Icon name="external" size={14} />
            Browse 27 sources
          </button>
        </div>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="hstack" style={{ justifyContent: "space-between", padding: "7px 0", borderBottom: "1px solid var(--border)", gap: 12 }}>
      <span className="small muted">{label}</span>
      <span className="small" style={{ textAlign: "right" }}>
        {value}
      </span>
    </div>
  );
}

type ResourceKind = "mods" | "resourcepacks" | "shaderpacks";

const COLLECTION: Record<ResourceKind, "mods" | "resourcePacks" | "shaderPacks"> = {
  mods: "mods",
  resourcepacks: "resourcePacks",
  shaderpacks: "shaderPacks",
};

function ResourceTab({
  instance,
  kind,
  onToggle,
  onRemove,
  onBrowse,
}: {
  instance: Instance;
  kind: ResourceKind;
  onToggle: (r: InstalledResource) => void;
  onRemove: (r: InstalledResource) => void;
  onBrowse: () => void;
}) {
  const [query, setQuery] = useState("");
  const issues = useMemo(() => (kind === "mods" ? verifyInstance(instance) : []), [instance, kind]);
  const list: InstalledResource[] = instance[COLLECTION[kind]];
  const filtered = useMemo(
    () => list.filter((r) => !query || `${r.title} ${r.filename}`.toLowerCase().includes(query.toLowerCase())),
    [list, query],
  );

  return (
    <div>
      {kind === "mods" && <IssueList issues={issues} />}
      <div className="hstack" style={{ marginBottom: 12, gap: 8, flexWrap: "wrap" }}>
        <div className="search" style={{ flex: 1, maxWidth: 300 }}>
          <Icon name="search" size={14} />
          <input className="input" placeholder={`Filter ${TAB_LABELS[kind].toLowerCase()}…`} value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <span className="badge">{list.filter((r) => r.enabled).length} enabled</span>
        <span className="badge">{bytes(list.reduce((n, r) => n + r.size, 0))}</span>
        <div className="grow" />
        <button className="btn" data-variant="primary" onClick={onBrowse}>
          <Icon name="plus" size={14} />
          Add {kind === "mods" ? "mods" : kind === "resourcepacks" ? "resource pack" : "shader pack"}
        </button>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={kind === "mods" ? "gamepad" : "layer"}
          title={list.length ? "Nothing matches" : `No ${TAB_LABELS[kind].toLowerCase()} yet`}
          body={
            list.length
              ? "Clear the filter to see everything again."
              : kind === "mods"
                ? `Search Modrinth for mods compatible with Minecraft ${instance.mcVersion} and ${LOADER_LABELS[instance.loader]}.`
                : "Add packs from the Browse tab; they install into this instance."
          }
          action={
            <button className="btn" onClick={onBrowse} style={{ marginTop: 4 }}>
              <Icon name="browse" size={14} />
              Browse
            </button>
          }
        />
      ) : (
        <div className="res-list">
          {filtered.map((r) => (
            <div key={r.id} className="res-row" data-disabled={!r.enabled}>
              <Switch on={r.enabled} onChange={() => onToggle(r)} label={`Enable ${r.title}`} />
              <Tile label={r.iconSeed ?? r.title.slice(0, 2)} image={r.iconUrl || undefined} accent={r.accent ?? "#8a6ee8"} size="sm" />
              <div className="body">
                <div className="name">{r.title}</div>
                <div className="file">{r.filename}</div>
              </div>
              <span className="badge" data-tone="accent">
                {r.versionNumber}
              </span>
              <span className="small muted hide-sm" style={{ width: 62, textAlign: "right" }}>
                {bytes(r.size)}
              </span>
              <div className="actions">
                <button className="icon-btn" onClick={() => onRemove(r)} aria-label={`Remove ${r.title}`} title="Remove">
                  <Icon name="trash" size={15} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function IssueList({ issues }: { issues: ReturnType<typeof verifyInstance> }) {
  const counts = issueCounts(issues);
  return (
    <div className="panel" style={{ padding: "10px 12px", marginBottom: 12 }}>
      <div className="hstack" style={{ gap: 8, marginBottom: 6, flexWrap: "wrap" }}>
        <Icon name="info" size={14} />
        <b style={{ fontSize: 13 }}>Instance check</b>
        {counts.errors > 0 && (
          <span className="badge" data-tone="warn">
            {counts.errors} error{counts.errors === 1 ? "" : "s"}
          </span>
        )}
        {counts.warnings > 0 && <span className="badge">{counts.warnings} warning{counts.warnings === 1 ? "" : "s"}</span>}
        {counts.info > 0 && <span className="badge">{counts.info} note{counts.info === 1 ? "" : "s"}</span>}
      </div>
      <div className="vstack" style={{ gap: 6 }}>
        {issues.length === 0 && (
          <div className="small muted">
            No problems found: loaders, Minecraft versions, known dependencies, memory and duplicate files all check out.
          </div>
        )}
        {issues.slice(0, 5).map((issue) => (
          <div key={`${issue.level}:${issue.title}`} className="small" style={{ lineHeight: 1.5 }}>
            <b style={{ color: issue.level === "error" ? "var(--danger, #e05c5c)" : undefined }}>{issue.title}</b>
            <span className="muted"> — {issue.detail}</span>
          </div>
        ))}
        {issues.length > 5 && <span className="small muted">…and {issues.length - 5} more.</span>}
      </div>
    </div>
  );
}

function WorldsTab({
  instance,
  onPreview,
  onAdd,
  onRename,
  onDelete,
}: {
  instance: Instance;
  onPreview: (seed: number) => void;
  onAdd: (world: SavedWorld) => void;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
}) {
  const [newSeed, setNewSeed] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");

  const add = (seedText?: string) => {
    const parsed = Number(seedText || newSeed);
    const seed = Number.isFinite(parsed) && seedText !== "" ? Math.trunc(parsed) : Math.floor(Math.random() * 1_000_000_000);
    onAdd({
      id: `world-${Math.random().toString(36).slice(2, 10)}`,
      name: `World ${instance.worlds.length + 1}`,
      seed,
      sizeBytes: 0,
      gameMode: "survival",
      lastPlayed: null,
      previewable: true,
    });
    setNewSeed("");
  };

  return (
    <div>
      <div className="hstack" style={{ gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
        <input
          className="input"
          style={{ maxWidth: 160 }}
          placeholder="Seed (optional)"
          value={newSeed}
          onChange={(e) => setNewSeed(e.target.value.replace(/[^0-9-]/g, ""))}
          aria-label="New world seed"
        />
        <button className="btn" data-variant="primary" onClick={() => add()}>
          <Icon name="plus" size={14} />
          New world
        </button>
        <div className="grow" />
        <span className="badge">{instance.worlds.length} worlds</span>
        <span className="badge">
          {bytes(instance.worlds.reduce((n, w) => n + w.sizeBytes, 0))}
        </span>
      </div>

      {instance.worlds.length === 0 ? (
        <EmptyState
          icon="instances"
          title="No worlds yet"
          body="Create one here. Saves live in the instance's saves/ folder on desktop — here they are metadata, and the browser preview can generate the terrain from the seed."
          action={
            <button className="btn" onClick={() => add()} style={{ marginTop: 4 }}>
              <Icon name="plus" size={14} />
              New world
            </button>
          }
        />
      ) : (
        <div className="res-list">
          {instance.worlds.map((w) => (
            <div key={w.id} className="res-row">
              <Tile label={w.name.slice(0, 2).toUpperCase()} accent={instance.accent} size="sm" />
              <div className="body">
                {editing === w.id ? (
                  <input
                    className="input"
                    autoFocus
                    value={draft}
                    aria-label={`Rename ${w.name}`}
                    onChange={(e) => setDraft(e.target.value)}
                    onBlur={() => {
                      if (draft.trim()) onRename(w.id, draft.trim());
                      setEditing(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        if (draft.trim()) onRename(w.id, draft.trim());
                        setEditing(null);
                      }
                      if (e.key === "Escape") setEditing(null);
                    }}
                  />
                ) : (
                  <div className="name">{w.name}</div>
                )}
                <div className="file">
                  seed {w.seed} · {w.gameMode} · last played {w.lastPlayed ? relativeTime(w.lastPlayed) : "never"}
                </div>
              </div>
              <span className="badge small">{bytes(w.sizeBytes)}</span>
              <div className="actions">
                <button
                  className="btn"
                  data-size="sm"
                  onClick={() => onPreview(w.seed)}
                  title={`Preview seed ${w.seed} in the browser`}
                >
                  <Icon name="gamepad" size={13} />
                  Preview
                </button>
                <button
                  className="icon-btn"
                  aria-label={`Rename ${w.name}`}
                  title="Rename"
                  onClick={() => {
                    setEditing(w.id);
                    setDraft(w.name);
                  }}
                >
                  <Icon name="pencil" size={15} />
                </button>
                <button className="icon-btn" aria-label={`Delete ${w.name}`} title="Delete" onClick={() => onDelete(w.id)}>
                  <Icon name="trash" size={15} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ConsoleTab({
  instance,
  launch,
  logs,
  running,
  openSources,
  onSourcesShown,
}: {
  instance: Instance;
  launch: LaunchController;
  logs: { id: number; level: string; text: string }[];
  running: boolean;
  openSources?: boolean;
  onSourcesShown?: () => void;
}) {
  const endRef = useRef<HTMLDivElement>(null);
  const [handoff, setHandoff] = useState(false);
  const [showSources, setShowSources] = useState(false);

  useEffect(() => {
    if (openSources) {
      setHandoff(true);
      setShowSources(true);
      onSourcesShown?.();
    }
  }, [openSources, onSourcesShown]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [logs.length]);

  const color = (level: string) =>
    level === "warn"
      ? "var(--warn)"
      : level === "error"
        ? "var(--danger)"
        : level === "ok"
          ? "var(--ok)"
          : level === "cmd"
            ? "var(--accent)"
            : "var(--text-soft)";

  return (
    <div>
      <div className="hstack" style={{ marginBottom: 10, gap: 8 }}>
        <button className="btn" data-variant="primary" onClick={() => launch.launch(instance.id)} disabled={running}>
          <Icon name={running ? "refresh" : "play"} size={14} className={running ? "spin" : undefined} />
          {running ? "Launching…" : "Run pre-launch"}
        </button>
        <button className="btn" data-variant={handoff ? "primary" : undefined} onClick={() => setHandoff(true)}>
          <Icon name="terminal" size={14} />
          Run launcher code
        </button>
        <button className="btn" onClick={() => launch.clearLogs(instance.id)} disabled={!logs.length}>
          <Icon name="trash" size={14} />
          Clear
        </button>
        <div className="grow" />
        <span className="badge">
          <Icon name="terminal" size={11} />
          {logs.length} lines
        </span>
      </div>

      <div
        className="panel"
        style={{
          background: "#0d0c12",
          borderColor: "#26232f",
          padding: 0,
          overflow: "hidden",
        }}
      >
        <div
          className="hstack"
          style={{ padding: "8px 12px", borderBottom: "1px solid #26232f", background: "#131118", gap: 8 }}
        >
          <span className="dot" style={{ background: "#f2685e" }} />
          <span className="dot" style={{ background: "#f2b64b" }} />
          <span className="dot" style={{ background: "#4bd6a3" }} />
          <span className="small mono" style={{ marginLeft: 8, color: "#8b87a0" }}>
            prism-web — {instance.name}
          </span>
          <div className="grow" />
          <span className="small mono" style={{ color: "#8b87a0" }}>
            {LOADER_LABELS[instance.loader]} · {instance.mcVersion}
          </span>
        </div>
        <div
          className="mono"
          style={{ padding: "12px 14px", minHeight: 260, maxHeight: 420, overflow: "auto", fontSize: 12, lineHeight: 1.75 }}
        >
          {logs.length === 0 ? (
            <span style={{ color: "#6c6880" }}>
              Console is empty. Hit “Run pre-launch” to resolve libraries, verify mods and preview the launch command.
            </span>
          ) : (
            logs.map((l) => (
              <div key={l.id} style={{ color: color(l.level), whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                <span style={{ color: "#5a5668", marginRight: 8 }}>
                  {l.level === "cmd" ? "$" : l.level === "warn" ? "!" : l.level === "ok" ? "✓" : "›"}
                </span>
                {l.text}
              </div>
            ))
          )}
          <div ref={endRef} />
        </div>
      </div>
      {handoff ? (
        <div style={{ marginTop: 14 }}>
          <div className="hstack" style={{ marginBottom: 8, gap: 8, flexWrap: "wrap" }}>
            <span className="badge" data-tone="ok">
              <span className="dot" />
              Code hand-off
            </span>
            <span className="small muted">
              A browser cannot start a JVM, so here is the launcher code the JVM would run — converted to HTML.
            </span>
            <div className="grow" />
            <button className="btn" data-size="sm" onClick={() => setShowSources((v) => !v)}>
              <Icon name={showSources ? "chevron-down" : "chevron-right"} size={13} />
              {showSources ? "Hide sources" : "Show sources"}
            </button>
          </div>
          {showSources && <JavaSourceViewer autoSelect="org/prismlauncher/EntryPoint.html" />}
        </div>
      ) : (
        <div className="hstack small muted" style={{ marginTop: 10, gap: 6 }}>
          <Icon name="info" size={12} />
          The web build runs Prism's metadata pipeline in the browser; actual game launch needs the desktop launcher
          (export the instance as .zip) — or press “Run launcher code” to read the sources it would execute.
        </div>
      )}
    </div>
  );
}

function SettingsTab({
  instance,
  onUpdate,
  onDelete,
}: {
  instance: Instance;
  onUpdate: (patch: Partial<Instance>) => void;
  onDelete: () => void;
}) {
  const [name, setName] = useState(instance.name);
  const [editingVersion, setEditingVersion] = useState(false);

  return (
    <div className="settings-grid">
      <div className="panel" style={{ padding: 16 }}>
        <div className="section-title">General</div>
        <div className="field" style={{ marginBottom: 12 }}>
          <label>Name</label>
          <input
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => name.trim() && onUpdate({ name: name.trim() })}
          />
        </div>
        <div className="field">
          <label>Group</label>
          <input className="input" value={instance.group} onChange={(e) => onUpdate({ group: e.target.value || "Default" })} />
        </div>
      </div>

      <div className="panel" style={{ padding: 16 }}>
        <div className="section-title">Java & memory</div>
        <div className="field" style={{ marginBottom: 12 }}>
          <div className="hstack">
            <label className="grow" style={{ margin: 0 }}>
              Max heap
            </label>
            <span className="badge" data-tone="accent">
              {memoryLabel(instance.memoryMb)}
            </span>
          </div>
          <input
            type="range"
            min={512}
            max={16384}
            step={512}
            value={instance.memoryMb}
            onChange={(e) => onUpdate({ memoryMb: Number(e.target.value) })}
            style={{ accentColor: "var(--accent)" }}
          />
          <span className="hint">
            Prism recommends 2–4 GB for vanilla, 4–6 GB for large modpacks. Desktop launcher would pass{" "}
            <span className="mono">-Xmx{instance.memoryMb}M</span>.
          </span>
        </div>
        <div className="field">
          <label>Extra JVM arguments</label>
          <input
            className="input mono"
            style={{ fontSize: 12 }}
            placeholder="-XX:+UseZGC -Dfoo=bar"
            value={instance.javaArgs}
            onChange={(e) => onUpdate({ javaArgs: e.target.value })}
          />
        </div>
      </div>

      <div className="panel" style={{ padding: 16 }}>
        <div className="section-title">Minecraft</div>
        <div className="vstack" style={{ gap: 8 }}>
          <Row label="Game version" value={<span className="mono">{instance.mcVersion}</span>} />
          <Row
            label="Mod loader"
            value={
              <span>
                {LOADER_LABELS[instance.loader]}
                {instance.loaderVersion ? <span className="mono muted"> {instance.loaderVersion}</span> : null}
              </span>
            }
          />
          <div className="hstack" style={{ gap: 8, marginTop: 4 }}>
            <button className="btn" data-size="sm" onClick={() => setEditingVersion(true)}>
              <Icon name="pencil" size={13} />
              Change version…
            </button>
          </div>
          <span className="hint">
            Changing the version re-resolves the loader and shows which mods no longer match before anything is saved.
          </span>
        </div>
      </div>

      <div className="panel" style={{ padding: 16, borderColor: "color-mix(in srgb, var(--danger) 32%, var(--border))" }}>
        <div className="section-title" style={{ color: "var(--danger)" }}>
          Danger zone
        </div>
        <p className="small muted" style={{ lineHeight: 1.55, marginBottom: 12 }}>
          Deleting removes the instance, its mods and its packs from this browser.
        </p>
        <button className="btn" data-variant="danger" onClick={onDelete}>
          <Icon name="trash" size={14} />
          Delete instance
        </button>
      </div>

      {editingVersion && (
        <VersionEditor
          instance={instance}
          onClose={() => setEditingVersion(false)}
          onApply={(patch) => {
            onUpdate(patch);
            setEditingVersion(false);
          }}
        />
      )}
    </div>
  );
}

/** Change the Minecraft version / loader, showing the damage first. */
function VersionEditor({
  instance,
  onClose,
  onApply,
}: {
  instance: Instance;
  onClose: () => void;
  onApply: (patch: Partial<Instance>) => void;
}) {
  const [mcVersion, setMcVersion] = useState(instance.mcVersion);
  const [loader, setLoader] = useState<LoaderFlavour>(instance.loader);
  const [loaderVersion, setLoaderVersion] = useState<string | null>(instance.loaderVersion);
  const [versions, setVersions] = useState<string[]>([]);
  const [loaders, setLoaders] = useState<LoaderVersion[]>([]);
  const [source, setSource] = useState<string>("");

  useEffect(() => {
    let alive = true;
    fetchMinecraftVersions()
      .then((res) => {
        if (!alive) return;
        setVersions(res.versions.map((v) => v.id));
        setSource(res.source === "live" ? "live manifest" : "offline snapshot");
      })
      .catch(() => alive && setVersions([instance.mcVersion]));
    return () => {
      alive = false;
    };
  }, [instance.mcVersion]);

  useEffect(() => {
    let alive = true;
    if (loader === "vanilla") {
      setLoaders([]);
      setLoaderVersion(null);
      return;
    }
    fetchLoaderVersions(loader, mcVersion)
      .then((res) => {
        if (!alive) return;
        setLoaders(res.loaders);
        const keep = res.loaders.find((l) => l.version === loaderVersion);
        setLoaderVersion(keep?.version ?? res.loaders.find((l) => l.stable)?.version ?? res.loaders[0]?.version ?? null);
      })
      .catch(() => alive && setLoaders([]));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loader, mcVersion]);

  const impact = useMemo(() => incompatibleResources(instance, { mcVersion, loader }), [instance, mcVersion, loader]);
  const dirty = mcVersion !== instance.mcVersion || loader !== instance.loader;

  return (
    <Modal onClose={onClose} title="Change Minecraft version">
      <div className="vstack" style={{ gap: 12, minWidth: "min(460px, 80vw)" }}>
        <div className="field">
          <label>Game version</label>
          <select className="select" value={mcVersion} onChange={(e) => setMcVersion(e.target.value)} aria-label="Game version">
            {(versions.includes(instance.mcVersion) ? versions : [instance.mcVersion, ...versions]).map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
          {source && <span className="hint">Version list from the {source}.</span>}
        </div>

        <div className="field">
          <label>Mod loader</label>
          <select
            className="select"
            value={loader}
            onChange={(e) => setLoader(e.target.value as LoaderFlavour)}
            aria-label="Loader"
          >
            {(["vanilla", "fabric", "quilt", "forge", "neoforge"] as LoaderFlavour[]).map((l) => (
              <option key={l} value={l}>
                {LOADER_LABELS[l]}
              </option>
            ))}
          </select>
        </div>

        {loader !== "vanilla" && loaders.length > 0 && (
          <div className="field">
            <label>Loader version</label>
            <select
              className="select"
              value={loaderVersion ?? ""}
              onChange={(e) => setLoaderVersion(e.target.value || null)}
              aria-label="Loader version"
            >
              {loaders.map((l) => (
                <option key={l.version} value={l.version}>
                  {l.version}
                  {l.stable ? " (stable)" : ""}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="panel" style={{ padding: 12 }}>
          <b style={{ fontSize: 13 }}>
            {impact.length === 0 ? "No compatibility problems" : `${impact.length} mod${impact.length === 1 ? "" : "s"} would no longer match`}
          </b>
          <div className="small muted" style={{ marginTop: 4, lineHeight: 1.55 }}>
            {impact.length === 0
              ? "Every installed mod lists this version and loader. Nothing will be removed."
              : `${impact.slice(0, 6).map((m) => m.title).join(", ")}${impact.length > 6 ? "…" : ""}. They stay installed and disabled — compatible builds can be installed from Browse.`}
          </div>
        </div>

        <div className="hstack" style={{ gap: 8, justifyContent: "flex-end" }}>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn"
            data-variant="primary"
            disabled={!dirty}
            onClick={() =>
              onApply({
                mcVersion,
                loader,
                loaderVersion,
                // Incompatible mods stay on disk but stop loading, which is what
                // the desktop launcher does when you retarget an instance.
                mods: instance.mods.map((m) => (impact.includes(m) ? { ...m, enabled: false } : m)),
              })
            }
          >
            {dirty ? "Apply and disable incompatible mods" : "Nothing to change"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
