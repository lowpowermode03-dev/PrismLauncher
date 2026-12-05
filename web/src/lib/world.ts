/**
 * Voxel world for the browser renderer — the JS mirror of
 * `renderer/src/mesh.rs` (same constants, same hash noise, same meshing rules)
 * so both backends produce identical geometry for a given seed.
 */

/** Default world seed used by the preview and the instance worlds. */
export const WORLD_SEED = 1337;

export const CHUNK_W = 16;
export const CHUNK_H = 16;
export const VIEW_RADIUS = 4;
/** Water fills every air block below this y. */
export const SEA_LEVEL = 4;

export const AIR = 0;
export const GRASS = 1;
export const DIRT = 2;
export const STONE = 3;
export const SAND = 4;
export const WOOD = 5;
export const LEAVES = 6;
export const WATER = 7;
export const SNOW = 8;
export const COBBLE = 9;
export const PLANKS = 10;
export const BRICK = 11;

export const BLOCK_NAMES: Record<number, string> = {
  [GRASS]: "Grass",
  [DIRT]: "Dirt",
  [STONE]: "Stone",
  [SAND]: "Sand",
  [WOOD]: "Oak log",
  [LEAVES]: "Leaves",
  [WATER]: "Water",
  [SNOW]: "Snow",
  [COBBLE]: "Cobblestone",
  [PLANKS]: "Oak planks",
  [BRICK]: "Bricks",
};

/** sRGB palette; kept in sync with the WGSL in renderer/src/render.rs. */
export const BLOCK_COLORS: Record<number, [number, number, number]> = {
  [GRASS]: [0.36, 0.67, 0.29],
  [DIRT]: [0.52, 0.38, 0.26],
  [STONE]: [0.53, 0.53, 0.56],
  [SAND]: [0.87, 0.82, 0.62],
  [WOOD]: [0.44, 0.32, 0.2],
  [LEAVES]: [0.22, 0.48, 0.22],
  [WATER]: [0.22, 0.45, 0.78],
  [SNOW]: [0.93, 0.95, 0.98],
  [COBBLE]: [0.42, 0.42, 0.44],
  [PLANKS]: [0.72, 0.58, 0.36],
  [BRICK]: [0.6, 0.32, 0.28],
};

/** Blocks a player can build with (the hotbar palette). */
export const BUILDABLE = [GRASS, DIRT, STONE, COBBLE, PLANKS, WOOD, LEAVES, SAND, SNOW, BRICK] as const;

export type BlockEdit = [number, number, number, number];

function hash2(x: number, z: number, seed: number): number {
  let h = (Math.imul(x, 0x27d4_eb2d) ^ Math.imul(z, 0x1656_67b1) ^ seed) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0;
  h = Math.imul(h, 0x2c1b_3c6d) >>> 0;
  h = (h ^ (h >>> 12)) >>> 0;
  return (h & 0xff_ffff) / 16_777_215;
}

const smooth = (t: number) => t * t * (3 - 2 * t);

function noise2(x: number, z: number, seed: number): number {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const fx = smooth(x - x0);
  const fz = smooth(z - z0);
  const a = hash2(x0, z0, seed);
  const b = hash2(x0 + 1, z0, seed);
  const c = hash2(x0, z0 + 1, seed);
  const d = hash2(x0 + 1, z0 + 1, seed);
  const top = a + (b - a) * fx;
  const bot = c + (d - c) * fx;
  return top + (bot - top) * fz;
}

