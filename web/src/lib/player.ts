/**
 * Player physics shared by both renderer backends.
 *
 * Minecraft-ish numbers: a 0.6×1.8 hitbox, eye at 1.62, ~1.25 block jump
 * (v²/2g with v = 8.4 and g = 28), 4.3 m/s walk / 5.6 sprint scaled to feel
 * right at 70° FOV. Collision is an axis-by-axis sweep against solid blocks,
 * which is what the real client effectively does per AABB.
 *
 * Mirrored by `renderer/src/player.rs` — keep the constants identical.
 */
import { AIR, WATER, World } from "./world";

export const PLAYER_WIDTH = 0.6;
export const PLAYER_HEIGHT = 1.8;
export const EYE_HEIGHT = 1.62;

export const GRAVITY = 28;
export const JUMP_SPEED = 8.4;
export const WALK_SPEED = 4.3;
export const SPRINT_SPEED = 6.4;
export const FLY_SPEED = 9;
export const TERMINAL_VELOCITY = 55;
/** Below this the player fell out of the loaded world. */
export const VOID_Y = -16;

export interface PlayerInput {
  /** -1..1 */
  forward: number;
  /** -1..1 */
  strafe: number;
  jump: boolean;
  sneak: boolean;
  fly: boolean;
  sprint: boolean;
  dt: number;
}

export interface PlayerSnapshot {
  pos: [number, number, number];
  yaw: number;
  pitch: number;
  onGround: boolean;
  flying: boolean;
}

export function isSolid(id: number): boolean {
  return id !== AIR && id !== WATER;
}

const HALF = PLAYER_WIDTH / 2;

/** Does the player AABB at `pos` (feet) overlap any solid block? */
export function collides(world: World, pos: [number, number, number]): boolean {
  const minX = Math.floor(pos[0] - HALF);
  const maxX = Math.floor(pos[0] + HALF - 1e-9);
  const minY = Math.floor(pos[1]);
  const maxY = Math.floor(pos[1] + PLAYER_HEIGHT - 1e-9);
  const minZ = Math.floor(pos[2] - HALF);
  const maxZ = Math.floor(pos[2] + HALF - 1e-9);
  for (let y = minY; y <= maxY; y++) {
    for (let z = minZ; z <= maxZ; z++) {
      for (let x = minX; x <= maxX; x++) {
        if (isSolid(world.blockAt(x, y, z))) return true;
      }
    }
  }
  return false;
}

export class Player {
  pos: [number, number, number];
  vel: [number, number, number] = [0, 0, 0];
  yaw = 0;
  pitch = -0.12;
  onGround = false;
  flying = false;

  constructor(spawn: [number, number, number] = [8, 20, 8]) {
    this.pos = spawn;
  }

  /** Feet position → eye position for the camera. */
  eye(): [number, number, number] {
    return [this.pos[0], this.pos[1] + EYE_HEIGHT, this.pos[2]];
  }

  forward(): [number, number, number] {
    return [
      -Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      -Math.cos(this.yaw) * Math.cos(this.pitch),
    ];
  }

  look(dx: number, dy: number, sensitivity = 0.0022) {
    this.yaw -= dx * sensitivity;
    this.pitch = Math.max(-1.55, Math.min(1.55, this.pitch - dy * sensitivity));
  }

  /** Put the player on top of the tallest solid block at x/z. */
  teleportToSurface(world: World, x = 8, z = 8) {
    this.pos = [x + 0.5, world.surfaceHeight(Math.floor(x), Math.floor(z)) + 1, z + 0.5];
    this.vel = [0, 0, 0];
    this.onGround = true;
  }

  update(world: World, input: PlayerInput, applyGravity = true) {
    const dt = Math.min(Math.max(input.dt, 0), 0.1);
    const sprinting = input.sprint && !input.sneak;
    const speed = this.flying ? FLY_SPEED : sprinting ? SPRINT_SPEED : WALK_SPEED;

    if (input.fly !== this.flying) {
      this.flying = input.fly;
      this.vel[1] = 0;
    }

    // Horizontal intent, flattened to the XZ plane.
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    let dx = -sin * input.forward + cos * input.strafe;
    let dz = -cos * input.forward - sin * input.strafe;
    const len = Math.hypot(dx, dz);
    if (len > 1) {
      dx /= len;
      dz /= len;
    }

    if (this.flying) {
      this.pos[1] += (input.jump ? 1 : 0) * speed * dt - (input.sneak ? 1 : 0) * speed * dt;
      this.moveAxis(world, 0, dx * speed * dt);
      this.moveAxis(world, 2, dz * speed * dt);
      this.onGround = false;
      return this.checkVoid(world);
    }

    this.moveAxis(world, 0, dx * speed * dt);
    this.moveAxis(world, 2, dz * speed * dt);

    if (applyGravity) {
      if (input.jump && this.onGround) {
        this.vel[1] = JUMP_SPEED;
        this.onGround = false;
      }
      this.vel[1] = Math.max(this.vel[1] - GRAVITY * dt, -TERMINAL_VELOCITY);
    }
    this.onGround = false;
    this.moveAxis(world, 1, this.vel[1] * dt);

    // Water slows the fall (no swimming physics) but you can still stand on the
    // seabed, so it must not clear `onGround`.
    if (this.inWater(world)) {
      this.vel[1] = Math.max(this.vel[1], -4);
    }
    return this.checkVoid(world);
  }

  private checkVoid(world: World) {
    if (this.pos[1] < VOID_Y) {
      this.teleportToSurface(world);
      return true;
    }
    return false;
  }

  inWater(world: World): boolean {
    return world.blockAt(
      Math.floor(this.pos[0]),
      Math.floor(this.pos[1] + 0.4),
      Math.floor(this.pos[2]),
    ) === WATER;
  }

  private moveAxis(world: World, axis: 0 | 1 | 2, amount: number) {
    if (amount === 0) return;
    const before = this.pos[axis];
    this.pos[axis] = before + amount;
    if (!collides(world, this.pos)) return;

    // Step back to just before the obstruction; binary search the last free
    // position so the player can slide flush against walls instead of jittering.
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) / 2;
      this.pos[axis] = before + amount * mid;
      if (collides(world, this.pos)) hi = mid;
      else lo = mid;
    }
    this.pos[axis] = before + amount * lo;
    if (axis === 1) {
      if (amount < 0) this.onGround = true;
      this.vel[1] = 0;
    }
  }

  snapshot(): PlayerSnapshot {
    return {
      pos: [...this.pos] as [number, number, number],
      yaw: this.yaw,
      pitch: this.pitch,
      onGround: this.onGround,
      flying: this.flying,
    };
  }

  restore(snapshot: Partial<PlayerSnapshot>) {
    if (Array.isArray(snapshot.pos) && snapshot.pos.length === 3) {
      this.pos = [Number(snapshot.pos[0]), Number(snapshot.pos[1]), Number(snapshot.pos[2])];
    }
    if (typeof snapshot.yaw === "number" && Number.isFinite(snapshot.yaw)) this.yaw = snapshot.yaw;
    if (typeof snapshot.pitch === "number" && Number.isFinite(snapshot.pitch)) {
      this.pitch = Math.max(-1.55, Math.min(1.55, snapshot.pitch));
    }
    if (typeof snapshot.flying === "boolean") this.flying = snapshot.flying;
    this.vel = [0, 0, 0];
  }
}
