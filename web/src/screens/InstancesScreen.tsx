import { useMemo, useRef, useState } from "react";
import { Icon } from "../lib/Icons";
import { useStore } from "../lib/store";
import { downloadInstance } from "../lib/exporter";
import { downloadBackup } from "../lib/backup";
import { hydrateImportedState } from "../lib/importer";
import { InstanceCard } from "../components/InstanceCard";
import { ConfirmDialog, EmptyState } from "../components/Ui";
import type { LaunchController } from "../lib/launch";

export function InstancesScreen({
  onOpen,
  onNew,
  launch,
}: {
  onOpen: (id: string, tab?: "overview" | "settings") => void;
  onNew: () => void;
  launch: LaunchController;
}) {
  const { state, dispatch, pushToast } = useStore();
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<string>("all");
  const [sort, setSort] = useState<"recent" | "name" | "created">("recent");
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const groups = useMemo(() => {
    const map = new Map<string, number>();
    for (const i of state.instances) map.set(i.group, (map.get(i.group) ?? 0) + 1);
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [state.instances]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = state.instances
      .filter((i) => group === "all" || i.group === group)
      .filter(
        (i) =>
          !q ||
          i.name.toLowerCase().includes(q) ||
          i.mcVersion.includes(q) ||
          i.group.toLowerCase().includes(q),
      );
    return list.sort((a, b) => {
      if (sort === "name") return a.name.localeCompare(b.name);
      if (sort === "created") return b.createdAt.localeCompare(a.createdAt);
      const at = a.lastPlayed ? Date.parse(a.lastPlayed) : 0;
      const bt = b.lastPlayed ? Date.parse(b.lastPlayed) : 0;
      return bt - at;
    });
  }, [state.instances, group, query, sort]);

  const target = state.instances.find((i) => i.id === confirmDelete);

  return (
    <div className="content-inner">
      <div className="hstack" style={{ marginBottom: 16, flexWrap: "wrap", gap: 10 }}>
        <div>
          <h2 style={{ fontSize: 19, fontWeight: 720, letterSpacing: "-0.02em" }}>Instances</h2>
          <p className="small muted" style={{ marginTop: 2 }}>
            {state.instances.length} instance{state.instances.length === 1 ? "" : "s"} ·{" "}
            {state.instances.reduce((n, i) => n + i.mods.length, 0)} mods installed
          </p>
        </div>
        <div className="grow" />
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          style={{ display: "none" }}
          aria-label="Import backup"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            try {
              const parsed = hydrateImportedState(JSON.parse(await file.text()));
              if (!parsed) {
                pushToast({ tone: "warn", title: "Not a Prism Web backup", detail: "Expected a JSON file with an instances array." });
                return;
              }
              dispatch({ type: "import-state", state: parsed });
              pushToast({
                tone: "ok",
                title: "Backup imported",
                detail: `${parsed.instances.length} instances · ${parsed.accounts.length} accounts restored.`,
              });
            } catch {
              pushToast({ tone: "warn", title: "Could not read that file", detail: "It is not valid JSON." });
            }
          }}
        />
        <button className="btn" onClick={() => fileRef.current?.click()} title="Import a Prism Web JSON backup">
          <Icon name="upload" size={14} />
          Import
        </button>
        <button
          className="btn"
          onClick={() => {
            downloadBackup(state);
            pushToast({ tone: "ok", title: "Backup saved", detail: "Instances, accounts and settings exported as JSON." });
          }}
          title="Export every instance, account and setting"
        >
          <Icon name="download" size={14} />
          Backup
        </button>
        <button
          className="btn"
          onClick={() => {
            if (!state.instances.length) {
              pushToast({ tone: "info", title: "Nothing to launch", detail: "Create an instance first." });
              return;
            }
            launch.launchLast();
          }}
        >
          <Icon name="play" size={14} />
          Quick launch
        </button>
        <button className="btn" data-variant="primary" onClick={onNew}>
          <Icon name="plus" size={15} />
          New instance
        </button>
      </div>

      <div className="instances-toolbar">
        <div className="search">
          <Icon name="search" size={15} />
          <input
            className="input"
            placeholder="Search instances…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search instances"
          />
          {query && (
            <button className="icon-btn" style={{ position: "absolute", right: 2, width: 28, height: 28 }} onClick={() => setQuery("")}>
              <Icon name="x" size={13} />
            </button>
          )}
        </div>

        <button className="chip" data-active={group === "all"} onClick={() => setGroup("all")}>
          All
        </button>
        {groups.map(([g, count]) => (
          <button key={g} className="chip" data-active={group === g} onClick={() => setGroup(g)}>
            <Icon name="folder" size={12} />
            {g}
            <span style={{ opacity: 0.6 }}>{count}</span>
          </button>
        ))}

        <div className="grow" />
        <div className="hstack" style={{ gap: 6 }}>
          <Icon name="sort" size={14} />
          <select className="select" style={{ width: 150, height: 30 }} value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
            <option value="recent">Last played</option>
            <option value="name">Name</option>
            <option value="created">Date created</option>
          </select>
        </div>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon="instances"
          title={state.instances.length ? "No instances match that filter" : "No instances yet"}
          body={
            state.instances.length
              ? "Try a different search term or switch back to the All group."
              : "Create an instance from scratch, or install a modpack from the Browse tab to get a curated setup in one click."
          }
          action={
            <div className="hstack" style={{ marginTop: 6 }}>
              <button className="btn" data-variant="primary" onClick={onNew}>
                <Icon name="plus" size={15} />
                New instance
              </button>
            </div>
          }
        />
      ) : (
        <div className="grid">
          {visible.map((instance, index) => (
            <InstanceCard
              key={instance.id}
              instance={instance}
              index={index}
              running={launch.isRunning(instance.id)}
              progress={
                launch.states[instance.id]
                  ? { step: launch.states[instance.id].step, percent: launch.states[instance.id].progress }
                  : undefined
              }
              onOpen={() => onOpen(instance.id)}
              onPlay={() => launch.launch(instance.id)}
              onEdit={() => onOpen(instance.id, "settings")}
              onDuplicate={() => {
                dispatch({ type: "duplicate-instance", id: instance.id });
                pushToast({ tone: "ok", title: "Instance duplicated", detail: `Copied “${instance.name}”.` });
              }}
              onDelete={() => {
                if (state.settings.confirmDeletes) {
                  setConfirmDelete(instance.id);
                } else {
                  dispatch({ type: "delete-instance", id: instance.id });
                  pushToast({ tone: "warn", title: "Instance deleted", detail: instance.name });
                }
              }}
              onExport={async () => {
                await downloadInstance(instance);
                pushToast({ tone: "ok", title: "Export ready", detail: `${instance.name}.zip downloaded.` });
              }}
            />
          ))}
        </div>
      )}

      <div className="hstack small muted" style={{ marginTop: 22, gap: 6 }}>
        <Icon name="shield" size={13} />
        Instances are stored locally in this browser. Export a .zip any time to move them to Prism Launcher on desktop.
      </div>

      {target && (
        <ConfirmDialog
          title="Delete instance?"
          body={`“${target.name}” and its ${target.mods.length} installed mod${
            target.mods.length === 1 ? "" : "s"
          } will be removed from this browser. This cannot be undone (though you can export first).`}
          confirmLabel="Delete instance"
          onCancel={() => setConfirmDelete(null)}
          onConfirm={() => {
            dispatch({ type: "delete-instance", id: target.id });
            setConfirmDelete(null);
            pushToast({ tone: "warn", title: "Instance deleted", detail: target.name });
          }}
        />
      )}
    </div>
  );
}
