import { useEffect, useMemo, useState } from "react";
import { Icon } from "../lib/Icons";
import { useStore } from "../lib/store";

/**
 * The real thing: `github.com/zardoy/minecraft-web-client` (MIT, PrismarineJS)
 * built into `public/play/` and embedded here. A browser can't open a TCP
 * socket to a Minecraft server, so that client speaks the protocol through a
 * WebSocket proxy — singleplayer worlds are generated locally and work offline.
 *
 * The upstream app reads its launch options from the query string
 * (`src/appParams.ts`): ip / version / username / autoConnect / singleplayer / seed.
 */

const VERSIONS = [
  "26.3",
  "26.2",
  "26.1",
  "1.21.6",
  "1.21.5",
  "1.21.4",
  "1.21.1",
  "1.20.6",
  "1.20.4",
  "1.20.1",
  "1.19.4",
  "1.18.2",
  "1.16.5",
  "1.12.2",
  "1.8.9",
];

const CLIENT_URL = "/play/index.html";

export interface PlayOptions {
  mode: "singleplayer" | "server";
  server: string;
  version: string;
  username: string;
  seed: string;
  /** WebSocket bridge for server play; empty = whatever config.json lists. */
  proxy?: string;
}

export function buildClientUrl(opts: PlayOptions): string {
  const qs = new URLSearchParams();
  qs.set("version", opts.version);
  if (opts.username) qs.set("username", opts.username);
  if (opts.mode === "singleplayer") {
    qs.set("singleplayer", "true");
    if (opts.seed) qs.set("seed", opts.seed);
  } else {
    qs.set("ip", opts.server.trim());
    qs.set("autoConnect", "true");
    qs.set("lockConnect", "true");
    if (opts.proxy?.trim()) qs.set("proxy", opts.proxy.trim());
  }
  return `${CLIENT_URL}?${qs.toString()}`;
}

