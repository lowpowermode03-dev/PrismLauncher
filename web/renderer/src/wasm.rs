//! wasm-bindgen surface consumed by `web/src/lib/renderer.ts`.
//!
//! JS usage (after `wasm-pack build --target web`):
//!
//! ```js
//! import init, { PrismRenderer } from "/wasm/prism_renderer.js";
//! await init();
//! const r = await PrismRenderer.create(canvas, 1337, new Int32Array()); // [x,y,z,id,…]
//! r.frame(dt, keys, mouse);   // inside requestAnimationFrame
//! ```
//!
//! Plain numeric arrays cross the boundary instead of JSON: no serde in the
//! wasm build, and no parsing on either side of the call.

use crate::mesh::CHUNK_H;
use crate::player::{Input, Player};
use crate::{pick_block_face, Camera, Renderer, World};
use std::cell::{Cell, RefCell};
use wasm_bindgen::prelude::*;

#[wasm_bindgen(start)]
pub fn start() {
    console_error_panic_hook::set_once();
}

/// One live render session (one canvas). `RefCell` because wgpu's `render`
/// takes `&mut self` while JS calls it through `&self` bindings.
struct Session {
    /// Matches the `PrismRenderer` handle that created it, so a component that
    /// unmounts mid-initialise cannot dispose the session of the one that
    /// replaced it (React StrictMode mounts twice).
    id: u32,
    renderer: Renderer,
    player: Player,
    world: World,
}

thread_local! {
    static SESSION: RefCell<Option<Session>> = const { RefCell::new(None) };
    static NEXT_ID: Cell<u32> = const { Cell::new(1) };
}

#[wasm_bindgen]
pub struct PrismRenderer {
    id: u32,
}

fn decode_edits(flat: &[i32]) -> Vec<(i32, i32, i32, u8)> {
    flat.chunks_exact(4)
        .filter(|c| c[3] >= 0 && c[3] <= 11 && c[1] >= 0 && c[1] < CHUNK_H)
        .map(|c| (c[0], c[1], c[2], c[3] as u8))
        .collect()
}

#[wasm_bindgen]
impl PrismRenderer {
    /// Creates the WebGPU device, generates the world for `seed` and replays
    /// any saved edits (`[x, y, z, blockId, …]`).
    #[wasm_bindgen(js_name = create)]
    pub async fn create(
        canvas: web_sys::HtmlCanvasElement,
        seed: u32,
        edits: Vec<i32>,
    ) -> Result<PrismRenderer, JsValue> {
        let mut renderer = Renderer::new(canvas).await.map_err(|e| JsValue::from_str(&e))?;
        let mut world = World::generate(seed);
        world.apply_edits(&decode_edits(&edits));
        renderer.upload_world(&world);

        let mut player = Player::default();
        player.teleport_to_surface(&world, 8, 8);

        let id = NEXT_ID.with(|n| {
            let id = n.get();
            n.set(id + 1);
            id
        });
        SESSION.with(|s| {
            *s.borrow_mut() = Some(Session { id, renderer, player, world });
        });
        Ok(PrismRenderer { id })
    }

    /// Advance one frame.
    ///
    /// `keys` is `[forward, strafe, jump, sneak, fly, sprint]` (`-1..1` for the
    /// first two, `0/1` flags for the rest); `mouse` is `[dx, dy]` in CSS pixels
    /// since the last frame.
    pub fn frame(&self, dt: f32, keys: Vec<f32>, mouse: Vec<f32>) -> Result<(), JsValue> {
        SESSION.with(|s| {
            let mut borrow = s.borrow_mut();
            let Some(session) = borrow.as_mut().filter(|session| session.id == self.id) else {
                return Err(JsValue::from_str("renderer not initialised"));
            };
            let flag = |i: usize| keys.get(i).copied().unwrap_or(0.0) > 0.5;
            let (dx, dy) = (mouse.first().copied().unwrap_or(0.0), mouse.get(1).copied().unwrap_or(0.0));
            if dx != 0.0 || dy != 0.0 {
                session.player.look(dx, dy, 0.0022);
            }

            let input = Input {
                forward: keys.first().copied().unwrap_or(0.0),
                strafe: keys.get(1).copied().unwrap_or(0.0),
                jump: flag(2),
                sneak: flag(3),
                fly: flag(4),
                sprint: flag(5),
            };
            session.player.update(&session.world, &input, dt);

            let camera = Camera {
                pos: session.player.eye(),
                yaw: session.player.yaw,
                pitch: session.player.pitch,
            };
            let (w, h) = session.renderer.surface_size();
            session.renderer.render(camera, w as f32 / h.max(1) as f32);
            Ok(())
        })
    }

    pub fn resize(&self, width: f32, height: f32) {
        SESSION.with(|s| {
            let mut borrow = s.borrow_mut();
            if let Some(session) = borrow.as_mut().filter(|session| session.id == self.id) {
                session.renderer.resize(width.max(1.0) as u32, height.max(1.0) as u32);
            }
        });
    }

