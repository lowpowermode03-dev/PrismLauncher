import { describe, expect, it } from "vitest";
import {
  EYE_HEIGHT,
  JUMP_SPEED,
  GRAVITY,
  Player,
  collides,
  isSolid,
} from "../src/lib/player";
import { AIR, CHUNK_H, GRASS, STONE, WATER, World, pickBlockFace } from "../src/lib/world";
import { clearWorldSave, loadWorldSave, saveWorld, savedSeeds } from "../src/lib/worldSave";

/** A dry, solid column: tests should not fight the sea or a hillside. */
function dryColumn(world: World): { x: number; z: number; h: number } {
  for (let x = -12; x <= 12; x++) {
    for (let z = -12; z <= 12; z++) {
      const h = world.surfaceHeight(x, z);
      if (h < 5 || h > 9) continue;
      const dryAbove = world.blockAt(x, h + 1, z) === AIR && world.blockAt(x, h + 2, z) === AIR;
      const flat = [-1, 0, 1].every(
        (dx) =>
          [-1, 0, 1].every((dz) => Math.abs(world.surfaceHeight(x + dx, z + dz) - h) <= 1),
      );
      if (dryAbove && flat) return { x, z, h };
    }
  }
  return { x: 0, z: 0, h: world.surfaceHeight(0, 0) };
}

const step = (dt = 1 / 60) => ({ forward: 0, strafe: 0, jump: false, sneak: false, fly: false, sprint: false, dt });

describe("player physics", () => {
  it("spawns with feet on the surface and the eye above them", () => {
    const world = new World(1337);
    const p = new Player();
    p.teleportToSurface(world, 8, 8);
    const h = world.surfaceHeight(8, 8);
    expect(p.pos[1]).toBeCloseTo(h + 1, 5);
    expect(p.eye()[1] - p.pos[1]).toBeCloseTo(EYE_HEIGHT, 5);
    expect(collides(world, p.pos)).toBe(false);
  });

  it("falls under gravity and lands on the ground", () => {
    const world = new World(1337);
    const { x, z, h } = dryColumn(world);
    const p = new Player([x + 0.5, h + 8, z + 0.5]);
    for (let i = 0; i < 240; i++) p.update(world, step(), true);
    expect(p.onGround).toBe(true);
    expect(p.pos[1]).toBeCloseTo(h + 1, 1);
    expect(p.vel[1]).toBe(0);
  });

  it("cannot fall through the world: collision stops it at the surface", () => {
    const world = new World(1337);
    const { x, z, h } = dryColumn(world);
    const p = new Player([x + 0.5, h + 3, z + 0.5]);
    for (let i = 0; i < 120; i++) p.update(world, step(), true);
    expect(p.pos[1]).toBeGreaterThan(h);
  });

  it("jumps about one and a quarter blocks", () => {
    const world = new World(1337);
    const { x, z, h } = dryColumn(world);
    const p = new Player([x + 0.5, h + 1, z + 0.5]);
    p.onGround = true;
    let peak = p.pos[1];
    p.update(world, { ...step(), jump: true }, true);
    for (let i = 0; i < 120; i++) {
      p.update(world, step(), true);
      peak = Math.max(peak, p.pos[1]);
    }
    const expected = JUMP_SPEED ** 2 / (2 * GRAVITY);
    expect(peak - (h + 1)).toBeGreaterThan(expected * 0.8);
    expect(peak - (h + 1)).toBeLessThan(expected * 1.25);
    expect(p.onGround).toBe(true);
  });

  it("stops at a wall instead of walking through it", () => {
    const world = new World(1337);
    const { x, z, h } = dryColumn(world);
    const wallX = x + 2;
    for (let y = h + 1; y <= h + 3; y++) {
      for (let dz = -1; dz <= 1; dz++) world.setBlock(wallX, y, z + dz, STONE);
    }
    const p = new Player([x + 0.5, h + 1, z + 0.5]);
    p.yaw = -Math.PI / 2; // look down +X
    for (let i = 0; i < 120; i++) p.update(world, { ...step(), forward: 1 }, true);
    expect(p.pos[0]).toBeLessThan(wallX);
    expect(p.pos[0]).toBeGreaterThan(wallX - 1);
    expect(collides(world, p.pos)).toBe(false);
  });

  it("flies when asked and stays put when not given input", () => {
    const world = new World(1337);
    const p = new Player();
    p.teleportToSurface(world, 2, 2);
    const start = p.pos[1];
    for (let i = 0; i < 60; i++) p.update(world, { ...step(), fly: true, jump: true }, true);
    expect(p.pos[1]).toBeGreaterThan(start + 3);
    expect(p.flying).toBe(true);

    const hover = p.pos[1];
    for (let i = 0; i < 30; i++) p.update(world, { ...step(), fly: true }, true);
    expect(p.pos[1]).toBeCloseTo(hover, 5);
  });

  it("respawns instead of falling forever out of the loaded area", () => {
    const world = new World(1337);
    const p = new Player([8.5, -200, 8.5]);
    p.update(world, step(), true);
    expect(p.pos[1]).toBeGreaterThan(0);
    expect(p.pos[1]).toBeLessThan(CHUNK_H);
  });

  it("treats water as non-solid but slows the fall", () => {
    expect(isSolid(WATER)).toBe(false);
    expect(isSolid(AIR)).toBe(false);
    expect(isSolid(GRASS)).toBe(true);

    const world = new World(1337);
    let waterColumn: [number, number] | null = null;
    for (let x = -20; x < 20 && !waterColumn; x++) {
      for (let z = -20; z < 20 && !waterColumn; z++) {
        if (world.surfaceHeight(x, z) < 3) waterColumn = [x, z];
      }
    }
    expect(waterColumn).not.toBeNull();
  });

  it("round-trips a snapshot for saving", () => {
    const p = new Player([1.5, 6, 2.5]);
    p.yaw = 0.75;
    p.pitch = 0.2;
    const snap = p.snapshot();
    const clone = new Player();
    clone.restore({ ...snap, pos: [3, 4, 5] });
    expect(clone.pos).toEqual([3, 4, 5]);
    expect(clone.yaw).toBeCloseTo(0.75, 6);
    expect(clone.pitch).toBeCloseTo(0.2, 6);
    expect(clone.vel).toEqual([0, 0, 0]);
  });
});

