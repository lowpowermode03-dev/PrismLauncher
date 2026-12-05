import { useEffect, useRef, useState } from "react";
import { Icon } from "../lib/Icons";
import { LOADER_COLORS, LOADER_LABELS, memoryLabel, playTime, relativeTime } from "../lib/format";
import type { Instance } from "../lib/types";
import { Tile } from "./Ui";

export function InstanceCard({
  instance,
  index,
  running,
  onOpen,
  onPlay,
  onEdit,
  onDuplicate,
  onExport,
  onDelete,
  progress,
}: {
  instance: Instance;
  progress?: { step: string; percent: number };
  index: number;
  running: boolean;
  onOpen: () => void;
  onPlay: () => void;
  onEdit: () => void;
  onDuplicate: () => void;
  onExport: () => void;
  onDelete: () => void;
}) {
  const modCount = instance.mods.length;
  return (
    <div
      className="inst-card"
      style={{ ["--tile-accent" as string]: instance.accent, animationDelay: `${Math.min(index, 12) * 26}ms` }}
      data-running={running}
    >
      <button
        className="head"
        onClick={onOpen}
        style={{ background: "none", textAlign: "left", padding: 0, width: "100%" }}
      >
        <Tile label={instance.name.slice(0, 2).toUpperCase()} accent={instance.accent} size="lg" />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="title">{instance.name}</div>
          <div className="meta">
            <span>{instance.mcVersion}</span>
            <span style={{ opacity: 0.4 }}>·</span>
            <span style={{ color: LOADER_COLORS[instance.loader], fontWeight: 600 }}>
              {LOADER_LABELS[instance.loader]}
            </span>
            {instance.loaderVersion && <span className="muted">{instance.loaderVersion}</span>}
          </div>
          <div className="meta" style={{ marginTop: 6 }}>
            {instance.group !== "Default" && <span className="tag">{instance.group}</span>}
            {running && (
              <span className="badge" data-tone="ok">
                <span className="dot" />
                Running
              </span>
            )}
          </div>
        </div>
      </button>

      <div className="stats">
        <span>
          <b>{modCount}</b> mods
        </span>
        <span>
          <b>{playTime(instance.playTimeSeconds)}</b>
        </span>
        <span>
          <b>{memoryLabel(instance.memoryMb)}</b>
        </span>
      </div>

      {running && progress ? (
        <div>
          <div className="hstack small muted" style={{ justifyContent: "space-between", marginBottom: 5 }}>
            <span className="truncate">{progress.step}</span>
            <span className="mono">{progress.percent}%</span>
          </div>
          <div className="progress-line">
            <span style={{ width: `${progress.percent}%`, background: "var(--ok)" }} />
          </div>
        </div>
      ) : (
        <div className="hstack" style={{ justifyContent: "space-between" }}>
          <span className="small muted">
            {instance.lastPlayed ? `Played ${relativeTime(instance.lastPlayed)}` : "Never launched"}
          </span>
        </div>
      )}

      <div className="actions">
        <button className="btn play" data-variant="primary" onClick={onPlay} disabled={running}>
          <Icon name={running ? "refresh" : "play"} size={14} className={running ? "spin" : undefined} />
          {running ? "Running" : "Launch"}
        </button>
        <button className="btn" data-size="icon" onClick={onEdit} aria-label="Instance settings" title="Settings">
          <Icon name="settings" size={15} />
        </button>
        <div style={{ position: "relative" }}>
          <MenuButton onOpen={onOpen} onDuplicate={onDuplicate} onExport={onExport} onDelete={onDelete} />
        </div>
      </div>
    </div>
  );
}

function MenuButton({
  onOpen,
  onDuplicate,
  onExport,
  onDelete,
}: {
  onOpen: () => void;
  onDuplicate: () => void;
  onExport: () => void;
  onDelete: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  return (
    <div ref={ref}>
      <button className="btn" data-size="icon" onClick={() => setOpen((v) => !v)} aria-label="More actions">
        <Icon name="more" size={16} />
      </button>
      {open && (
        <div
          className="panel"
          style={{
            position: "absolute",
            right: 0,
            bottom: 38,
            width: 172,
            padding: 5,
            zIndex: 20,
            boxShadow: "var(--shadow-lg)",
            animation: "modal-in 140ms var(--spring)",
          }}
          role="menu"
        >
          <MenuItem icon="list" label="Open details" onClick={() => { setOpen(false); onOpen(); }} />
          <MenuItem icon="copy" label="Duplicate" onClick={() => { setOpen(false); onDuplicate(); }} />
          <MenuItem icon="download" label="Export .zip" onClick={() => { setOpen(false); onExport(); }} />
          <div style={{ height: 1, background: "var(--border)", margin: "4px 2px" }} />
          <MenuItem icon="trash" label="Delete" danger onClick={() => { setOpen(false); onDelete(); }} />
        </div>
      )}
    </div>
  );
}

function MenuItem({
  icon,
  label,
  onClick,
  danger,
}: {
  icon: Parameters<typeof Icon>[0]["name"];
  label: string;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      role="menuitem"
      onClick={onClick}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 9,
        width: "100%",
        padding: "7px 9px",
        borderRadius: 7,
        fontSize: 12.5,
        fontWeight: 550,
        color: danger ? "var(--danger)" : "var(--text-soft)",
        textAlign: "left",
      }}
      onMouseEnter={(e) => (e.currentTarget.style.background = "var(--tint)")}
      onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
    >
      <Icon name={icon} size={15} />
      {label}
    </button>
  );
}
