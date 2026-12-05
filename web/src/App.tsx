import { useCallback, useEffect, useMemo, useState } from "react";
import { Sidebar } from "./components/Sidebar";
import { InstancesScreen } from "./screens/InstancesScreen";
import { InstanceScreen } from "./screens/InstanceScreen";
import { BrowseScreen } from "./screens/BrowseScreen";
import { WorldScreen } from "./screens/WorldScreen";
import { PlayScreen } from "./screens/PlayScreen";
import { NewsScreen } from "./screens/NewsScreen";
import { AccountsScreen } from "./screens/AccountsScreen";
import { SettingsScreen } from "./screens/SettingsScreen";
import { NewInstanceWizard } from "./components/NewInstanceWizard";
import { Modal, Toasts } from "./components/Ui";
import { Icon } from "./lib/Icons";
import { useStore } from "./lib/store";
import { parseHash, toHash, type RouteState } from "./lib/routes";
import { useLauncher } from "./lib/launch";
import type { CatalogHit } from "./lib/types";

export function App() {
  const { state, dispatch } = useStore();
  const [route, setRoute] = useState<RouteState>(() => parseHash(location.hash));
  const [instanceTab, setInstanceTab] = useState<"overview" | "settings" | undefined>();
  const [wizard, setWizard] = useState<{ pack: CatalogHit | null } | null>(null);
  const [about, setAbout] = useState(false);
  const [browseSeed, setBrowseSeed] = useState<{ type?: string; mc?: string }>({});

  const navigate = useCallback((next: RouteState) => {
    const hash = toHash(next);
    if (location.hash !== hash) history.pushState(null, "", hash);
    setRoute(next);
    if (next.route !== "instance") setInstanceTab(undefined);
  }, []);

  useEffect(() => {
    const onPop = () => setRoute(parseHash(location.hash));
    window.addEventListener("popstate", onPop);
    window.addEventListener("hashchange", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("hashchange", onPop);
    };
  }, []);

  const launcher = useLauncher(state.instances, (id) => {
    dispatch({ type: "play-instance", id, seconds: 0 });
  });

  // Keyboard: ⌘K / Ctrl+K focuses the local search on the instances page.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        navigate({ route: "instances" });
        setTimeout(() => {
          const el = document.querySelector<HTMLInputElement>('input[aria-label="Search instances"]');
          el?.focus();
        }, 60);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navigate]);

  const title = useMemo(() => {
    switch (route.route) {
      case "instances":
        return { title: "Instances", sub: "Manage your Minecraft installations" };
      case "instance":
        return { title: state.instances.find((i) => i.id === route.instanceId)?.name ?? "Instance", sub: "Instance details" };
      case "browse":
        return { title: "Browse", sub: "Modrinth catalogue" };
      case "play":
        return { title: "Play", sub: "Minecraft in the browser (web client)" };
      case "world":
        return { title: "World", sub: "WebGPU world preview (Rust/wgpu)" };
      case "news":
        return { title: "News", sub: "From the Prism Launcher team" };
      case "accounts":
        return { title: "Accounts", sub: "Local profiles and sign-in" };
      default:
        return { title: "Settings", sub: "Launcher configuration" };
    }
  }, [route, state.instances]);

  useEffect(() => {
    document.title = `${title.title} · Prism Launcher Web`;
  }, [title.title]);

  const openInstance = (id: string, tab?: "overview" | "settings") => {
    setInstanceTab(tab);
    navigate({ route: "instance", instanceId: id });
  };

  return (
    <div className="app">
      <Sidebar route={route.route} onNavigate={(r) => navigate({ route: r })} />

      <main className="main">
        <header className="topbar">
          <div>
            <h1>{title.title}</h1>
            <div className="sub">{title.sub}</div>
          </div>
          <div className="grow" />
          <button
            className="icon-btn"
            title="Theme"
            aria-label="Toggle theme"
            onClick={() =>
              dispatch({
                type: "set-settings",
                patch: { theme: state.settings.theme === "dark" ? "light" : "dark" },
              })
            }
          >
            <Icon name={state.settings.theme === "dark" ? "sun" : "moon"} size={17} />
          </button>
          <button className="btn" data-size="sm" onClick={() => setAbout(true)}>
            <Icon name="info" size={14} />
            <span className="hide-sm">About this port</span>
          </button>
        </header>

        <div className="content" key={route.route + (route.instanceId ?? "")}>
          {route.route === "instances" && (
            <InstancesScreen
              onOpen={openInstance}
              onNew={() => setWizard({ pack: null })}
              launch={launcher}
            />
          )}
          {route.route === "instance" && route.instanceId && (
            <InstanceScreen
              instanceId={route.instanceId}
              launch={launcher}
              initialTab={instanceTab}
              onBack={() => navigate({ route: "instances" })}
              onBrowse={(type, mc) => {
                setBrowseSeed({ type, mc });
                navigate({ route: "browse", browseType: type });
              }}
              onPreviewWorld={(seed) => navigate({ route: "world", worldSeed: seed })}
              onPlayBrowser={(mcVersion) => navigate({ route: "play", playVersion: mcVersion })}
            />
          )}
          {route.route === "browse" && (
            <BrowseScreen
              key={browseSeed.type ?? route.browseType ?? "default"}
              initialType={browseSeed.type ?? route.browseType}
              initialProject={route.browseProject}
              openInstall={(pack) => setWizard({ pack })}
              onOpenInstance={(id) => openInstance(id)}
            />
          )}
          {route.route === "play" && (
            <PlayScreen key={`${route.playServer ?? ""}|${route.playVersion ?? ""}`} initialServer={route.playServer} initialVersion={route.playVersion} />
          )}
          {route.route === "world" && <WorldScreen seed={route.worldSeed} />}
          {route.route === "news" && <NewsScreen />}
          {route.route === "accounts" && <AccountsScreen />}
          {route.route === "settings" && <SettingsScreen onAbout={() => setAbout(true)} />}
        </div>
      </main>

      {wizard && (
        <NewInstanceWizard
          initialPack={wizard.pack}
          onClose={() => setWizard(null)}
          onCreated={(id) => {
            setWizard(null);
            openInstance(id);
          }}
        />
      )}

      {about && (
        <Modal
          size="lg"
          title="Prism Launcher, ported to the browser"
          subtitle="What is real, what is simulated, and why"
          icon="sparkles"
          onClose={() => setAbout(false)}
          footer={
            <>
              <a
                className="btn"
                href="https://github.com/PrismLauncher/PrismLauncher"
                target="_blank"
                rel="noreferrer"
              >
                <Icon name="external" size={14} />
                Upstream repository
              </a>
              <div className="grow" />
              <button className="btn" data-variant="primary" onClick={() => setAbout(false)}>
                Got it
              </button>
            </>
          }
        >
          <p className="soft" style={{ fontSize: 13, lineHeight: 1.7 }}>
            The desktop launcher is a Qt/C++ app that spawns a JVM. A browser tab cannot do that, so this port keeps the
            parts that translate cleanly to the web and is explicit about the boundary:
          </p>
          <div className="vstack" style={{ gap: 8 }}>
            <Fact tone="ok" title="Instance management" body="Create instances with a Minecraft version and loader, edit name/group/memory/JVM args, duplicate, delete — same instance model as mmc-pack.json + instance.cfg." />
            <Fact tone="ok" title="Modrinth catalogue" body="Search mods, modpacks, resource packs and shaders with version/loader facets, inspect versions, install into a matching instance." />
            <Fact tone="ok" title="Loader metadata" body="Version manifest and Fabric/Quilt/Forge/NeoForge build lists are fetched through the API layer, with a bundled snapshot when offline." />
            <Fact tone="ok" title="Portable export" body="Every instance exports as a Prism-compatible .zip (instance.cfg, mmc-pack.json, mods/) that desktop Prism can import." />
            <Fact tone="warn" title="Launch pipeline" body="The console runs metadata resolution, memory and mod sanity checks for real, then stops at the JVM hand-off: browsers cannot start Java. Export and import to desktop to actually play." />
            <Fact tone="ok" title="World preview (Rust + WebGPU)" body="web/renderer is a Rust crate using wgpu (WebGPU in the browser, Metal/Vulkan natively later): deterministic voxel world gen, per-chunk meshing, player physics with collision and jumping, ten block types, a voxel DDA picker and per-seed saves of everything you build. A TypeScript/WebGPU backend mirrors it so the preview runs today; `npm run wasm:build` compiles the Rust one and the app picks it up automatically." />
            <Fact tone="ok" title="Instance checks and backups" body="The Mods tab lints an instance the way the desktop launcher does before a launch: wrong-loader mods, mods that do not list your Minecraft version, the missing Fabric API trap, duplicate jars, tight memory. Instance settings can retarget the version and loader — with the mod damage shown first. Backup/Import round-trips every instance, account, setting and world as one JSON file." />
            <Fact tone="warn" title="Not Minecraft" body="The preview has generated terrain, break/place and a camera. No mobs, survival, redstone, or network play — and it cannot load your instance's mods, because those are JVM bytecode." />
            <Fact tone="ok" title="Launcher sources" body="The Java entry point (libraries/launcher) is converted to syntax-highlighted HTML by tools/java_to_html.py with Pygments, and is browsable from the console's hand-off — the closest a browser gets to running the game." />
            <Fact tone="warn" title="Accounts" body="Microsoft sign-in is delegated to the official page; no tokens are stored in the browser. Offline accounts get a deterministic UUID." />
          </div>
        </Modal>
      )}

      <Toasts />
    </div>
  );
}

function Fact({ tone, title, body }: { tone: "ok" | "warn"; title: string; body: string }) {
  return (
    <div className="panel hstack" style={{ padding: 12, gap: 10, alignItems: "flex-start" }}>
      <Icon
        name={tone === "ok" ? "check" : "info"}
        size={16}
        style={{ color: tone === "ok" ? "var(--ok)" : "var(--warn)", marginTop: 1, flexShrink: 0 }}
      />
      <div>
        <div style={{ fontSize: 12.5, fontWeight: 650 }}>{title}</div>
        <div className="small muted" style={{ lineHeight: 1.55, marginTop: 2 }}>
          {body}
        </div>
      </div>
    </div>
  );
}
