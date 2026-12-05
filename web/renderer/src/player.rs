//! Player physics — the Rust mirror of `web/src/lib/player.ts`.
//!
//! Same hitbox, same gravity, same axis-by-axis sweep, so walking and jumping
//! feel identical whichever backend drives the view. Pure Rust: this module has
//! no GPU or wasm dependency and is covered by `cargo test`.

use glam::Vec3;

use crate::mesh::{World, BLOCK_AIR, BLOCK_WATER};

pub const PLAYER_WIDTH: f32 = 0.6;
pub const PLAYER_HEIGHT: f32 = 1.8;
pub const EYE_HEIGHT: f32 = 1.62;

pub const GRAVITY: f32 = 28.0;
pub const JUMP_SPEED: f32 = 8.4;
pub const WALK_SPEED: f32 = 4.3;
pub const SPRINT_SPEED: f32 = 6.4;
pub const FLY_SPEED: f32 = 9.0;
pub const TERMINAL_VELOCITY: f32 = 55.0;
pub const VOID_Y: f32 = -16.0;

/// Keys held this frame. Booleans rather than a bitfield to keep the wasm
/// boundary readable.
#[derive(Clone, Copy, Debug, Default)]
pub struct Input {
    pub forward: f32,
    pub strafe: f32,
    pub jump: bool,
    pub sneak: bool,
    pub fly: bool,
    pub sprint: bool,
}

#[derive(Clone, Copy, Debug)]
pub struct Player {
    /// Feet position.
    pub pos: Vec3,
    pub vel: Vec3,
    pub yaw: f32,
    pub pitch: f32,
    pub on_ground: bool,
    pub flying: bool,
}

impl Default for Player {
    fn default() -> Self {
        Self {
            pos: Vec3::new(8.5, 20.0, 8.5),
            vel: Vec3::ZERO,
            yaw: 0.0,
            pitch: -0.12,
            on_ground: false,
            flying: false,
        }
    }
}

pub fn is_solid(id: u8) -> bool {
    id != BLOCK_AIR && id != BLOCK_WATER
}

impl Player {
    pub fn eye(&self) -> Vec3 {
        self.pos + Vec3::new(0.0, EYE_HEIGHT, 0.0)
    }

    pub fn forward(&self) -> Vec3 {
        Vec3::new(
            -self.yaw.sin() * self.pitch.cos(),
            self.pitch.sin(),
            -self.yaw.cos() * self.pitch.cos(),
        )
        .normalize()
    }

    pub fn look(&mut self, dx: f32, dy: f32, sensitivity: f32) {
        self.yaw -= dx * sensitivity;
        self.pitch = (self.pitch - dy * sensitivity).clamp(-1.55, 1.55);
        if self.yaw > std::f32::consts::TAU {
            self.yaw -= std::f32::consts::TAU;
        } else if self.yaw < -std::f32::consts::TAU {
            self.yaw += std::f32::consts::TAU;
        }
    }

    /// Drop the player onto the tallest solid block at (x, z).
    pub fn teleport_to_surface(&mut self, world: &World, x: i32, z: i32) {
        let h = crate::mesh::surface_height(world, x, z);
        self.pos = Vec3::new(x as f32 + 0.5, h as f32 + 1.0, z as f32 + 0.5);
        self.vel = Vec3::ZERO;
        self.on_ground = true;
    }

