# Prism Launcher Web

A browser port of the [Prism Launcher](https://github.com/PrismLauncher/PrismLauncher)
instance manager. Same instance model, same Modrinth catalogue, same loader
metadata — running as a static SPA with a thin API layer.

![routes](https://img.shields.io/badge/routes-instances%20·%20browse%20·%20news%20·%20accounts%20·%20settings-8a6ee8)

## Quick start

```bash
cd web
npm install
npm run dev          # http://0.0.0.0:4173 (UI + /api in one process)
```

```bash
npm run build        # tsc + vite → dist/
npm start            # serve dist/ and /api with zero deps (Node 18+)
npm test             # vitest integration tests (needs `npm run dev` running)
npm run java:html    # regenerate public/java/ (needs pygments; see below)
```

## What is ported

| Desktop Prism | Prism Web |
| --- | --- |
| Instance list, groups, search, sort | Same model, card grid, group chips, keyboard ⌘K search |
| New instance wizard (version × loader) | 3-step wizard driven by the live version manifest + Fabric/Quilt/Forge/NeoForge metadata |
| Instance settings (memory, JVM args, notes) | Editable, persisted, mirrored into `instance.cfg` on export |
| Modrinth browse (mods, packs, resources, shaders) | Search with version/loader facets, project detail, version picker, install into a matching instance |
| Enable/disable/remove content | Per-file toggles and removal, size accounting |
| Instance worlds (`saves/`) | **Worlds** tab: seeded saves with name, seed, size, game mode; create/rename/delete, and one click to generate that seed in the browser preview |
| Instance health ("why won't it launch") | **Instance check** on the Mods tab: loader mismatches, mods that do not list your Minecraft version, missing Fabric API, duplicate jars, tight memory |
| Retarget an instance | **Change version…** in instance settings: pick a new Minecraft version and loader (resolved live), see exactly which mods stop matching, then apply — incompatible mods are kept and disabled |
| Backups | **Backup** exports every instance, account, setting and world to JSON; **Import** restores it (validated, never half-applied) |
| Export instance | Real `.zip` with `instance.cfg`, `mmc-pack.json` and `mods/` manifests — importable by desktop Prism |
| News, accounts, settings | Ported; Microsoft sign-in is delegated to the official page |
| **Play** | **Play** screen: a complete MIT Minecraft client ([`zardoy/minecraft-web-client`](https://github.com/zardoy/minecraft-web-client), PrismarineJS) vendored into `public/play/` and embedded — 75 versions up to **26.3**, singleplayer worlds generated and saved in-browser. See [`docs/PLAY.md`](docs/PLAY.md) |
| Launch | Pre-launch pipeline (metadata, libraries, memory + mod sanity checks) runs **in the browser** and ends at a code hand-off: the launcher's Java sources, converted to HTML |
| Instance world rendering | **World** screen: Rust crate (`renderer/`) compiled to WebAssembly and drawn with `wgpu`/WebGPU — generated terrain, first-person camera, break/place. TS/WebGPU backend mirrors it so it runs before the wasm is built |
| `tools/java_to_html.py` | Pygments conversion of `libraries/launcher/**.java` → self-contained HTML pages + index + manifest (see below) |

### The one honest limitation

A browser tab cannot spawn a JVM, so the Prism **Launch** button cannot start a
Java instance. Instead the console resolves the version manifest, prints the
real component list, the exact `-Xmx`/JVM flags, scans the installed mods for
duplicates and memory traps, and then tells you to export to desktop. Everything
it prints is derived from the instance — no canned log lines.

Clicking **Play in browser** on any instance is different: that path does run the
game, using the vendored web client rather than the JVM. Java mods do not load
there (it is a protocol-level client, not a Forge/Fabric runtime) — the client's
own world/resource-pack/chat features are listed in [`docs/PLAY.md`](docs/PLAY.md).

## Playing Minecraft here

`public/play/` holds a prebuilt copy of the MIT `minecraft-web-client`, so there
is nothing to compile to try it:

```bash
npm run dev        # then open http://localhost:4173/#/play
```

It also accepts deep links — `#/play?server=play.example.net&version=26.3` — and
every instance has a **Play in browser** button that opens the client on that
instance's Minecraft version.

Joining an online server needs a WebSocket↔TCP bridge; the dev server and
`server.mjs` both mount one on their own origin (`lib/mcProxy.mjs`, ~200 lines,
no dependencies) and rewrite `/play/config.json` to `defaultProxy: ""`, which is
how mcraft.fun does it upstream. So `npm run dev` → pick a server → it connects,
with nothing to configure. Rebuilding the bundle (upstream commit, flags, the
deliberate deviations from their release) is documented in
[`docs/PLAY.md`](docs/PLAY.md); it is a generated artefact, never edit it by hand.

## Launcher sources, converted to HTML

`tools/java_to_html.py` is the generalised form of the classic one-file recipe
(`convert_java_to_html("HelloWorld.java", "HelloWorld.html")`). It keeps that
behaviour — a complete HTML document, monokai, line numbers — and adds
directory mode plus an index/manifest:

```bash
python3 -m venv .venv && .venv/bin/pip install pygments     # once
cd web && npm run java:html                                 # → web/public/java/
```

Output (committed so previews and CI don't need Python):

```
web/public/java/
  index.html                  browsable table of all sources
  manifest.json               { path, type, package, lines } per file
  org/prismlauncher/…/*.html  27 files, 2913 lines
  legacy/…                    the legacy 1.6-era launcher tree
```

In the app, **Instance → Console → “Run launcher code”** opens the converted
sources in a sandboxed iframe at the JVM hand-off; Settings links to the full
index. Regenerate whenever `libraries/launcher` changes — the test suite fails
if the manifest and pages drift apart.

## World renderer (Rust → wasm + WebGPU)

The **World** screen renders the port's instance world with a Rust crate
(`web/renderer`) through `wgpu`'s WebGPU backend. It is a *world preview*, not
Minecraft: generated terrain, day-lit faces, break/place and a camera — no
mobs, survival, redstone or networking, and it cannot load instance mods
(those are JVM bytecode).

| Piece | Where |
| --- | --- |
| World gen, chunk meshing, palette | `renderer/src/mesh.rs` (Rust) and `src/lib/world.ts` (mirror) |
| Camera, voxel DDA picking | `renderer/src/lib.rs`, `src/lib/world.ts` |
| Player physics (walk, jump, fly, collision) | `renderer/src/player.rs` and `src/lib/player.ts` |
| Saves (block edits + position per seed) | `src/lib/worldSave.ts` (`localStorage`) |
| wgpu surface/pipeline/WGSL | `renderer/src/render.rs` |
| `wasm-bindgen` API | `renderer/src/wasm.rs` |
| WebGPU fallback + backend switch | `src/lib/renderer.ts` |
| Screen | `src/screens/WorldScreen.tsx` (`#/world`) |

```bash
# optional: build the Rust renderer (needs rustup + wasm-pack)
rustup target add wasm32-unknown-unknown
npm run wasm:build     # → public/wasm/, picked up automatically
npm run wasm:test      # cargo test: world gen, meshing, camera, picking

# without a Rust toolchain the app uses src/lib/renderer.ts, same constants
```

Controls: click to capture the mouse, **WASD** walk, **Space** jump, **Shift**
sprint, **Ctrl** sneak, **F** fly, **LMB** break, **RMB** place, **1–0**/wheel
pick a block, **R** respawn, **H** HUD, **Esc** release. Ten block types, gravity
and collision, and everything you build is saved per seed in `localStorage` —
reload and your build is still there. Browsers need WebGPU (Chrome/Edge 113+);
without it the screen says so plainly instead of drawing a fake canvas.

## Architecture

```
web/
  index.html
  src/
    App.tsx               routing (hash), shell, about dialog
    screens/              instances, instance, browse, news, accounts, settings
    components/           sidebar, instance card, wizard, UI atoms
    lib/
      store.tsx           reducer + localStorage persistence + theming
      launch.tsx          pre-launch pipeline / console log
      api.ts              typed client for /api/*
      exporter.ts         Prism-compatible zip + JSON backups
      importer.ts         validated backup restore
    styles.css            design tokens, dark/light, responsive shell
  public/java/            Pygments output (generated, committed)
  api/
    catalog.mjs           the only place that talks to Mojang/Modrinth/loaders
    fixtures/             offline snapshot + generator
    v1/[...route].mjs     Vercel catch-all for the same router
  server.mjs              self-hosted production server
```

Why an API layer instead of calling Modrinth from the browser?

* no CORS negotiation with five different hosts,
* upstream calls and their fallbacks live in one file,
* the app keeps working offline thanks to the bundled snapshot (the UI labels
  the source as **Live catalogue** or **Offline snapshot**).

`/api/*` routes: `health`, `minecraft/versions`, `loaders?flavour=&mc=`,
`catalog?type=&q=&mc=&loader=&sort=`, `catalog/versions?project=`,
`catalog/project?project=`, `news`.

## Continuous integration

`.github/workflows/web.yml` runs on anything that touches `web/`:

- **Type-check, test, build** — `npx tsc --noEmit`, the pure test files, `npm run build`, then the
  integration tests against the built `server.mjs`, and a check that `dist/java/` still has the
  converted launcher pages.
- **Rust renderer** — `cargo test` on the host (world gen, meshing, physics, picking), `cargo check`
  for `wasm32-unknown-unknown`, and a real `wasm-pack build`. That job is what keeps
  `web/renderer` compiling; this repo does not commit its output.

## Deployment

### Vercel

`vercel.json` is committed: Vite preset, `dist` output, SPA rewrites and
`api/v1/[...route].mjs` as the catalogue function, plus COOP/COEP headers scoped
to `/play/*`. Online play on Vercel goes through the proxy list in
`public/play/config.json`; for same-origin play, self-host. Link the project with the
`web/` directory as the root:

```bash
cd web && vercel --prod
```

### Self-hosted

```bash
npm ci && npm run build
PORT=4173 HOST=0.0.0.0 node server.mjs
```

`server.mjs` also serves the in-browser game (`/play/`) and its TCP bridge
(`/api/vm/net`), so a self-hosted deploy offers online play from the same origin.
`PRISM_MC_PROXY=0` disables the bridge; `PRISM_MC_PROXY_PORTS` sets which
destination ports it will dial (default: the four Minecraft ports). Vercel cannot
run the bridge — serverless cannot hold a TCP tunnel — so there the client uses
the static proxy list in `public/play/config.json`.
```

The server binds `0.0.0.0`, serves hashed assets with immutable caching and
falls back to `index.html` for client routes.

### Supabase

There is no server-side database in this port — instances live in
`localStorage`, which keeps the app statically hostable and privacy-friendly.
If you want sync across devices, the state shape is a single JSON document
(`src/lib/types.ts → AppState`) that maps 1:1 onto a `snapshots` table
(`user_id`, `state jsonb`, `updated_at`); `exportWholeState` /
`hydrateImportedState` are the serialisation pair to build on. See
[`docs/SUPABASE.md`](docs/SUPABASE.md) for the schema and the small sync
adapter sketch.

## Testing

`test/app.test.tsx` mounts the real components against the real API middleware
and exercises: seeded library + loader metadata, filtering/groups, the launch
pipeline log, catalogue install into a matching instance, the new-instance
wizard, and theme switching.

`test/world.test.ts` covers the renderer core without a GPU: determinism per
seed, terrain limits, sea level, face culling, break/place round-trips, raycast
hits/misses, and the camera matrices landing in WebGPU's 0..1 clip space.
`test/worldscreen.test.tsx` checks the screen's honest WebGPU-unavailable state.
`test/play.test.tsx` covers the client launch URL (singleplayer vs server, seed,
username, proxy, version), the embed itself, deep-link parsing and the
empty-address guard. `test/mcproxy.test.ts` runs the TCP bridge for real — a local
echo server, a real HTTP handshake and real WebSocket frames — and checks the
port allowlist, malformed requests and unknown tokens. 89 tests across 10 files.

```bash
npm run dev     # terminal 1
npm test        # terminal 2
```

## Relationship to upstream

This directory is additive: it does not touch the Qt/C++ launcher. It reuses
the project's logo assets from `program_info/` and follows Prism's palette and
instance semantics so exports round-trip cleanly.