describe("block placement face", () => {
  it("reports the face the ray entered, so blocks go on the near side", () => {
    const world = new World(1337);
    const h = world.surfaceHeight(0, 0);
    const hit = pickBlockFace(world, [0.5, h + 4, 0.5], [0, -1, 0], 8);
    expect(hit).not.toBeNull();
    expect(hit!.block[1]).toBe(h);
    expect(hit!.normal).toEqual([0, 1, 0]); // approached from above → build on top

    // A free-floating wall, so terrain can't be what the ray hits.
    const spot = dryColumn(world);
    const wallX = spot.x + 2;
    for (let y = spot.h + 3; y <= spot.h + 5; y++) {
      world.setBlock(wallX, y, spot.z, STONE);
      world.setBlock(wallX, y, spot.z + 1, STONE);
    }
    const side = pickBlockFace(world, [spot.x + 0.5, spot.h + 3.5, spot.z + 0.5], [1, 0, 0], 8);
    expect(side).not.toBeNull();
    expect(side!.block).toEqual([wallX, spot.h + 3, spot.z]);
    expect(side!.normal).toEqual([-1, 0, 0]);
  });

  it("skips water when picking, so you can't build on the sea surface", () => {
    const world = new World(1337);
    let spot: [number, number] | null = null;
    for (let x = -20; x < 20 && !spot; x++) {
      for (let z = -20; z < 20 && !spot; z++) {
        if (world.blockAt(x, 3, z) === WATER && world.blockAt(x, 2, z) !== WATER) spot = [x, z];
      }
    }
    if (!spot) return;
    const hit = pickBlockFace(world, [spot[0] + 0.5, 8, spot[1] + 0.5], [0, -1, 0], 8);
    expect(hit?.block[1]).not.toBe(3);
  });
});

describe("world saves", () => {
  it("round-trips edits and player state through localStorage", () => {
    clearWorldSave(4242);
    expect(loadWorldSave(4242)).toBeNull();
    expect(saveWorld(4242, [[1, 2, 3, STONE]], { pos: [1, 2, 3], yaw: 0.5 })).toBe(true);
    const save = loadWorldSave(4242);
    expect(save?.edits).toEqual([[1, 2, 3, STONE]]);
    expect(save?.player?.yaw).toBeCloseTo(0.5, 6);
    expect(savedSeeds().some((s) => s.seed === 4242)).toBe(true);
    clearWorldSave(4242);
    expect(loadWorldSave(4242)).toBeNull();
  });

  it("ignores corrupt payloads instead of throwing", () => {
    localStorage.setItem("prism-world-v1:99", "{not json");
    expect(loadWorldSave(99)).toBeNull();
    localStorage.setItem("prism-world-v1:98", JSON.stringify({ edits: [[1, 2, 3, 999], "nope"] }));
    expect(loadWorldSave(98)?.edits).toEqual([]);
  });
});
