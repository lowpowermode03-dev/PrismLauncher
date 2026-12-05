# Playing Minecraft in the browser

`#/play` embeds a complete Minecraft client. It is the MIT-licensed
[`zardoy/minecraft-web-client`](https://github.com/zardoy/minecraft-web-client)
(© 2020 PrismarineJS), pinned at commit `ea6d94a` and built into
[`web/public/play/`](../public/play) — a static bundle served next to the
launcher, so `npm run dev` and `npm start` both give you a playable page.

| | |
|---|---|
| Entry point | `/play/index.html` (also `/play/`) |
| Launcher route | `#/play`, deep links `#/play?server=host&version=26.3` |
| Versions | 75 protocol versions, 1.8 → 26.3 (default **26.3**) |
| Renderer | WebGL2 (three.js) + Rust/WASM mesher (`mesherWasm.js`) |
| Worlds | generated in-browser, saved to IndexedDB, offline-capable |
| Licence | MIT, full text at [`public/play/LICENSE.txt`](../public/play/LICENSE.txt) |

## Online servers: the same bridge mcraft.fun runs

A browser cannot open a raw TCP socket, so a Minecraft session has to be tunnelled
over WebSocket. That is the whole difference between "it loads" and "it connects":
[`mcraft.fun`](https://mcraft.fun) is not magic — it is upstream's `server.js`,
which mounts a `net-browserify` bridge on its own origin and rewrites
`/config.json` to `defaultProxy: ""` so the client talks to the same host it was
loaded from.

Prism Web does exactly that, with no server framework at all:

| Piece | Where |
| --- | --- |
| Bridge (HTTP handshake + WebSocket↔TCP, RFC 6455 in ~200 lines) | `lib/mcProxy.mjs` |
| Mounted in production | `server.mjs` → `/api/vm/net/connect`, `/api/vm/net/socket` |
| Mounted in dev | `vite.config.ts` (same paths, so localhost behaves like prod) |
| Client told to use it | `/play/config.json` is rewritten with `defaultProxy: ""` |

```sh
npm run dev                  # dev bridge on :4173
npm run build && npm start   # production bridge on :4173
PRISM_MC_PROXY=0 npm start   # bridge off: fall back to the static proxy list
PRISM_MC_PROXY_PORTS=25565,25566,19132,19133   # default allowlist
PRISM_MC_PROXY_PORTS='*'     # any port (only on a network you trust)
PRISM_MC_PROXY_CONNECTIONS=64
PRISM_MC_PROXY_LOG=1
```

Because the allowlist defaults to the Minecraft ports, a public deployment is not
an open relay. Server sessions still need the *server* to be reachable from
wherever this app runs, which is why a laptop-style deploy works better than a
serverless one.

**Vercel** can serve everything else (launcher, `/play` bundle, API), but it
cannot host this bridge: serverless functions do not keep WebSocket/TCP tunnels
alive. There the static `config.json` is served unchanged, so the client uses the
public proxies upstream lists (`proxy.mcraft.fun`, …). Point it at your own bridge
first if you do not want a third party in the loop.

* **Singleplayer** — no network needed at all. World generation, saving and
  loading happen locally in the tab.
* **Accounts** — offline-mode usernames. Online-mode sessions need a real
  Microsoft login flow, which upstream does not implement; join servers with
  `online-mode=false`, or supply a bridge that handles auth.

## Cross-origin isolation

The client's `SharedArrayBuffer` paths want a cross-origin isolated document, so
`/play/*` is served with `Cross-Origin-Opener-Policy: same-origin` and
`Cross-Origin-Embedder-Policy: require-corp`. The headers are deliberately scoped
to `/play/` in all three servers (`vite.config.ts`, `server.mjs`, `vercel.json`) —
putting COEP on the launcher itself would block Modrinth's cross-origin icons.

## Rebuilding the bundle

Never patch files under `public/play/` by hand; regenerate them:

```sh
node scripts/build-play-client.mjs            # uses the pinned commit
node scripts/build-play-client.mjs --ref main # or track upstream
```

The script clones upstream, installs with pnpm, builds with the environment
overrides this sandbox needs (no gendata download, placeholder worldgen datapack),
drops the 44 MB of source maps, strips the third-party analytics tag and copies
the result here.

Deviations from upstream's release build, all deliberate:

1. source maps removed (36 MB instead of 80 MB in the repo);
2. the `cloud.umami.is` analytics script is stripped — this deployment does not
   report usage to a third party;
3. `generated/mc-worldgen-data.zip` is a placeholder, because the real datapack is
   downloaded from Mojang at build time and redistributing it is not something this
   repository does. Anthology/hyphenated worldgen presets will therefore fall back
   to the built-in generator;
4. no Mojang assets, sounds or textures are stored in git — the client fetches the
   textures it needs (or uses its own placeholders).

## Attribution

MIT requires the notice to travel with the code: `public/play/LICENSE.txt` is the
upstream licence, `NOTICE.md` records the source repository, commit and the
changes above, and the Play screen links back to the project.