    pub fn update(&mut self, world: &World, input: &Input, dt: f32) {
        let dt = dt.clamp(0.0, 0.1);
        let sprinting = input.sprint && !input.sneak;
        let speed = if self.flying {
            FLY_SPEED
        } else if sprinting {
            SPRINT_SPEED
        } else {
            WALK_SPEED
        };

        if input.fly != self.flying {
            self.flying = input.fly;
            self.vel.y = 0.0;
        }

        let sin = self.yaw.sin();
        let cos = self.yaw.cos();
        let mut dx = -sin * input.forward + cos * input.strafe;
        let mut dz = -cos * input.forward - sin * input.strafe;
        let len = (dx * dx + dz * dz).sqrt();
        if len > 1.0 {
            dx /= len;
            dz /= len;
        }

        if self.flying {
            let up = (input.jump as i32 - input.sneak as i32) as f32;
            self.pos.y += up * speed * dt;
            self.move_axis(world, 0, dx * speed * dt);
            self.move_axis(world, 2, dz * speed * dt);
            self.on_ground = false;
            self.check_void(world);
            return;
        }

        self.move_axis(world, 0, dx * speed * dt);
        self.move_axis(world, 2, dz * speed * dt);

        if input.jump && self.on_ground {
            self.vel.y = JUMP_SPEED;
            self.on_ground = false;
        }
        self.vel.y = (self.vel.y - GRAVITY * dt).max(-TERMINAL_VELOCITY);

        self.on_ground = false;
        let dy = self.vel.y * dt;
        self.move_axis(world, 1, dy);

        // Water slows the fall but still lets you stand on the seabed.
        if self.in_water(world) {
            self.vel.y = self.vel.y.max(-4.0);
        }
        self.check_void(world);
    }

    pub fn in_water(&self, world: &World) -> bool {
        world.block_at(
            self.pos.x.floor() as i32,
            (self.pos.y + 0.4).floor() as i32,
            self.pos.z.floor() as i32,
        ) == BLOCK_WATER
    }

    fn check_void(&mut self, world: &World) {
        if self.pos.y < VOID_Y {
            self.teleport_to_surface(world, 8, 8);
        }
    }

    fn collides(&self, world: &World) -> bool {
        let half = PLAYER_WIDTH / 2.0;
        let min_x = (self.pos.x - half).floor() as i32;
        let max_x = (self.pos.x + half - 1e-9).floor() as i32;
        let min_y = self.pos.y.floor() as i32;
        let max_y = (self.pos.y + PLAYER_HEIGHT - 1e-9).floor() as i32;
        let min_z = (self.pos.z - half).floor() as i32;
        let max_z = (self.pos.z + half - 1e-9).floor() as i32;
        for y in min_y..=max_y {
            for z in min_z..=max_z {
                for x in min_x..=max_x {
                    if is_solid(world.block_at(x, y, z)) {
                        return true;
                    }
                }
            }
        }
        false
    }

    /// Sweep one axis: move, and if that overlaps a block binary-search the
    /// last free position so the player slides flush along walls.
    fn move_axis(&mut self, world: &World, axis: usize, amount: f32) {
        if amount == 0.0 {
            return;
        }
        let before = self.pos[axis];
        self.pos[axis] = before + amount;
        if !self.collides(world) {
            return;
        }
        let (mut lo, mut hi) = (0.0f32, 1.0f32);
        for _ in 0..12 {
            let mid = (lo + hi) / 2.0;
            self.pos[axis] = before + amount * mid;
            if self.collides(world) {
                hi = mid;
            } else {
                lo = mid;
            }
        }
        self.pos[axis] = before + amount * lo;
        if axis == 1 {
            if amount < 0.0 {
                self.on_ground = true;
            }
            self.vel.y = 0.0;
        }
    }

    /// Flat `[x, y, z, yaw, pitch, onGround, flying]` for the JS side.
    pub fn to_floats(&self) -> [f32; 7] {
        [
            self.pos.x,
            self.pos.y,
            self.pos.z,
            self.yaw,
            self.pitch,
            if self.on_ground { 1.0 } else { 0.0 },
            if self.flying { 1.0 } else { 0.0 },
        ]
    }

