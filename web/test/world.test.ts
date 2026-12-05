import { describe, expect, it } from "vitest";
import {
  AIR,
  BLOCK_COLORS,
  BLOCK_NAMES,
  BUILDABLE,
  CHUNK_H,
  CHUNK_W,
  GRASS,
  STONE,
  SEA_LEVEL,
  VIEW_RADIUS,
  WATER,
  World,
  pickBlock,
} from "../src/lib/world";
import { viewProjection } from "../src/lib/renderer";

describe("world generation", () => {
  it("creates a full view of chunks", () => {
    const world = new World(1337);
    const span = VIEW_RADIUS * 2 + 1;
    expect(world.chunks).toHaveLength(span * span);
    for (const chunk of world.chunks) {
      expect(chunk.blocks).toHaveLength(CHUNK_W * CHUNK_H * CHUNK_W);
    }
  });

  it("is deterministic for a seed and different across seeds", () => {
    const a = new World(1337).mesh();
    const b = new World(1337).mesh();
    const c = new World(4242).mesh();
    expect(a.length).toBe(b.length);
    expect(Array.from(a.slice(0, 4000))).toEqual(Array.from(b.slice(0, 4000)));
    expect(a.length).not.toBe(c.length);
  });

  it("never generates a floating world: every column has ground at y=0", () => {
    const world = new World(1337);
    for (let x = -8; x < 8; x++) {
      for (let z = -8; z < 8; z++) {
        expect(world.blockAt(x, 0, z)).not.toBe(AIR);
      }
    }
  });

  it("caps terrain below the chunk ceiling so trees have headroom", () => {
    const world = new World(1337);
    for (const chunk of world.chunks) {
      for (let i = 0; i < chunk.blocks.length; i++) {
        expect(chunk.blocks[i]).toBeLessThanOrEqual(8);
      }
    }
    // Top layer is either air or a tree canopy, never solid ground.
    for (let x = -4; x < 4; x++) {
      for (let z = -4; z < 4; z++) {
        expect([AIR, 6, 5]).toContain(world.blockAt(x, CHUNK_H - 1, z));
      }
    }
  });
});

describe("meshing", () => {
  it("emits 10 floats per vertex and whole triangles", () => {
    const mesh = new World(1337).mesh();
    expect(mesh.length % 10).toBe(0);
    expect(mesh.length / 10 / 3).toBeGreaterThan(100);
  });

  it("culls interior faces: far fewer vertices than 6 faces per solid block", () => {
    const world = new World(1337);
    const mesh = world.mesh();
    let solid = 0;
    for (const chunk of world.chunks) {
      for (const id of chunk.blocks) if (id !== AIR) solid++;
    }
    // A naive mesher would emit 36 vertices per solid block.
    expect(mesh.length / 10).toBeLessThan(solid * 36 * 0.35);
    expect(solid * 36).toBeGreaterThan(0);
  });

  it("re-meshes when blocks change", () => {
    const world = new World(1337);
    const h = world.surfaceHeight(0, 0);
    const before = world.mesh().length;
    expect(world.breakBlock(0, h, 0)).toBe(true);
    expect(world.blockAt(0, h, 0)).toBe(AIR);
    expect(world.mesh().length).not.toBe(before);
  });
});

describe("block editing", () => {
  it("breaks and places within the world", () => {
    const world = new World(1337);
    const h = world.surfaceHeight(3, 3);
    expect(world.breakBlock(3, h, 3)).toBe(true);
    expect(world.breakBlock(3, h, 3)).toBe(false);
    expect(world.placeBlock(3, h, 3, STONE)).toBe(true);
    expect(world.blockAt(3, h, 3)).toBe(STONE);
    expect(world.placeBlock(3, h, 3, GRASS)).toBe(false);
  });

  it("refuses edits outside the loaded area", () => {
    const world = new World(1337);
    expect(world.setBlock(9999, 5, 9999, STONE)).toBe(false);
    expect(world.setBlock(0, CHUNK_H + 5, 0, STONE)).toBe(false);
  });

  it("fills valleys below sea level with water and spawns above it", () => {
    const world = new World(1337);
    let lakes = 0;
    for (let x = -40; x < 40; x++) {
      for (let z = -40; z < 40; z++) {
        const surface = world.surfaceHeight(x, z);
        if (surface < SEA_LEVEL) {
          lakes++;
          // Water sits directly on the seabed, up to the sea surface.
          expect(world.blockAt(x, surface, z)).not.toBe(WATER);
          if (surface + 1 < SEA_LEVEL) {
            expect(world.blockAt(x, surface + 1, z)).toBe(WATER);
            expect(world.blockAt(x, SEA_LEVEL - 1, z)).toBe(WATER);
          }
        }
      }
    }
    expect(lakes).toBeGreaterThan(50); // there is real water, not just a colour
  });

  it("keeps water out of the surface height so the camera stands on ground", () => {
    const world = new World(1337);
    for (let x = -8; x < 8; x++) {
      for (let z = -8; z < 8; z++) {
        expect(world.blockAt(x, world.surfaceHeight(x, z), z)).not.toBe(WATER);
      }
    }
  });
});