    /// Break the block under the crosshair; re-meshes only if it hit.
    pub fn break_block(&self) -> bool {
        SESSION.with(|s| {
            let mut borrow = s.borrow_mut();
            let Some(session) = borrow.as_mut().filter(|session| session.id == self.id) else {
                return false;
            };
            let hit = pick_block_face(&session.world, session.player.eye(), session.player.forward(), 6.0);
            let Some(((x, y, z), _)) = hit else { return false };
            if !session.world.break_block(x, y, z) {
                return false;
            }
            session.renderer.upload_world(&session.world);
            true
        })
    }

    /// Place a block against the face under the crosshair, never inside the
    /// player.
    pub fn place_block(&self, id: u8) -> bool {
        SESSION.with(|s| {
            let mut borrow = s.borrow_mut();
            let Some(session) = borrow.as_mut().filter(|session| session.id == self.id) else {
                return false;
            };
            let Some(((x, y, z), (nx, ny, nz))) =
                pick_block_face(&session.world, session.player.eye(), session.player.forward(), 6.0)
            else {
                return false;
            };
            let (tx, ty, tz) = (x + nx, y + ny, z + nz);
            let feet = session.player.pos;
            let inside = tx == feet.x.floor() as i32
                && tz == feet.z.floor() as i32
                && (ty == feet.y.floor() as i32 || ty == (feet.y + 1.0).floor() as i32);
            if inside {
                return false;
            }
            if !session.world.place_block(tx, ty, tz, id) {
                return false;
            }
            session.renderer.upload_world(&session.world);
            true
        })
    }

    /// Uploaded triangle count, for the HUD.
    pub fn triangles(&self) -> u32 {
        SESSION.with(|s| {
            s.borrow()
                .as_ref()
                .filter(|session| session.id == self.id)
                .map(|session| session.renderer.triangle_count())
                .unwrap_or(0)
        })
    }

    /// Eye position, for the HUD.
    pub fn camera(&self) -> Vec<f32> {
        SESSION.with(|s| {
            s.borrow()
                .as_ref()
                .filter(|session| session.id == self.id)
                .map(|session| {
                    let eye = session.player.eye();
                    vec![eye.x, eye.y, eye.z]
                })
                .unwrap_or_default()
        })
    }

    /// Player state as `[x, y, z, yaw, pitch, onGround, flying]`.
    pub fn player(&self) -> Vec<f32> {
        SESSION.with(|s| {
            s.borrow()
                .as_ref()
                .filter(|session| session.id == self.id)
                .map(|session| session.player.to_floats().to_vec())
                .unwrap_or_default()
        })
    }

    pub fn restore_player(&self, values: Vec<f32>) {
        SESSION.with(|s| {
            let mut borrow = s.borrow_mut();
            if let Some(session) = borrow.as_mut().filter(|session| session.id == self.id) {
                if let Some(player) = Player::from_floats(&values) {
                    session.player = player;
                }
            }
        });
    }

    pub fn respawn(&self) {
        SESSION.with(|s| {
            let mut borrow = s.borrow_mut();
            if let Some(session) = borrow.as_mut().filter(|session| session.id == self.id) {
                session.player.teleport_to_surface(&session.world, 8, 8);
                session.player.yaw = 0.0;
                session.player.pitch = -0.12;
            }
        });
    }

    /// Saved edits as a flat `[x, y, z, blockId, …]` array.
    pub fn edits(&self) -> Vec<i32> {
        SESSION.with(|s| {
            s.borrow()
                .as_ref()
                .filter(|session| session.id == self.id)
                .map(|session| {
                    let mut out = Vec::with_capacity(session.world.edits().len() * 4);
                    for &(x, y, z, id) in session.world.edits() {
                        out.extend_from_slice(&[x, y, z, id as i32]);
                    }
                    out
                })
                .unwrap_or_default()
        })
    }

    /// Drops the GPU session for *this* handle only.
    pub fn dispose(&self) {
        SESSION.with(|s| {
            let mut borrow = s.borrow_mut();
            if borrow.as_ref().is_some_and(|session| session.id == self.id) {
                *borrow = None;
            }
        });
    }
}

/// Standalone raycast, useful for tests and for debugging from the console.
#[wasm_bindgen]
pub fn pick(cam_pos: Vec<f32>, cam_dir: Vec<f32>, max_distance: f32, seed: u32) -> Option<Vec<f32>> {
    let world = World::generate(seed);
    let pos = glam::Vec3::from(<[f32; 3]>::try_from(cam_pos).ok()?);
    let dir = glam::Vec3::from(<[f32; 3]>::try_from(cam_dir).ok()?);
    pick_block_face(&world, pos, dir, max_distance).map(|((x, y, z), _)| vec![x as f32, y as f32, z as f32])
}
