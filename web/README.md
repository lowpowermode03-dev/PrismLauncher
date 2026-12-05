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
| Export instance | Real `.zip` with `instance.cfg`, `mmc-pack.json` and `mods/` manifests — importable by desktop Prism |
| News, accounts, settings | Ported; Microsoft sign-in is delegated to the official page |
| Launch | Pre-launch pipeline (metadata, libraries, memory + mod sanity checks) runs **in the browser** and ends at a code hand-off: the launcher's Java sources, converted to HTML |
| `tools/java_to_html.py` | Pygments conversion of `libraries/launcher/**.java` → self-contained HTML pages + index + manifest (see below) |

### The one honest limitation

A browser tab cannot spawn a JVM, so "Launch" cannot actually start Minecraft.
Instead the console resolves the version manifest, prints the real component
list, the exact `-Xmx`/JVM flags, scans the installed mods for duplicates and
memory traps, and then tells you to export to desktop. Everything it prints is
derived from the instance — no canned log lines.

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

## Deployment

### Vercel

`vercel.json` is committed: Vite preset, `dist` output, SPA rewrites and
`api/v1/[...route].mjs` as the catalogue function. Link the project with the
`web/` directory as the root:

```bash
cd web && vercel --prod
```

### Self-hosted

```bash
npm ci && npm run build
PORT=4173 HOST=0.0.0.0 node server.mjs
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

```bash
npm run dev     # terminal 1
npm test        # terminal 2
```

## Relationship to upstream

This directory is additive: it does not touch the Qt/C++ launcher. It reuses
the project's logo assets from `program_info/` and follows Prism's palette and
instance semantics so exports round-trip cleanly.
