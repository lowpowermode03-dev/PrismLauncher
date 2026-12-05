import { useState } from "react";
import { Icon } from "../lib/Icons";
import { accentFor, relativeTime, uid } from "../lib/format";
import { useStore } from "../lib/store";
import { downloadAccount, offlineUuid } from "../lib/exporter";
import { ConfirmDialog, EmptyState, Modal, Tile } from "../components/Ui";
import type { Account } from "../lib/types";

export function AccountsScreen() {
  const { state, dispatch, pushToast, activeAccount } = useStore();
  const [adding, setAdding] = useState(false);
  const [username, setUsername] = useState("");
  const [remove, setRemove] = useState<Account | null>(null);
  const [microsoftOpen, setMicrosoftOpen] = useState(false);

  const add = () => {
    const name = username.trim();
    if (!name) return;
    if (state.accounts.some((a) => a.username.toLowerCase() === name.toLowerCase())) {
      pushToast({ tone: "error", title: "Account already added", detail: `${name} is already in the list.` });
      return;
    }
    const account: Account = {
      id: uid("acc"),
      username: name,
      kind: "offline",
      uuid: offlineUuid(name),
      accent: accentFor(name),
      createdAt: new Date().toISOString(),
      active: true,
    };
    dispatch({ type: "add-account", account });
    setUsername("");
    setAdding(false);
    pushToast({ tone: "ok", title: "Account added", detail: `${name} is now active.` });
  };

  return (
    <div className="content-inner">
      <div className="hstack" style={{ marginBottom: 16, flexWrap: "wrap", gap: 10 }}>
        <div>
          <h2 style={{ fontSize: 19, fontWeight: 720, letterSpacing: "-0.02em" }}>Accounts</h2>
          <p className="small muted" style={{ marginTop: 2 }}>
            Offline accounts work locally; Microsoft sign-in hands off to the official page.
          </p>
        </div>
        <div className="grow" />
        <button className="btn" onClick={() => setMicrosoftOpen(true)}>
          <Icon name="cloud" size={14} />
          Add Microsoft account
        </button>
        <button className="btn" data-variant="primary" onClick={() => setAdding(true)}>
          <Icon name="plus" size={15} />
          Add offline account
        </button>
      </div>

      {activeAccount && (
        <div
          className="card"
          style={{
            padding: 16,
            marginBottom: 16,
            display: "flex",
            gap: 14,
            alignItems: "center",
            background: `linear-gradient(100deg, color-mix(in srgb, ${activeAccount.accent} 16%, var(--surface)), var(--surface) 60%)`,
          }}
        >
          <Tile label={activeAccount.username.slice(0, 2).toUpperCase()} accent={activeAccount.accent} size="lg" shape="round" />
          <div style={{ minWidth: 0 }}>
            <div className="hstack" style={{ gap: 8 }}>
              <b style={{ fontSize: 15 }}>{activeAccount.username}</b>
              <span className="badge" data-tone="ok">
                <span className="dot" />
                Active
              </span>
            </div>
            <div className="small muted mono" style={{ marginTop: 3 }}>
              {activeAccount.uuid}
            </div>
          </div>
        </div>
      )}

      {state.accounts.length === 0 ? (
        <EmptyState
          icon="accounts"
          title="No accounts yet"
          body="Add an offline account to label your launches, or sign in with Microsoft (the web port links out — no tokens are stored here)."
          action={
            <button className="btn" data-variant="primary" onClick={() => setAdding(true)} style={{ marginTop: 4 }}>
              <Icon name="plus" size={14} />
              Add offline account
            </button>
          }
        />
      ) : (
        <div className="res-list">
          {state.accounts.map((a) => (
            <div key={a.id} className="res-row">
              <Tile label={a.username.slice(0, 2).toUpperCase()} accent={a.accent} size="sm" shape="round" />
              <div className="body">
                <div className="name">
                  {a.username}{" "}
                  {a.active && (
                    <span className="badge" data-tone="ok" style={{ marginLeft: 6 }}>
                      active
                    </span>
                  )}
                </div>
                <div className="small muted">
                  {a.kind === "offline" ? "Offline" : "Microsoft"} · added {relativeTime(a.createdAt)}
                </div>
              </div>
              <div className="actions">
                {!a.active && (
                  <button className="btn" data-size="sm" onClick={() => dispatch({ type: "activate-account", id: a.id })}>
                    Use
                  </button>
                )}
                <button className="icon-btn" onClick={() => downloadAccount(a)} aria-label="Export account descriptor" title="Export .json">
                  <Icon name="download" size={15} />
                </button>
                <button
                  className="icon-btn"
                  onClick={() => {
                    if (state.settings.confirmDeletes) setRemove(a);
                    else {
                      dispatch({ type: "remove-account", id: a.id });
                      pushToast({ tone: "warn", title: "Account removed", detail: a.username });
                    }
                  }}
                  aria-label="Remove account"
                  title="Remove"
                >
                  <Icon name="trash" size={15} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="panel" style={{ padding: 14, marginTop: 18, background: "var(--surface-2)" }}>
        <div className="hstack small" style={{ gap: 8, marginBottom: 6 }}>
          <Icon name="shield" size={14} />
          <b>How accounts work in the browser</b>
        </div>
        <p className="small muted" style={{ lineHeight: 1.6 }}>
          Prism Web never sees a password or an OAuth token: Microsoft sign-in opens the official page and the desktop
          launcher completes device-code auth. Offline accounts are just a labelled identity with a deterministic UUID,
          useful for naming exports and profiles.
        </p>
      </div>

      {adding && (
        <Modal
          title="Add offline account"
          subtitle="No password, no network — just a local profile name"
          icon="accounts"
          onClose={() => setAdding(false)}
          footer={
            <>
              <div className="grow" />
              <button className="btn" onClick={() => setAdding(false)}>
                Cancel
              </button>
              <button className="btn" data-variant="primary" onClick={add} disabled={!username.trim()}>
                Add account
              </button>
            </>
          }
        >
          <div className="field">
            <label>Username</label>
            <input
              className="input"
              autoFocus
              value={username}
              placeholder="e.g. CraftyBuilder"
              maxLength={16}
              onChange={(e) => setUsername(e.target.value.replace(/[^A-Za-z0-9_]/g, ""))}
              onKeyDown={(e) => e.key === "Enter" && add()}
            />
            <span className="hint">Minecraft usernames are 3–16 characters: letters, numbers and underscores.</span>
          </div>
          {username && (
            <div className="panel hstack" style={{ padding: 12, gap: 10, background: "var(--surface-2)" }}>
              <Tile label={username.slice(0, 2).toUpperCase()} accent={accentFor(username)} size="sm" shape="round" />
              <div>
                <div className="small" style={{ fontWeight: 620 }}>
                  {username}
                </div>
                <div className="small muted mono">{offlineUuid(username)}</div>
              </div>
            </div>
          )}
        </Modal>
      )}

      {microsoftOpen && (
        <Modal
          title="Microsoft sign-in"
          icon="cloud"
          size="sm"
          onClose={() => setMicrosoftOpen(false)}
          footer={
            <>
              <div className="grow" />
              <button className="btn" onClick={() => setMicrosoftOpen(false)}>
                Close
              </button>
              <a
                className="btn"
                data-variant="primary"
                href="https://www.microsoft.com/link"
                target="_blank"
                rel="noreferrer"
              >
                <Icon name="external" size={14} />
                Open sign-in
              </a>
            </>
          }
        >
          <p className="soft" style={{ fontSize: 13, lineHeight: 1.65 }}>
            A browser tab cannot complete the Minecraft launch handshake, and storing tokens in local storage would be
            unsafe. Prism Web therefore hands sign-in to the official Microsoft page; once signed in on desktop, export
            your instances here and import them in Prism Launcher to use the account.
          </p>
          <div className="small muted mono" style={{ wordBreak: "break-all" }}>
            https://www.microsoft.com/link
          </div>
        </Modal>
      )}

      {remove && (
        <ConfirmDialog
          title="Remove account?"
          body={`${remove.username} will be removed from this browser. Instances and mods are not affected.`}
          confirmLabel="Remove"
          onCancel={() => setRemove(null)}
          onConfirm={() => {
            dispatch({ type: "remove-account", id: remove.id });
            pushToast({ tone: "warn", title: "Account removed", detail: remove.username });
            setRemove(null);
          }}
        />
      )}
    </div>
  );
}
