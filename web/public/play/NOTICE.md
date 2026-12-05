## Third-party code in this directory

`web/public/play/` is a compiled copy of
[`zardoy/minecraft-web-client`](https://github.com/zardoy/minecraft-web-client),
licensed MIT (© 2020 PrismarineJS). Build artefact, commit `ea6d94a`.

Modified for this deployment:

* source maps deleted (bundle 36 MB instead of 80 MB);
* the `cloud.umami.is` analytics script removed from `index.html`;
* `LICENSE.txt` added, this notice added;
* the vanilla worldgen datapack is **not** included: the bundled
  `static/assets/mc-worldgen-data.*.zip` is an empty archive and the build sets
  `WORLDGEN_DATA_AVAILABLE=false`, which makes new worlds start flat (upstream
  extracts that pack from Mojang's client jar). Supply your own with
  `scripts/build-worldgen-pack.mjs`; see docs/PLAY.md.

Rebuild with `node web/scripts/build-play-client.mjs`; see
[`web/docs/PLAY.md`](../../docs/PLAY.md). Do not edit the matched files by hand.

No Minecraft assets (textures, sounds, lang files, jars) are committed to this
repository.