function fbm(x: number, z: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  for (let octave = 0; octave < 4; octave++) {
    sum += noise2(x * freq, z * freq, (seed + octave * 1013) >>> 0) * amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / 0.9375;
}

export class World {
  readonly chunks: { cx: number; cz: number; blocks: Uint8Array }[] = [];
  /** Every block the player changed, keyed "x,y,z": what gets saved. */
  private readonly edits = new Map<string, number>();

  constructor(readonly seed: number) {
    for (let cz = -VIEW_RADIUS; cz <= VIEW_RADIUS; cz++) {
      for (let cx = -VIEW_RADIUS; cx <= VIEW_RADIUS; cx++) {
        this.chunks.push(generateChunk(cx, cz, seed));
      }
    }
  }

  /** Re-apply saved edits (from localStorage) on top of a fresh world. */
  applyEdits(edits: readonly BlockEdit[]) {
    for (const [x, y, z, id] of edits) {
      this.write(x, y, z, id);
    }
  }

  /** The edits themselves, for persistence. */
  savedEdits(): BlockEdit[] {
    return [...this.edits.entries()].map(([key, id]) => {
      const [x, y, z] = key.split(",").map(Number);
      return [x, y, z, id] as BlockEdit;
    });
  }

  get editCount(): number {
    return this.edits.size;
  }

  chunk(cx: number, cz: number) {
    return this.chunks.find((c) => c.cx === cx && c.cz === cz);
  }

  blockAt(wx: number, wy: number, wz: number): number {
    if (wy < 0 || wy >= CHUNK_H) return AIR;
    const chunk = this.chunk(Math.floor(wx / CHUNK_W), Math.floor(wz / CHUNK_W));
    if (!chunk) return AIR;
    const lx = ((wx % CHUNK_W) + CHUNK_W) % CHUNK_W;
    const lz = ((wz % CHUNK_W) + CHUNK_W) % CHUNK_W;
    return chunk.blocks[(wy * CHUNK_W + lz) * CHUNK_W + lx];
  }

  setBlock(wx: number, wy: number, wz: number, id: number): boolean {
    if (!this.write(wx, wy, wz, id)) return false;
    this.edits.set(`${wx},${wy},${wz}`, id);
    return true;
  }

  /** Write without recording an edit (used for restoring saves). */
  private write(wx: number, wy: number, wz: number, id: number): boolean {
    if (wy < 0 || wy >= CHUNK_H) return false;
    const chunk = this.chunk(Math.floor(wx / CHUNK_W), Math.floor(wz / CHUNK_W));
    if (!chunk) return false;
    const lx = ((wx % CHUNK_W) + CHUNK_W) % CHUNK_W;
    const lz = ((wz % CHUNK_W) + CHUNK_W) % CHUNK_W;
    const i = (wy * CHUNK_W + lz) * CHUNK_W + lx;
    if (chunk.blocks[i] === id) return false;
    chunk.blocks[i] = id;
    return true;
  }

  breakBlock(x: number, y: number, z: number): boolean {
    return this.blockAt(x, y, z) !== AIR && this.setBlock(x, y, z, AIR);
  }

  placeBlock(x: number, y: number, z: number, id: number): boolean {
    return this.blockAt(x, y, z) === AIR && this.setBlock(x, y, z, id);
  }

  surfaceHeight(wx: number, wz: number): number {
    for (let y = CHUNK_H - 1; y >= 0; y--) {
      const b = this.blockAt(wx, y, wz);
      if (b !== AIR && b !== WATER) return y;
    }
    return 0;
  }

  /** Chunks touching (wx, wz) — one, or four when the block sits on a seam. */
  chunksTouching(wx: number, wz: number): { cx: number; cz: number }[] {
    const cx = Math.floor(wx / CHUNK_W);
    const cz = Math.floor(wz / CHUNK_W);
    const lx = ((wx % CHUNK_W) + CHUNK_W) % CHUNK_W;
    const lz = ((wz % CHUNK_W) + CHUNK_W) % CHUNK_W;
    const out = [{ cx, cz }];
    if (lx === 0) out.push({ cx: cx - 1, cz });
    if (lx === CHUNK_W - 1) out.push({ cx: cx + 1, cz });
    if (lz === 0) out.push({ cx, cz: cz - 1 });
    if (lz === CHUNK_W - 1) out.push({ cx, cz: cz + 1 });
    return out;
  }

  /** Build one chunk's interleaved vertices: pos3, normal3, color3, shade1. */
  meshChunkAt(cx: number, cz: number): Float32Array {
   	const chunk = this.chunk(cx, cz);
    return chunk ? this.meshChunk(chunk) : new Float32Array(0);
  }

  mesh(): Float32Array {
    const parts: Float32Array[] = [];
    let total = 0;
    for (const chunk of this.chunks) {
      const part = this.meshChunk(chunk);
      parts.push(part);
      total += part.length;
    }
    const out = new Float32Array(total);
    let at = 0;
    for (const part of parts) {
      out.set(part, at);
      at += part.length;
    }
    return out;
  }

  private meshChunk(chunk: { cx: number; cz: number; blocks: Uint8Array }): Float32Array {
    const out: number[] = [];
    const ox = chunk.cx * CHUNK_W;
    const oz = chunk.cz * CHUNK_W;
    for (let y = 0; y < CHUNK_H; y++) {
      for (let z = 0; z < CHUNK_W; z++) {
        for (let x = 0; x < CHUNK_W; x++) {
          const id = chunk.blocks[(y * CHUNK_W + z) * CHUNK_W + x];
          if (id === AIR) continue;
          const wx = ox + x;
          const wz = oz + z;
          const color = BLOCK_COLORS[id] ?? [0.5, 0.5, 0.5];
          for (const face of FACES) {
            const nb = this.blockAt(wx + face.n[0], y + face.n[1], wz + face.n[2]);
            if (nb !== AIR && !(nb === WATER && id !== WATER)) continue;
            for (const idx of [0, 1, 2, 0, 2, 3]) {
              const c = face.corners[idx];
              out.push(
                wx + c[0], y + c[1], wz + c[2],
                face.n[0], face.n[1], face.n[2],
                color[0], color[1], color[2],
                face.shade,
              );
            }
          }
        }
      }
    }
    return new Float32Array(out);
  }
}

const FACES: { n: [number, number, number]; corners: [number, number, number][]; shade: number }[] = [
  { n: [0, 1, 0], corners: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]], shade: 1 },
  { n: [0, -1, 0], corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], shade: 0.55 },
  { n: [1, 0, 0], corners: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], shade: 0.75 },
  { n: [-1, 0, 0], corners: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]], shade: 0.75 },
  { n: [0, 0, 1], corners: [[1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]], shade: 0.85 },
  { n: [0, 0, -1], corners: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]], shade: 0.65 },
];

