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

## What works, and what needs a proxy

A browser cannot open a raw TCP socket, so the client reaches a server through a
WebSocket bridge (upstream ships `server.js`, a `net-browserify` endpoint):

* **Singleplayer** — no network needed. World generation, saving and loading all
  happen locally in the tab.
* **Online servers** — needs a proxy. The shipped
  [`public/play/config.json`](../public/play/config.json) lists upstream's public
  proxies (`proxy.mcraft.fun` and friends); replace `defaultProxy` /
  `defaultProxies` with your own before deploying anything real. Run your own with
  upstream's `server.js` (Node + `express`, `compression`, `cors`, `net-browserify`):

  ```sh
  node server.js --prod --timeout 10000   # then set defaultProxy to that origin
  ```

  Vercel's serverless runtime cannot host this — WebSockets to arbitrary TCP
  targets are out of scope for it. That is why the *launcher* deploys anywhere but
  the *online-server* part of the game needs a small always-on host.
* **Accounts** — offline-mode usernames by default. Online-mode sessions need a
  real Microsoft login flow, which upstream does not implement; join servers with
  `online-mode=false`, or supply your own proxy that handles auth.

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