export function PlayScreen({
  initialServer,
  initialVersion,
}: {
  initialServer?: string;
  initialVersion?: string;
}) {
  const { activeAccount, pushToast } = useStore();
  const [mode, setMode] = useState<"singleplayer" | "server">(initialServer ? "server" : "singleplayer");
  const [server, setServer] = useState(initialServer ?? "");
  const [version, setVersion] = useState(
    initialVersion && VERSIONS.includes(initialVersion) ? initialVersion : "26.3",
  );
  const [username, setUsername] = useState(activeAccount?.username ?? "PrismPlayer");
  const [seed, setSeed] = useState("");
  const [proxy, setProxy] = useState("");
  const [launched, setLaunched] = useState(false);
  const [nonce, setNonce] = useState(0);
  // null = not measured yet; the client needs this for its SharedArrayBuffer paths
  const [isolated, setIsolated] = useState<boolean | null>(null);
  // A worldgen datapack next to the client means vanilla terrain is available;
  // without one the build starts new worlds flat.
  const [hasWorldgenPack, setHasWorldgenPack] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/play/gendata-ext.zip", { method: "HEAD" })
      .then((res) => {
        if (!cancelled) setHasWorldgenPack(res.ok && !(res.headers.get("content-type") ?? "").includes("text/html"));
      })
      .catch(() => {
        if (!cancelled) setHasWorldgenPack(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const url = useMemo(
    () => buildClientUrl({ mode, server, version, username, seed, proxy }),
    [mode, server, version, username, seed, proxy],
  );

  const launch = () => {
    if (mode === "server" && !server.trim()) {
      pushToast({ tone: "warn", title: "Enter a server address", detail: "Like play.example.net or 1.2.3.4:25565." });
      return;
    }
    setLaunched(true);
    setNonce((n) => n + 1);
  };

  return (
    <div className="content-inner" data-wide="true" style={{ paddingBottom: 10 }}>
      <div className="panel" style={{ padding: 12, marginBottom: 10 }}>
        <div className="hstack" style={{ gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <div className="chip-group hstack" style={{ gap: 4 }}>
            <button className="chip" data-active={mode === "singleplayer"} onClick={() => setMode("singleplayer")}>
              <Icon name="box" size={12} /> Singleplayer
            </button>
            <button className="chip" data-active={mode === "server"} onClick={() => setMode("server")}>
              <Icon name="cloud" size={12} /> Server
            </button>
          </div>

          {mode === "server" ? (
            <input
              className="input"
              style={{ maxWidth: 260 }}
              placeholder="play.example.net:25565"
              value={server}
              onChange={(e) => setServer(e.target.value)}
              aria-label="Server address"
              spellCheck={false}
            />
          ) : (
            <input
              className="input"
              style={{ maxWidth: 150 }}
              placeholder="Seed (optional)"
              value={seed}
              onChange={(e) => setSeed(e.target.value.replace(/[^0-9-]/g, ""))}
              aria-label="World seed"
            />
          )}

          <select
            className="select"
            style={{ width: 118, height: 32 }}
            value={version}
            onChange={(e) => setVersion(e.target.value)}
            aria-label="Minecraft version"
          >
            {VERSIONS.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>

          {mode === "server" && (
            <input
              className="input"
              style={{ maxWidth: 210 }}
              placeholder="Proxy (wss://…, default automatic)"
              value={proxy}
              onChange={(e) => setProxy(e.target.value)}
              aria-label="WebSocket proxy"
              spellCheck={false}
              title="Browsers cannot open TCP sockets, so the client needs a bridge. Left empty it uses this origin (server.mjs and the dev server both mount one at /api/vm/net); set it only to point at a different bridge."
            />
          )}

          <input
            className="input"
            style={{ maxWidth: 150 }}
            value={username}
            onChange={(e) => setUsername(e.target.value.slice(0, 16))}
            aria-label="Username"
            spellCheck={false}
          />

          <button className="btn" data-variant="primary" onClick={launch}>
            <Icon name="play" size={14} />
            {launched ? "Restart client" : mode === "server" ? "Connect" : "Play"}
          </button>
          <a className="btn" href={url} target="_blank" rel="noreferrer" title="Open the client in its own tab">
            <Icon name="external" size={14} />
            New tab
          </a>
        </div>
        {mode === "singleplayer" && hasWorldgenPack === false && (
          <div className="hstack small muted" style={{ marginTop: 8, gap: 6, alignItems: "flex-start" }}>
            <Icon name="info" size={12} />
            <span>
              New worlds start as <strong>flat</strong> here: vanilla terrain needs Mojang's worldgen datapack, which this
              deployment does not redistribute. Switch <em>World Type</em> in the client's world setup if you added one
              (see <span className="mono">web/docs/PLAY.md</span>).
            </span>
          </div>
        )}
        {launched && (
          <div className="hstack small muted" style={{ marginTop: 8, gap: 8, flexWrap: "wrap" }}>
            <Icon name="info" size={12} />
            <span>
              Running the MIT <a href="https://github.com/zardoy/minecraft-web-client" target="_blank" rel="noreferrer">minecraft-web-client</a>{" "}
              (PrismarineJS) build in <span className="mono">/play</span>. Singleplayer generates and saves locally in this
              browser; server sessions are bridged through <span className="mono">/api/vm/net</span> on this same origin
              (see <span className="mono">web/docs/PLAY.md</span>).
            </span>
            <button className="btn" data-size="sm" onClick={() => setNonce((n) => n + 1)}>
              <Icon name="refresh" size={12} /> Reload
            </button>
            {isolated !== null && (
              <span className="badge" data-tone={isolated ? "ok" : "warn"} title="crossOriginIsolated inside the client: needed for its SharedArrayBuffer paths. If this says no, the host is dropping COOP/COEP.">
                <span className="dot" /> {isolated ? "isolated" : "not isolated"}
              </span>
            )}
          </div>
        )}
      </div>

      {launched ? (
        <div className="panel" style={{ padding: 0, overflow: "hidden", borderRadius: "var(--radius-xl)" }}>
          <iframe
            key={nonce}
            src={url}
            title="Minecraft web client"
            allow="fullscreen; pointer-lock; clipboard-write; gamepad; autoplay; microphone"
            onLoad={(e) => {
              try {
                setIsolated(Boolean(e.currentTarget.contentWindow?.crossOriginIsolated));
              } catch {
                setIsolated(false);
              }
            }}
            style={{ display: "block", width: "100%", height: "min(74vh, 820px)", border: 0, background: "#000" }}
          />
        </div>
      ) : (
        <div
          className="panel"
          style={{
            padding: 28,
            textAlign: "center",
            backgroundImage: "url(/play/loading-bg.jpg)",
            backgroundSize: "cover",
            backgroundPosition: "center",
          }}
        >
          <div style={{ padding: "26px 18px", borderRadius: 16, background: "rgb(12 14 22 / 0.62)", backdropFilter: "blur(3px)" }}>
            <h3 style={{ fontSize: 17, fontWeight: 700, marginBottom: 6 }}>Play Minecraft in this tab</h3>
            <p className="small" style={{ maxWidth: 560, margin: "0 auto", lineHeight: 1.6, color: "#cdd6ea" }}>
              A real client — not a preview. It speaks the Minecraft protocol from the browser, renders the world with
              WebGL, and saves singleplayer worlds locally. Pick a version (26.3 is the current release) and press Play, or
              point it at a server.
            </p>
            <div className="hstack" style={{ justifyContent: "center", gap: 8, marginTop: 14, flexWrap: "wrap" }}>
              <button
                className="btn"
                data-variant="primary"
                onClick={() => {
                  setMode("singleplayer");
                  setLaunched(true);
                  setNonce((n) => n + 1);
                }}
              >
                <Icon name="play" size={14} /> Play singleplayer
              </button>
              <button className="btn" onClick={() => setMode("server")}>
                <Icon name="cloud" size={14} /> Join a server
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