describe("voxel picking", () => {
  it("hits the block straight ahead", () => {
    const world = new World(1337);
    const h = world.surfaceHeight(0, 0);
    const hit = pickBlock(world, [0.5, h + 0.5, 0.5], [0, 1, 0]);
    expect(hit).not.toBeNull();
    expect(hit![1]).toBeGreaterThanOrEqual(h);
  });

  it("returns null when nothing is in reach", () => {
    const world = new World(1337);
    const h = world.surfaceHeight(0, 0);
    expect(pickBlock(world, [0.5, h + 40, 0.5], [0, 1, 0])).toBeNull();
  });

  it("never picks air", () => {
    const world = new World(1337);
    const h = world.surfaceHeight(2, 2);
    const hit = pickBlock(world, [2.5, h + 1.5, 2.5], [0, -1, 0]);
    expect(hit).not.toBeNull();
    expect(world.blockAt(hit![0], hit![1], hit![2])).not.toBe(AIR);
  });
});

describe("camera projection (WebGPU conventions)", () => {
  const apply = (m: Float32Array, p: [number, number, number]) => ({
    x: m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
    y: m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
    z: m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
    w: m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15],
  });

  it("maps a point straight ahead to the centre of the screen", () => {
    const vp = viewProjection([0, 0, 0], 0, 0, 16 / 9);
    const a = apply(vp, [0, 0, -5]);
    expect(a.x / a.w).toBeCloseTo(0, 5);
    expect(a.y / a.w).toBeCloseTo(0, 5);
    expect(a.w).toBeCloseTo(5, 4);
    // Depth must land in 0..1, not -1..1 (the OpenGL trap).
    expect(a.z / a.w).toBeGreaterThan(0);
    expect(a.z / a.w).toBeLessThan(1);
  });

  it("puts points behind the camera at negative w (so they clip)", () => {
    const vp = viewProjection([0, 0, 0], 0, 0, 16 / 9);
    expect(apply(vp, [0, 0, 5]).w).toBeLessThan(0);
  });

  it("turns with yaw: +90° looks down -X", () => {
    const vp = viewProjection([0, 0, 0], Math.PI / 2, 0, 1);
    const ahead = apply(vp, [-5, 0, 0]);
    expect(ahead.w).toBeCloseTo(5, 4);
    expect(ahead.x / ahead.w).toBeCloseTo(0, 4);
  });

  it("keeps the horizon level: higher pitch moves the world down the screen", () => {
    const level = apply(viewProjection([0, 10, 0], 0, 0, 1), [0, 10, -20]);
    const looking = apply(viewProjection([0, 10, 0], 0, 0.3, 1), [0, 10, -20]);
    expect(level.y / level.w).toBeCloseTo(0, 4);
    expect(looking.y / looking.w).toBeLessThan(-0.1);
  });
});

describe("chunked meshing and saved edits", () => {
  it("meshes each chunk independently, matching a whole-world mesh", () => {
    const world = new World(1337);
    const whole = world.mesh();
    const parts: Float32Array[] = [];
    for (const chunk of world.chunks) parts.push(world.meshChunkAt(chunk.cx, chunk.cz));
    const total = parts.reduce((n, p) => n + p.length, 0);
    expect(total).toBe(whole.length);

    const first = world.chunks[0];
    const single = world.meshChunkAt(first.cx, first.cz);
    expect(Array.from(whole.slice(0, single.length))).toEqual(Array.from(single));
  });

  it("records only player edits, and replays them onto a fresh world", () => {
    const world = new World(1337);
    expect(world.editCount).toBe(0);
    expect(world.savedEdits()).toEqual([]);

    const h = world.surfaceHeight(2, 2);
    expect(world.breakBlock(2, h, 2)).toBe(true);
    // Somewhere guaranteed empty above the terrain.
    let placeY = h + 1;
    while (placeY < CHUNK_H && world.blockAt(2, placeY, 2) !== AIR) placeY++;
    expect(world.placeBlock(2, placeY, 2, STONE)).toBe(true);

    const edits = world.savedEdits();
    expect(edits).toHaveLength(2);

    const replay = new World(1337);
    replay.applyEdits(edits);
    expect(replay.blockAt(2, h, 2)).toBe(AIR);
    expect(replay.blockAt(2, placeY, 2)).toBe(STONE);
    // Replayed edits are not themselves "new" edits to save.
    expect(replay.editCount).toBe(0);
  });

  it("finds the chunks a block touches, including seams", () => {
    const world = new World(1337);
    expect(world.chunksTouching(5, 5)).toEqual([{ cx: 0, cz: 0 }]);
    expect(world.chunksTouching(0, 5)).toEqual([
      { cx: 0, cz: 0 },
      { cx: -1, cz: 0 },
    ]);
    expect(world.chunksTouching(16, 16)).toEqual([
      { cx: 1, cz: 1 },
      { cx: 0, cz: 1 },
      { cx: 1, cz: 0 },
    ]);
  });

  it("has a colour and a name for every buildable block", () => {
    for (const id of BUILDABLE) {
      expect(BLOCK_COLORS[id]).toBeDefined();
      expect(BLOCK_NAMES[id]).toBeTruthy();
    }
    expect(new Set(BUILDABLE).size).toBe(BUILDABLE.length);
  });
});
