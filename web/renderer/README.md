# prism-renderer — Rust + wgpu world renderer

A Rust crate that renders the web port's instance world through **WebGPU**
(`wgpu`) and compiles to **WebAssembly**. It is the "real" renderer behind the
**World** screen; `web/src/lib/renderer.ts` contains a TypeScript/WebGPU backend
with the same maths so the preview works before you build this crate.

## What is in here

| File | Purpose |
| --- | --- |
| `src/mesh.rs` | Chunked voxel world: value-noise + fbm terrain, trees, sea level, per-face-culled mesher, palette. |
| `src/lib.rs` | `Camera` (view-projection), voxel DDA `pick_block` / `pick_block_face`. Pure Rust — no GPU, no wasm. |
| `src/player.rs` | Player physics: 0.6×1.8 hitbox, gravity, jump, fly, water, void respawn, axis-by-axis collision. Pure Rust, unit-tested. |
| `src/render.rs` | `wgpu` surface, pipeline, uniforms and the WGSL shader. Browser-only (canvas surface). |
| `src/wasm.rs` | `wasm-bindgen` surface: `PrismRenderer.create/frame/resize/break_block/place_block/triangles/camera/dispose`. |

World constants: 16×16×16 chunks, view radius 4 (9×9 chunks), blocks 0–11
(air, grass, dirt, stone, sand, wood, leaves, water, snow, cobblestone, planks,
bricks), sea level 4.
The same numbers live in `web/src/lib/world.ts` — change both together.

## Build

```bash
# once
rustup target add wasm32-unknown-unknown
cargo install wasm-pack

# from web/
npm run wasm:build     # wasm-pack build --target web --release --out-dir ../public/wasm
npm run build          # Vite copies public/wasm into dist/
```

The loader (`createRenderer` in `src/lib/renderer.ts`) probes
`/wasm/prism_renderer.js`, and only switches to this crate when that path is
served as JavaScript. If the probe fails it silently uses the TypeScript
backend, so a checkout without a Rust toolchain still runs.

## Test

```bash
npm run wasm:test      # cargo test — world gen, meshing, camera, picking, palette
```

The GPU modules are `#[cfg(target_arch = "wasm32")]`, so the tests build and run
on the host with no GPU and no wasm target. They cover determinism, face
culling, break/place, saved-edit replay, terrain height limits, raycast hits and
misses with face normals, the palette staying distinct, and the physics: landing,
jump height, walls, flying and void respawn.

## JS API

```js
import init, { PrismRenderer } from "/wasm/prism_renderer.js";
await init();
const r = await PrismRenderer.create(canvas, 1337, new Int32Array()); // saved edits: [x,y,z,id,…]
// per requestAnimationFrame:
r.frame(dt, Float32Array.from([fwd, strafe, jump, sneak, fly, sprint]), Float32Array.from([dx, dy]));
r.break_block();          // -> boolean
r.place_block(3);         // -> boolean
r.resize(w, h);           // device pixels
r.triangles();            // u32
r.camera();               // Float32Array [x, y, z]
r.player();               // Float32Array [x, y, z, yaw, pitch, onGround, flying]
r.restore_player(values); // reload a saved position
r.respawn();
r.edits();                // Int32Array [x, y, z, blockId, …]
r.dispose();
```

Numbers cross the boundary as flat arrays — no serde in the wasm build, and no
JSON parsing on either side.

Sessions are keyed by handle id, so a component that unmounts mid-initialise
(React StrictMode) cannot dispose a session it does not own.

## Not this crate's job

Minecraft's own client is Java/JVM bytecode and its assets are not
redistributable. This renders the web port's generated world — terrain, camera,
block breaking/placing — and is labelled a **world preview**, not Minecraft.