function generateChunk(cx: number, cz: number, seed: number) {
  const blocks = new Uint8Array(CHUNK_W * CHUNK_H * CHUNK_W);
  const idx = (x: number, y: number, z: number) => (y * CHUNK_W + z) * CHUNK_W + x;

  for (let x = 0; x < CHUNK_W; x++) {
    for (let z = 0; z < CHUNK_W; z++) {
      const wx = cx * CHUNK_W + x;
      const wz = cz * CHUNK_W + z;
      // Signed continent shape (so valleys fall below sea level) + local hills.
      const continent = fbm(wx * 0.035, wz * 0.035, seed) - 0.5;
      const hills = fbm(wx * 0.11 + 91, wz * 0.11 - 37, seed ^ 0x9e37) - 0.5;
      const height = Math.max(
        1,
        Math.min(CHUNK_H - 2, Math.round(continent * 20 + hills * 5 + SEA_LEVEL + 2.0)),
      );
      const biome = fbm(wx * 0.012 + 400, wz * 0.012 - 210, seed ^ 0x5eed);

      for (let y = 0; y <= height; y++) {
        let id: number;
        if (y === height) {
          id = height <= SEA_LEVEL + 1 ? SAND : biome > 0.66 && height > 10 ? SNOW : GRASS;
        } else if (y >= height - 3) {
          id = height <= SEA_LEVEL + 1 ? SAND : DIRT;
        } else {
          id = STONE;
        }
        blocks[idx(x, y, z)] = id;
      }

      const tree = hash2(wx, wz, seed ^ 0xa53f);
      if (blocks[idx(x, height, z)] === GRASS && tree > 0.985 && height < CHUNK_H - 5) {
        blocks[idx(x, height + 1, z)] = WOOD;
        blocks[idx(x, height + 2, z)] = WOOD;
        const leaves: [number, number, number][] = [
          [0, 3, 0], [1, 3, 0], [-1, 3, 0], [0, 3, 1], [0, 3, -1],
          [1, 2, 0], [-1, 2, 0], [0, 2, 1], [0, 2, -1],
        ];
        for (const [dx, dy, dz] of leaves) {
          const lx = x + dx;
          const lz = z + dz;
          if (lx >= 0 && lx < CHUNK_W && lz >= 0 && lz < CHUNK_W && height + dy < CHUNK_H) {
            if (blocks[idx(lx, height + dy, lz)] === AIR) blocks[idx(lx, height + dy, lz)] = LEAVES;
          }
        }
      }
    }
  }

  // Fill the sea: any air below SEA_LEVEL becomes water.
  for (let x = 0; x < CHUNK_W; x++) {
    for (let z = 0; z < CHUNK_W; z++) {
      for (let y = 0; y < SEA_LEVEL; y++) {
        if (blocks[idx(x, y, z)] === AIR) blocks[idx(x, y, z)] = WATER;
      }
    }
  }

  return { cx, cz, blocks };
}

export interface BlockHit {
  block: [number, number, number];
  /** Face normal of the entered side — where to place the next block. */
  normal: [number, number, number];
}

