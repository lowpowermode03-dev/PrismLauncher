//! Prism Renderer — the WebGPU world renderer for Prism Launcher Web.
//!
//! Pure Rust core (world gen, meshing, camera, picking) with a thin
//! wasm-bindgen layer for the browser. The JS fallback in
//! `web/src/lib/renderer.ts` mirrors this module so the app runs before you
//! build the wasm; once `wasm-pack build --target web` has produced
//! `web/public/wasm/`, the app prefers this implementation automatically.
//!
//! Deliberately modular wgpu (not the wasm-only shader entry point) so the same
//! code paths run under WebGPU in the browser and, in future, under Vulkan/Metal
//! on the desktop build.

use glam::{Mat4, Vec3};

pub mod mesh;
pub mod player;

// The GPU path is browser-only: `wgpu`'s canvas surface and `wasm-bindgen`
// only exist on wasm32. Everything above (world gen, meshing, camera, picking)
// is plain Rust, so `cargo test` runs natively with no toolchain extras.
#[cfg(target_arch = "wasm32")]
pub mod render;
#[cfg(target_arch = "wasm32")]
mod wasm;

pub use mesh::{World, CHUNK_H, CHUNK_W, VIEW_RADIUS};
pub use player::Player;
#[cfg(target_arch = "wasm32")]
pub use render::Renderer;

/// First-person camera. Angles are radians; `yaw` 0 looks down -Z.
#[derive(Clone, Copy, Debug)]
pub struct Camera {
    pub pos: Vec3,
    pub yaw: f32,
    pub pitch: f32,
}

impl Default for Camera {
    fn default() -> Self {
        Self { pos: Vec3::new(8.0, 14.0, 8.0), yaw: 0.0, pitch: -0.18 }
    }
}

impl Camera {
    pub fn forward(&self) -> Vec3 {
        Vec3::new(
            -self.yaw.sin() * self.pitch.cos(),
            self.pitch.sin(),
            -self.yaw.cos() * self.pitch.cos(),
        )
        .normalize()
    }

    pub fn view_projection(&self, aspect: f32, fov_y: f32) -> Mat4 {
        let proj = Mat4::perspective_rh(fov_y, aspect.max(0.1), 0.1, 512.0);
        let view = Mat4::look_to_rh(self.pos, self.forward(), Vec3::Y);
        proj * view
    }

    /// Walk on the XZ plane; `dt` in seconds.
    pub fn walk(&mut self, forward: f32, strafe: f32, dt: f32, speed: f32) {
        let dir = Vec3::new(-self.yaw.sin(), 0.0, -self.yaw.cos());
        let right = Vec3::new(dir.z, 0.0, -dir.x);
        self.pos += (dir * forward + right * strafe) * speed * dt;
    }

    pub fn look(&mut self, dx: f32, dy: f32, sensitivity: f32) {
        self.yaw -= dx * sensitivity;
        self.pitch = (self.pitch - dy * sensitivity).clamp(-1.55, 1.55);
        // Keep yaw in a sane range to avoid float drift over long sessions.
        if self.yaw > std::f32::consts::TAU {
            self.yaw -= std::f32::consts::TAU;
        } else if self.yaw < -std::f32::consts::TAU {
            self.yaw += std::f32::consts::TAU;
        }
    }
}

/// Voxel DDA that also reports the face it entered, so callers can place a
/// block against it. Water is not pickable (mirrors `pick_block_face` in
/// `web/src/lib/world.ts`).
pub fn pick_block_face(
    world: &World,
    origin: Vec3,
    dir: Vec3,
    max_distance: f32,
) -> Option<((i32, i32, i32), (i32, i32, i32))> {
    let dir = dir.normalize();
    let mut cell = (origin.x.floor() as i32, origin.y.floor() as i32, origin.z.floor() as i32);
    let step = (dir.x.signum() as i32, dir.y.signum() as i32, dir.z.signum() as i32);
    let inv = Vec3::new(
        if dir.x.abs() < 1e-6 { f32::INFINITY } else { 1.0 / dir.x.abs() },
        if dir.y.abs() < 1e-6 { f32::INFINITY } else { 1.0 / dir.y.abs() },
        if dir.z.abs() < 1e-6 { f32::INFINITY } else { 1.0 / dir.z.abs() },
    );
    let boundary = |p: f32, s: i32| if s > 0 { p.floor() + 1.0 - p } else { p - p.floor() };
    let mut t_max = Vec3::new(
        boundary(origin.x, step.0) * inv.x,
        boundary(origin.y, step.1) * inv.y,
        boundary(origin.z, step.2) * inv.z,
    );
    let mut normal = (0, 0, 0);
    let mut t = 0.0;
    for _ in 0..256 {
        if t > max_distance {
            break;
        }
        let id = world.block_at(cell.0, cell.1, cell.2);
        if id != mesh::BLOCK_AIR && id != mesh::BLOCK_WATER {
            return Some((cell, normal));
        }
        if t_max.x < t_max.y && t_max.x < t_max.z {
            cell.0 += step.0;
            normal = (-step.0, 0, 0);
            t = t_max.x;
            t_max.x += inv.x;
        } else if t_max.y < t_max.z {
            cell.1 += step.1;
            normal = (0, -step.1, 0);
            t = t_max.y;
            t_max.y += inv.y;
        } else {
            cell.2 += step.2;
            normal = (0, 0, -step.2);
            t = t_max.z;
            t_max.z += inv.z;
        }
    }
    None
}