    pub fn from_floats(values: &[f32]) -> Option<Self> {
        if values.len() < 5 {
            return None;
        }
        Some(Self {
            pos: Vec3::new(values[0], values[1], values[2]),
            vel: Vec3::ZERO,
            yaw: values[3],
            pitch: values[4].clamp(-1.55, 1.55),
            on_ground: values.get(5).copied().unwrap_or(0.0) > 0.5,
            flying: values.get(6).copied().unwrap_or(0.0) > 0.5,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::mesh::{World, CHUNK_H};

    fn still(dt: f32) -> Input {
        Input { dt, ..Default::default() }
    }

    /// A dry, flat column so the tests do not fight the sea.
    fn dry_column(world: &World) -> (i32, i32, i32) {
        for x in -12..=12 {
            for z in -12..=12 {
                let h = crate::mesh::surface_height(world, x, z);
                if !(5..=9).contains(&h) {
                    continue;
                }
                let clear = world.block_at(x, h + 1, z) == BLOCK_AIR
                    && world.block_at(x, h + 2, z) == BLOCK_AIR;
                if clear {
                    return (x, z, h);
                }
            }
        }
        (0, 0, crate::mesh::surface_height(&World::generate(1337), 0, 0))
    }

    #[test]
    fn falls_and_lands() {
        let world = World::generate(1337);
        let (x, z, h) = dry_column(&world);
        let mut p = Player::default();
        p.pos = Vec3::new(x as f32 + 0.5, h as f32 + 8.0, z as f32 + 0.5);
        for _ in 0..240 {
            p.update(&world, &still(1.0 / 60.0), true);
        }
        assert!(p.on_ground, "should be standing");
        assert!((p.pos.y - (h as f32 + 1.0)).abs() < 0.15, "y = {}", p.pos.y);
        assert_eq!(p.vel.y, 0.0);
    }

    #[test]
    fn jump_height_is_about_one_and_a_quarter_blocks() {
        let world = World::generate(1337);
        let (x, z, h) = dry_column(&world);
        let mut p = Player::default();
        p.pos = Vec3::new(x as f32 + 0.5, h as f32 + 1.0, z as f32 + 0.5);
        p.on_ground = true;

        let start = p.pos.y;
        let mut peak = start;
        let jump = Input { jump: true, ..still(1.0 / 60.0) };
        p.update(&world, &jump, true);
        for _ in 0..120 {
            p.update(&world, &still(1.0 / 60.0), true);
            peak = peak.max(p.pos.y);
        }
        let expected = JUMP_SPEED * JUMP_SPEED / (2.0 * GRAVITY);
        assert!(peak - start > expected * 0.8, "peak {} expected ~{}", peak - start, expected);
        assert!(peak - start < expected * 1.3);
        assert!(p.on_ground);
    }

    #[test]
    fn cannot_walk_through_walls() {
        let mut world = World::generate(1337);
        let (x, z, h) = dry_column(&world);
        let mut p = Player::default();
        p.pos = Vec3::new(x as f32 + 0.5, h as f32 + 1.0, z as f32 + 0.5);
        p.yaw = -std::f32::consts::FRAC_PI_2; // +X
        for y in (h + 1)..=(h + 3) {
            for dz in -1..=1 {
                world.place_block(x + 2, y, z + dz, crate::mesh::BLOCK_STONE);
            }
        }
        let walk = Input { forward: 1.0, ..still(1.0 / 60.0) };
        for _ in 0..180 {
            p.update(&world, &walk, true);
        }
        assert!(p.pos.x < (x + 2) as f32, "walked into the wall: {}", p.pos.x);
    }

    #[test]
    fn flies_without_gravity() {
        let world = World::generate(1337);
        let (x, z, h) = dry_column(&world);
        let mut p = Player::default();
        p.pos = Vec3::new(x as f32 + 0.5, h as f32 + 1.0, z as f32 + 0.5);
        let up = Input { fly: true, jump: true, ..still(1.0 / 60.0) };
        for _ in 0..60 {
            p.update(&world, &up, true);
        }
        assert!(p.pos.y > (h + 3) as f32);
        assert!(p.flying);
    }

    #[test]
    fn respawns_instead_of_falling_forever() {
        let world = World::generate(1337);
        let mut p = Player::default();
        p.pos = Vec3::new(8.5, -200.0, 8.5);
        p.update(&world, &still(1.0 / 60.0), true);
        assert!(p.pos.y > 0.0 && p.pos.y < CHUNK_H as f32 + 2.0);
    }

    #[test]
    fn flat_float_round_trip() {
        let mut p = Player::default();
        p.pos = Vec3::new(1.5, 6.0, 2.5);
        p.yaw = 0.75;
        p.pitch = 0.2;
        p.on_ground = true;
        let restored = Player::from_floats(&p.to_floats()).expect("valid floats");
        assert_eq!(restored.pos, p.pos);
        assert!((restored.yaw - p.yaw).abs() < 1e-6);
        assert!(restored.on_ground);
        assert!(Player::from_floats(&[1.0, 2.0]).is_none());
    }
}