/**
 * Voxel DDA with the entry face, mirroring `pick_block_face` in
 * `renderer/src/lib.rs`. Returns null when nothing solid is within reach.
 */
export function pickBlockFace(
  world: World,
  origin: [number, number, number],
  dir: [number, number, number],
  maxDistance = 6,
): BlockHit | null {
  const len = Math.hypot(...dir) || 1;
  const d: [number, number, number] = [dir[0] / len, dir[1] / len, dir[2] / len];
  const cell: [number, number, number] = [Math.floor(origin[0]), Math.floor(origin[1]), Math.floor(origin[2])];
  const step: [number, number, number] = [Math.sign(d[0]), Math.sign(d[1]), Math.sign(d[2])];
  const inv: [number, number, number] = [
    Math.abs(d[0]) < 1e-6 ? Infinity : 1 / Math.abs(d[0]),
    Math.abs(d[1]) < 1e-6 ? Infinity : 1 / Math.abs(d[1]),
    Math.abs(d[2]) < 1e-6 ? Infinity : 1 / Math.abs(d[2]),
  ];
  const boundary = (p: number, s: number) => (s > 0 ? Math.floor(p) + 1 - p : p - Math.floor(p));
  const tMax: [number, number, number] = [
    boundary(origin[0], step[0]) * inv[0],
    boundary(origin[1], step[1]) * inv[1],
    boundary(origin[2], step[2]) * inv[2],
  ];
  const normal: [number, number, number] = [0, 0, 0];

  let t = 0;
  for (let guard = 0; guard < 256 && t <= maxDistance; guard++) {
    const id = world.blockAt(cell[0], cell[1], cell[2]);
    if (id !== AIR && id !== WATER) return { block: [...cell], normal };
    if (tMax[0] < tMax[1] && tMax[0] < tMax[2]) {
      cell[0] += step[0];
      normal[0] = -step[0];
      normal[1] = 0;
      normal[2] = 0;
      t = tMax[0];
      tMax[0] += inv[0];
    } else if (tMax[1] < tMax[2]) {
      cell[1] += step[1];
      normal[0] = 0;
      normal[1] = -step[1];
      normal[2] = 0;
      t = tMax[1];
      tMax[1] += inv[1];
    } else {
      cell[2] += step[2];
      normal[0] = 0;
      normal[1] = 0;
      normal[2] = -step[2];
      t = tMax[2];
      tMax[2] += inv[2];
    }
  }
  return null;
}

/** Voxel DDA, mirroring `pick_block` in `renderer/src/lib.rs`. */
export function pickBlock(
  world: World,
  origin: [number, number, number],
  dir: [number, number, number],
  maxDistance = 6,
): [number, number, number] | null {
  const len = Math.hypot(...dir) || 1;
  const d: [number, number, number] = [dir[0] / len, dir[1] / len, dir[2] / len];
  const cell: [number, number, number] = [Math.floor(origin[0]), Math.floor(origin[1]), Math.floor(origin[2])];
  const step: [number, number, number] = [Math.sign(d[0]), Math.sign(d[1]), Math.sign(d[2])];
  const inv: [number, number, number] = [
    Math.abs(d[0]) < 1e-6 ? Infinity : 1 / Math.abs(d[0]),
    Math.abs(d[1]) < 1e-6 ? Infinity : 1 / Math.abs(d[1]),
    Math.abs(d[2]) < 1e-6 ? Infinity : 1 / Math.abs(d[2]),
  ];
  const boundary = (p: number, s: number) => (s > 0 ? Math.floor(p) + 1 - p : p - Math.floor(p));
  const tMax: [number, number, number] = [
    boundary(origin[0], step[0]) * inv[0],
    boundary(origin[1], step[1]) * inv[1],
    boundary(origin[2], step[2]) * inv[2],
  ];

  let t = 0;
  for (let guard = 0; guard < 256 && t <= maxDistance; guard++) {
    if (world.blockAt(cell[0], cell[1], cell[2]) !== AIR) return [...cell];
    if (tMax[0] < tMax[1] && tMax[0] < tMax[2]) {
      cell[0] += step[0];
      t = tMax[0];
      tMax[0] += inv[0];
    } else if (tMax[1] < tMax[2]) {
      cell[1] += step[1];
      t = tMax[1];
      tMax[1] += inv[1];
    } else {
      cell[2] += step[2];
      t = tMax[2];
      tMax[2] += inv[2];
    }
  }
  return null;
}
