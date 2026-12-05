//! wasm-bindgen surface consumed by `web/src/lib/renderer.ts`.
//!
//! JS usage (after `wasm-pack build --target web`):
//!
//! ```js
//! import init, { PrismRenderer } from "/wasm/prism_renderer.js";
//! await init();
//! const r = await PrismRenderer.create(canvas, 1337);
//! r.frame(dt, keys, mouse);   // inside requestAnimationFrame
//! ```
//!
//! The JS API is intentionally tiny and mirrors the JS fallback so the app can
//! swap implementations without touching the React layer.

use crate::{pick_block, Camera, Renderer, World};
use glam::Vec3;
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
    camera: Camera,
    world: World,
    key_forward: f32,
    key_strafe: f32,
}

thread_local! {
    static SESSION: RefCell<Option<Session>> = const { RefCell::new(None) };
    static NEXT_ID: Cell<u32> = const { Cell::new(1) };
}

#[wasm_bindgen]
pub struct PrismRenderer {
    id: u32,
}

#[wasm_bindgen]
impl PrismRenderer {
    /// Creates the WebGPU device and generates the world for `seed`.
    #[wasm_bindgen(js_name = create)]
    pub async fn create(canvas: web_sys::HtmlCanvasElement, seed: u32) -> Result<PrismRenderer, JsValue> {
        let mut renderer = Renderer::new(canvas).await.map_err(|e| JsValue::from_str(&e))?;
        let world = World::generate(seed);
        renderer.upload_world(&world);

        let mut camera = Camera::default();
        // Spawn above the surface at the origin chunk.
        camera.pos.y = crate::mesh::surface_height(&world, 8, 8) as f32 + 3.1;

        let id = NEXT_ID.with(|n| {
            let id = n.get();
            n.set(id + 1);
            id
        });
        SESSION.with(|s| {
            *s.borrow_mut() = Some(Session {
                id,
                renderer,
                camera,
                world,
                key_forward: 0.0,
                key_strafe: 0.0,
            })
        });
        Ok(PrismRenderer { id })
    }

    /// Advance one frame. `keys` is `[forward, strafe]` in -1..1,
    /// `mouse` is `[dx, dy]` in CSS pixels since the last frame.
    pub fn frame(&self, dt: f32, keys: Vec<f32>, mouse: Vec<f32>) -> Result<(), JsValue> {
        SESSION.with(|s| {
            let mut borrow = s.borrow_mut();
            let Some(session) = borrow.as_mut().filter(|session| session.id == self.id) else {
                return Err(JsValue::from_str("renderer not initialised"));
            };
            let (forward, strafe) = (keys.first().copied().unwrap_or(0.0), keys.get(1).copied().unwrap_or(0.0));
            let (dx, dy) = (mouse.first().copied().unwrap_or(0.0), mouse.get(1).copied().unwrap_or(0.0));

            if dx != 0.0 || dy != 0.0 {
                session.camera.look(dx, dy, 0.0022);
            }
            if forward != 0.0 || strafe != 0.0 {
                session.camera.walk(forward, strafe, dt.min(0.1), 6.2);
                // Keep the camera above the terrain (no physics/collision yet).
                let h = crate::mesh::surface_height(&session.world, session.camera.pos.x as i32, session.camera.pos.z as i32);
                let floor = h as f32 + 1.75;
                if session.camera.pos.y < floor {
                    session.camera.pos.y = floor;
                }
            }

            let (w, h) = session.renderer.surface_size();
            session.renderer.render(session.camera, w as f32 / h.max(1) as f32);
            Ok(())
        })
    }

    pub fn resize(&self, width: f32, height: f32) {
        SESSION.with(|s| {
            let mut borrow = s.borrow_mut();
            if let Some(session) = borrow.as_mut().filter(|session| session.id == self.id) {
                session
                    .renderer
                    .resize(width.max(1.0) as u32, height.max(1.0) as u32);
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
            let hit = pick_block(&session.world, session.camera.pos, session.camera.forward(), 6.0);
            let Some((x, y, z)) = hit else { return false };
            if !session.world.break_block(x, y, z) {
                return false;
            }
            session.renderer.upload_world(&session.world);
            true
        })
    }

    /// Place a block against the face under the crosshair.
    pub fn place_block(&self, id: u8) -> bool {
        SESSION.with(|s| {
            let mut borrow = s.borrow_mut();
            let Some(session) = borrow.as_mut().filter(|session| session.id == self.id) else {
                return false;
            };
            let dir = session.camera.forward();
            let origin = session.camera.pos;
            let Some(hit) = pick_block(&session.world, origin, dir, 6.0) else { return false };
            let target = (hit.0, hit.1 + 1, hit.2); // simple "place on top" rule
            if !session.world.place_block(target.0, target.1, target.2, id) {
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

    /// Current camera position, for the HUD / save file.
    pub fn camera(&self) -> Vec<f32> {
        SESSION.with(|s| {
            s.borrow()
                .as_ref()
                .filter(|session| session.id == self.id)
                .map(|session| session.camera.pos.to_array().to_vec())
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

/// Standalone raycast, useful for tests and for the JS HUD.
#[wasm_bindgen]
pub fn pick(cam_pos: Vec<f32>, cam_dir: Vec<f32>, max_distance: f32, seed: u32) -> Option<Vec<f32>> {
    let world = World::generate(seed);
    let pos = Vec3::from(<[f32; 3]>::try_from(cam_pos).ok()?);
    let dir = Vec3::from(<[f32; 3]>::try_from(cam_dir).ok()?);
    pick_block(&world, pos, dir, max_distance).map(|(x, y, z)| vec![x as f32, y as f32, z as f32])
}
