import { useEffect, useRef, useState } from "react";
import { ACCENT_OPTIONS, THEME_OPTIONS, useStore } from "../lib/store";
import { Icon } from "../lib/Icons";
import { bytes, memoryLabel } from "../lib/format";
import { exportWholeState } from "../lib/exporter";
import { ConfirmDialog, Modal, Segmented, Switch } from "../components/Ui";
import { hydrateImportedState } from "../lib/importer";
import { useJavaManifest } from "../components/JavaSourceViewer";

export function SettingsScreen({ onAbout }: { onAbout: () => void }) {
  const { state, dispatch, pushToast } = useStore();
  const s = state.settings;
  const [resetOpen, setResetOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [health, setHealth] = useState<{ ok: boolean; version?: string } | null>(null);
  const { manifest: javaManifest } = useJavaManifest();

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then(setHealth)
      .catch(() => setHealth({ ok: false }));
  }, []);

  const storageBytes = new Blob([JSON.stringify(state)]).size;

  return (
    <div className="content-inner">
      <div className="hstack" style={{ marginBottom: 16 }}>
        <div>
          <h2 style={{ fontSize: 19, fontWeight: 720, letterSpacing: "-0.02em" }}>Settings</h2>
          <p className="small muted" style={{ marginTop: 2 }}>
            Stored in this browser only
          </p>
        </div>
        <div className="grow" />
        <span className="badge" data-tone={health?.ok ? "ok" : "warn"}>
          <span className="dot" />
          {health ? (health.ok ? "API online" : "API offline") : "Checking API…"}
        </span>
      </div>

      <div className="settings-grid">
        <div className="panel" style={{ padding: 16 }}>
          <div className="section-title">Appearance</div>
          <div className="setting-row">
            <div className="text">
              <div className="title">Theme</div>
              <div className="desc">Follow the launcher's dark identity, or match your OS.</div>
            </div>
            <Segmented
              value={s.theme}
              onChange={(theme) => dispatch({ type: "set-settings", patch: { theme } })}
              options={THEME_OPTIONS}
            />
          </div>
          <div className="setting-row">
            <div className="text">
              <div className="title">Accent colour</div>
              <div className="desc">Used for buttons, highlights and the active nav item.</div>
            </div>
            <div className="hstack" style={{ gap: 6 }}>
              {ACCENT_OPTIONS.map((c) => (
                <button
                  key={c}
                  onClick={() => dispatch({ type: "set-settings", patch: { accent: c } })}
                  aria-label={`Accent ${c}`}
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: 99,
                    background: c,
                    boxShadow: s.accent === c ? `0 0 0 2px var(--surface), 0 0 0 4px ${c}` : "none",
                  }}
                />
              ))}
            </div>
          </div>
          <div className="setting-row">
            <div className="text">
              <div className="title">Animations</div>
              <div className="desc">Micro-transitions on cards, modals and page changes.</div>
            </div>
            <Switch on={s.animate} onChange={(animate) => dispatch({ type: "set-settings", patch: { animate } })} label="Animations" />
          </div>
        </div>

        <div className="panel" style={{ padding: 16 }}>
          <div className="section-title">Minecraft</div>
          <div className="setting-row">
            <div className="text">
              <div className="title">Default memory</div>
              <div className="desc">Applied to new instances. {memoryLabel(s.defaultMemoryMb)} of heap.</div>
            </div>
            <input
              type="range"
              min={1024}
              max={16384}
              step={512}
              value={s.defaultMemoryMb}
              onChange={(e) => dispatch({ type: "set-settings", patch: { defaultMemoryMb: Number(e.target.value) } })}
              style={{ width: 140, accentColor: "var(--accent)" }}
            />
          </div>
          <div className="setting-row">
            <div className="text">
              <div className="title">Show snapshots</div>
              <div className="desc">Include snapshot versions in the new-instance picker.</div>
            </div>
            <Switch
              on={s.showSnapshots}
              onChange={(showSnapshots) => dispatch({ type: "set-settings", patch: { showSnapshots } })}
              label="Show snapshots"
            />
          </div>
          <div className="setting-row">
            <div className="text">
              <div className="title">Confirm deletions</div>
              <div className="desc">Ask before removing instances, mods or accounts.</div>
            </div>
            <Switch
              on={s.confirmDeletes}
              onChange={(confirmDeletes) => dispatch({ type: "set-settings", patch: { confirmDeletes } })}
              label="Confirm deletions"
            />
          </div>
          <div className="setting-row">
            <div className="text">
              <div className="title">Language</div>
              <div className="desc">Interface language (desktop launcher ships 100+ locales).</div>
            </div>
            <select
              className="select"
              style={{ width: 150 }}
              value={s.language}
              onChange={(e) => dispatch({ type: "set-settings", patch: { language: e.target.value } })}
            >
              <option value="en_US">English (US)</option>
              <option value="en_GB">English (UK)</option>
              <option value="de_DE">Deutsch</option>
              <option value="fr_FR">Français</option>
              <option value="es_ES">Español</option>
              <option value="pt_BR">Português (BR)</option>
              <option value="ru_RU">Русский</option>
              <option value="zh_CN">简体中文</option>
              <option value="ja_JP">日本語</option>
            </select>
          </div>
        </div>

        <div className="panel" style={{ padding: 16 }}>
          <div className="section-title">Data</div>
          <div className="setting-row">
            <div className="text">
              <div className="title">Backup everything</div>
              <div className="desc">Download instances, accounts and settings as JSON.</div>
            </div>
            <button
              className="btn"
              onClick={() => {
                exportWholeState(state);
                pushToast({ tone: "ok", title: "Backup downloaded" });
              }}
            >
              <Icon name="download" size={14} />
              Export
            </button>
          </div>
          <div className="setting-row">
            <div className="text">
              <div className="title">Restore backup</div>
              <div className="desc">Import a Prism Web JSON backup. Replaces current data.</div>
            </div>
            <button className="btn" onClick={() => setImporting(true)}>
              <Icon name="upload" size={14} />
              Import
            </button>
          </div>
          <div className="setting-row">
            <div className="text">
              <div className="title">Launcher sources</div>
              <div className="desc">
                {javaManifest
                  ? `${javaManifest.files.length} Java files (${javaManifest.totalLines} lines) converted with Pygments ${javaManifest.style}.`
                  : "Not generated in this build."}
              </div>
            </div>
            <a
              className="btn"
              href="/java/index.html"
              target="_blank"
              rel="noreferrer"
              aria-disabled={!javaManifest}
              style={!javaManifest ? { pointerEvents: "none", opacity: 0.45 } : undefined}
            >
              <Icon name="external" size={14} />
              Open index
            </a>
          </div>
          <div className="setting-row">
            <div className="text">
              <div className="title">Storage used</div>
              <div className="desc">
                {bytes(storageBytes)} in local storage ·{" "}
                {state.instances.length} instances · {state.accounts.length} accounts
              </div>
            </div>
            <span className="badge">{new Blob([JSON.stringify(state)]).size > 4_000_000 ? "Large" : "Healthy"}</span>
          </div>
          <div className="setting-row">
            <div className="text">
              <div className="title">Reset to defaults</div>
              <div className="desc">Wipe local data and restore the sample instances.</div>
            </div>
            <button className="btn" data-variant="danger" onClick={() => setResetOpen(true)}>
              <Icon name="trash" size={14} />
              Reset
            </button>
          </div>
        </div>

        <div className="panel" style={{ padding: 16 }}>
          <div className="section-title">About</div>
          <div className="hstack" style={{ gap: 12, marginBottom: 12 }}>
            <img className="logo-on-dark" src="/logo-dark.svg" alt="Prism Launcher" style={{ height: 30 }} />
            <img className="logo-on-light" src="/logo.svg" alt="Prism Launcher" style={{ height: 30 }} />
            <div>
              <div style={{ fontSize: 13, fontWeight: 650 }}>Prism Launcher Web</div>
              <div className="small muted">0.1.0 · build {new Date().getFullYear()}.12</div>
            </div>
          </div>
          <p className="small muted" style={{ lineHeight: 1.6 }}>
            A browser port of the Prism Launcher instance manager. Same instance model, Modrinth catalogue and loader
            metadata as the desktop app — plus a console that runs the pre-launch pipeline in the browser.
          </p>
          <div className="hstack" style={{ marginTop: 12, gap: 8, flexWrap: "wrap" }}>
            <button className="btn" onClick={onAbout}>
              <Icon name="info" size={14} />
              What's ported?
            </button>
            <a className="btn" href="https://github.com/PrismLauncher/PrismLauncher" target="_blank" rel="noreferrer">
              <Icon name="external" size={14} />
              Source
            </a>
          </div>
        </div>
      </div>

      {resetOpen && (
        <ConfirmDialog
          title="Reset local data?"
          body="All instances, mods, accounts and settings in this browser are deleted and the sample instances are restored."
          confirmLabel="Reset everything"
          onCancel={() => setResetOpen(false)}
          onConfirm={() => {
            dispatch({ type: "reset" });
            setResetOpen(false);
            pushToast({ tone: "warn", title: "Data reset", detail: "Sample instances restored." });
          }}
        />
      )}

      {importing && (
        <Modal
          title="Restore backup"
          subtitle="Select a Prism Web .json backup"
          icon="upload"
          onClose={() => setImporting(false)}
          footer={
            <>
              <div className="grow" />
              <button className="btn" onClick={() => setImporting(false)}>
                Cancel
              </button>
              <button className="btn" data-variant="primary" onClick={() => fileRef.current?.click()}>
                <Icon name="folder" size={14} />
                Choose file
              </button>
            </>
          }
        >
          <p className="small soft" style={{ lineHeight: 1.6 }}>
            The import replaces the current instances, accounts and settings. Export a backup first if you want to keep
            them.
          </p>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            style={{ display: "none" }}
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              try {
                const text = await file.text();
                const next = hydrateImportedState(JSON.parse(text));
                if (!next) throw new Error("Not a Prism Web backup");
                dispatch({ type: "reset" });
                // Replay as individual actions so the reducer stays the source of truth.
                window.setTimeout(() => {
                  for (const inst of next.instances) dispatch({ type: "add-instance", instance: inst });
                  for (const acc of next.accounts) dispatch({ type: "add-account", account: acc });
                  dispatch({ type: "set-settings", patch: next.settings });
                }, 0);
                setImporting(false);
                pushToast({
                  tone: "ok",
                  title: "Backup restored",
                  detail: `${next.instances.length} instances, ${next.accounts.length} accounts`,
                });
              } catch (err) {
                pushToast({ tone: "error", title: "Import failed", detail: String((err as Error).message) });
              }
            }}
          />
        </Modal>
      )}
    </div>
  );
}