/// Voxel DDA raycast — the same idea as the vanilla block picker.
/// Returns the first solid block hit within `max_distance`, or None.
pub fn pick_block(world: &World, origin: Vec3, dir: Vec3, max_distance: f32) -> Option<(i32, i32, i32)> {
    let dir = dir.normalize();
    let mut cell = (origin.x.floor() as i32, origin.y.floor() as i32, origin.z.floor() as i32);

    let step = (dir.x.signum() as i32, dir.y.signum() as i32, dir.z.signum() as i32);
    let inv = Vec3::new(
        if dir.x.abs() < 1e-6 { f32::INFINITY } else { 1.0 / dir.x.abs() },
        if dir.y.abs() < 1e-6 { f32::INFINITY } else { 1.0 / dir.y.abs() },
        if dir.z.abs() < 1e-6 { f32::INFINITY } else { 1.0 / dir.z.abs() },
    );

    let boundary = |p: f32, s: i32| if s > 0 { p.floor() + 1.0 - p } else { p - p.floor() };
    let mut t_max = Vec3::new(
        boundary(origin.x, step.0) * inv.x,
        boundary(origin.y, step.1) * inv.y,
        boundary(origin.z, step.2) * inv.z,
    );

    let mut t = 0.0;
    // Bounded: a 6-block reach can cross at most ~20 cells, but a NaN or zero
    // direction must not spin forever.
    for _ in 0..256 {
        if t > max_distance {
            break;
        }
        if world.block_at(cell.0, cell.1, cell.2) != mesh::BLOCK_AIR {
            return Some(cell);
        }
        // Step along the axis with the closest boundary.
        if t_max.x < t_max.y && t_max.x < t_max.z {
            cell.0 += step.0;
            t = t_max.x;
            t_max.x += inv.x;
        } else if t_max.y < t_max.z {
            cell.1 += step.1;
            t = t_max.y;
            t_max.y += inv.y;
        } else {
            cell.2 += step.2;
            t = t_max.z;
            t_max.z += inv.z;
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn camera_forward_follows_yaw_and_pitch() {
        let cam = Camera { pos: Vec3::ZERO, yaw: 0.0, pitch: 0.0 };
        let f = cam.forward();
        assert!((f.x).abs() < 1e-5 && (f.z + 1.0).abs() < 1e-5, "yaw 0 looks down -Z: {f:?}");

        let up = Camera { pitch: 1.0, ..cam }.forward();
        assert!(up.y > 0.5, "positive pitch looks up: {up:?}");

        let right_turn = Camera { yaw: std::f32::consts::FRAC_PI_2, ..cam }.forward();
        assert!(right_turn.x < -0.9, "yaw +90° looks down -X: {right_turn:?}");
    }

    #[test]
    fn walking_is_planar_and_strafe_is_perpendicular() {
        let mut cam = Camera { pos: Vec3::new(8.0, 20.0, 8.0), yaw: 0.0, pitch: 0.4 };
        cam.walk(1.0, 0.0, 1.0, 6.0);
        assert!((cam.pos.z - 2.0).abs() < 1e-4, "forward walks -Z: {}", cam.pos.z);
        assert!((cam.pos.y - 20.0).abs() < 1e-4, "walking ignores pitch");

        let mut strafe = Camera { pos: Vec3::ZERO, yaw: 0.0, pitch: 0.0 };
        strafe.walk(0.0, 1.0, 1.0, 1.0);
        assert!((strafe.pos.x - 1.0).abs() < 1e-4, "strafe right is +X: {:?}", strafe.pos);
    }

    #[test]
    fn picking_finds_the_ground_below_and_nothing_in_the_sky() {
        let world = World::generate(1337);
        let h = mesh::surface_height(&world, 0, 0);
        let eye = Vec3::new(0.5, h as f32 + 12.0, 0.5);

        let hit = pick_block(&world, eye, Vec3::new(0.0, -1.0, 0.0), 32.0).expect("ground below");
        assert!(hit.1 <= h && hit.1 > h - 3, "hit the surface: {hit:?} for h={h}");

        assert!(pick_block(&world, eye, Vec3::NEG_Y, 4.0).is_none(), "out of reach");
        assert!(pick_block(&world, eye, Vec3::Y, 32.0).is_none(), "sky is empty");
    }

    #[test]
    fn picking_never_returns_air() {
        let world = World::generate(7);
        let h = mesh::surface_height(&world, 3, 3);
        let hit = pick_block(
            &world,
            Vec3::new(3.5, h as f32 + 0.5, 3.5),
            Vec3::new(0.2, -1.0, 0.1),
            8.0,
        )
        .expect("should hit terrain");
        assert_ne!(world.block_at(hit.0, hit.1, hit.2), mesh::BLOCK_AIR);
    }

    #[test]
    fn picking_reports_the_face_it_entered() {
        let mut world = World::generate(1337);
        let (x, z, h) = (4, 4, mesh::surface_height(&World::generate(1337), 4, 4));
        for y in (h + 2)..=(h + 4) {
            world.place_block(6, y, 4, mesh::BLOCK_STONE);
        }
        let hit = pick_block_face(&world, Vec3::new(4.5, h as f32 + 3.5, 4.5), Vec3::X, 8.0);
        let ((bx, _, _), normal) = hit.expect("wall in the way");
        assert_eq!(bx, 6);
        assert_eq!(normal, (-1, 0, 0), "ray entered the -X face");
    }

    #[test]
    fn every_palette_entry_is_a_distinct_colour() {
        let ids = 1..=11u8;
        let mut seen: Vec<[f32; 3]> = Vec::new();
        for id in ids {
            let c = mesh::color_of(id);
            assert!(!seen.contains(&c), "duplicate colour for block {id}");
            seen.push(c);
        }
        assert_eq!(seen.len(), 11);
        assert_eq!(mesh::color_of(mesh::BLOCK_AIR), [0.5, 0.5, 0.5]);
    }
}
