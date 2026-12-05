## Third-party code in this directory

`web/public/play/` is a compiled copy of
[`zardoy/minecraft-web-client`](https://github.com/zardoy/minecraft-web-client),
licensed MIT (© 2020 PrismarineJS). Build artefact, commit `ea6d94a`.

Modified for this deployment:

* source maps deleted (bundle 36 MB instead of 80 MB);
* the `cloud.umami.is` analytics script removed from `index.html`;
* `LICENSE.txt` added, this notice added;
* `generated/mc-worldgen-data.zip` was a placeholder at build time (the vanilla
  worldgen datapack is downloaded from Mojang upstream and is not redistributed
  here).

Rebuild with `node web/scripts/build-play-client.mjs`; see
[`web/docs/PLAY.md`](../../docs/PLAY.md). Do not edit the matched files by hand.

No Minecraft assets (textures, sounds, lang files, jars) are committed to this
repository.
