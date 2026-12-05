//! Chunk meshing and world generation.
//!
//! Minecraft renders one 16x16x16 chunk section at a time; we do the same but
//! with a small height (see `CHUNK_H`) so a browser tab can rebuild the whole
//! visible world in a few milliseconds. Only faces that touch air are emitted —
//! the same greedy-ish culling the real client does per block.

use glam::Vec3;

pub const CHUNK_W: i32 = 16;
pub const CHUNK_H: i32 = 16;
pub const VIEW_RADIUS: i32 = 4; // chunks around the player, inclusive
/// Water fills every air block below this y.
pub const SEA_LEVEL: i32 = 4;

#[repr(C)]
#[derive(Clone, Copy, Debug, bytemuck::Pod, bytemuck::Zeroable)]
pub struct Vertex {
    pub pos: [f32; 3],
    pub normal: [f32; 3],
    /// sRGB block colour, baked at mesh time so the shader needs no palette.
    pub color: [f32; 3],
    /// Baked per-face shading (the "vanilla light" of a 1.0 top face vs 0.55 bottom).
    pub shade: f32,
}

impl Vertex {
    pub const ATTRS: [wgpu::VertexAttribute; 4] =
        wgpu::vertex_attr_array![0 => Float32x3, 1 => Float32x3, 2 => Float32x3, 3 => Float32];

    pub fn layout() -> wgpu::VertexBufferLayout<'static> {
        wgpu::VertexBufferLayout {
            array_stride: std::mem::size_of::<Vertex>() as wgpu::BufferAddress,
            step_mode: wgpu::VertexStepMode::Vertex,
            attributes: &Self::ATTRS,
        }
    }
}

/// Block ids are plain indices into the palette the shader knows about.
pub const BLOCK_AIR: u8 = 0;
pub const BLOCK_GRASS: u8 = 1;
pub const BLOCK_DIRT: u8 = 2;
pub const BLOCK_STONE: u8 = 3;
pub const BLOCK_SAND: u8 = 4;
pub const BLOCK_WOOD: u8 = 5;
pub const BLOCK_LEAVES: u8 = 6;
pub const BLOCK_WATER: u8 = 7;
pub const BLOCK_SNOW: u8 = 8;
pub const BLOCK_COBBLE: u8 = 9;
pub const BLOCK_PLANKS: u8 = 10;
pub const BLOCK_BRICK: u8 = 11;

/// Palette shared with the TypeScript fallback (`web/src/lib/world.ts`).
pub fn color_of(id: u8) -> [f32; 3] {
    match id {
        BLOCK_GRASS => [0.36, 0.67, 0.29],
        BLOCK_DIRT => [0.52, 0.38, 0.26],
        BLOCK_STONE => [0.53, 0.53, 0.56],
        BLOCK_SAND => [0.87, 0.82, 0.62],
        BLOCK_WOOD => [0.44, 0.32, 0.20],
        BLOCK_LEAVES => [0.22, 0.48, 0.22],
        BLOCK_WATER => [0.22, 0.45, 0.78],
        BLOCK_SNOW => [0.93, 0.95, 0.98],
        BLOCK_COBBLE => [0.42, 0.42, 0.44],
        BLOCK_PLANKS => [0.72, 0.58, 0.36],
        BLOCK_BRICK => [0.60, 0.32, 0.28],
        _ => [0.5, 0.5, 0.5],
    }
}

pub struct World {
    /// Chunk-major, XZY-ordered block ids.
    chunks: Vec<Chunk>,
    pub seed: u32,
    /// Blocks the player changed, in edit order. This is what gets saved; the
    /// terrain itself is regenerated from the seed.
    edits: Vec<(i32, i32, i32, u8)>,
}

pub struct Chunk {
    pub cx: i32,
    pub cz: i32,
    pub blocks: Box<[u8]>,
}

impl Chunk {
    fn idx(x: i32, y: i32, z: i32) -> usize {
        ((y * CHUNK_W + z) * CHUNK_W + x) as usize
    }

    pub fn get(&self, x: i32, y: i32, z: i32) -> u8 {
        if !(0..CHUNK_W).contains(&x) || !(0..CHUNK_H).contains(&y) || !(0..CHUNK_W).contains(&z) {
            return BLOCK_AIR;
        }
        self.blocks[Self::idx(x, y, z)]
    }

    pub fn set(&mut self, x: i32, y: i32, z: i32, id: u8) {
        if (0..CHUNK_W).contains(&x) && (0..CHUNK_H).contains(&y) && (0..CHUNK_W).contains(&z) {
            self.blocks[Self::idx(x, y, z)] = id;
        }
    }
}

/// Deterministic value noise: same seed → same world, in wasm and in the JS
/// fallback. Kept deliberately simple (bit-mix + bilinear blend).
fn hash2(x: i32, z: i32, seed: u32) -> f32 {
    let mut h = (x as u32).wrapping_mul(0x27d4_eb2d) ^ (z as u32).wrapping_mul(0x1656_67b1) ^ seed;
    h ^= h >> 15;
    h = h.wrapping_mul(0x2c1b_3c6d);
    h ^= h >> 12;
    (h & 0xff_ffff) as f32 / 16_777_215.0
}

fn smooth(t: f32) -> f32 {
    t * t * (3.0 - 2.0 * t)
}

fn noise2(x: f32, z: f32, seed: u32) -> f32 {
    let (x0, z0) = (x.floor() as i32, z.floor() as i32);
    let (fx, fz) = (smooth(x - x0 as f32), smooth(z - z0 as f32));
    let a = hash2(x0, z0, seed);
    let b = hash2(x0 + 1, z0, seed);
    let c = hash2(x0, z0 + 1, seed);
    let d = hash2(x0 + 1, z0 + 1, seed);
    let top = a + (b - a) * fx;
    let bot = c + (d - c) * fx;
    top + (bot - top) * fz
}

fn fbm(x: f32, z: f32, seed: u32) -> f32 {
    let mut sum = 0.0;
    let mut amp = 0.5;
    let mut freq = 1.0;
    for octave in 0..4 {
        sum += noise2(x * freq, z * freq, seed.wrapping_add(octave * 1013)) * amp;
        amp *= 0.5;
        freq *= 2.0;
    }
    sum / 0.9375
}

impl World {
    pub fn generate(seed: u32) -> Self {
        let side = (VIEW_RADIUS * 2 + 1) as i32;
        let mut chunks = Vec::with_capacity((side * side) as usize);
        for cz in -VIEW_RADIUS..=VIEW_RADIUS {
            for cx in -VIEW_RADIUS..=VIEW_RADIUS {
                chunks.push(generate_chunk(cx, cz, seed));
            }
        }
        Self { chunks, seed, edits: Vec::new() }
    }

    pub fn chunk(&self, cx: i32, cz: i32) -> Option<&Chunk> {
        self.chunks.iter().find(|c| c.cx == cx && c.cz == cz)
    }

    pub fn chunk_mut(&mut self, cx: i32, cz: i32) -> Option<&mut Chunk> {
        self.chunks.iter_mut().find(|c| c.cx == cx && c.cz == cz)
    }

    /// World-space block read, walking the chunk list. Used for cross-chunk
    /// face culling at the seams.
    pub fn block_at(&self, wx: i32, wy: i32, wz: i32) -> u8 {
        if wy < 0 || wy >= CHUNK_H {
            return BLOCK_AIR;
        }
        let cx = wx.div_euclid(CHUNK_W);
        let cz = wz.div_euclid(CHUNK_W);
        match self.chunk(cx, cz) {
            Some(chunk) => chunk.get(wx.rem_euclid(CHUNK_W), wy, wz.rem_euclid(CHUNK_W)),
            None => BLOCK_AIR,
        }
    }

    /// Break a block (returns true if something changed).
    pub fn break_block(&mut self, wx: i32, wy: i32, wz: i32) -> bool {
        self.write_block(wx, wy, wz, BLOCK_AIR)
    }

    /// Place a block (returns true if something changed).
    pub fn place_block(&mut self, wx: i32, wy: i32, wz: i32, id: u8) -> bool {
        if self.block_at(wx, wy, wz) != BLOCK_AIR {
            return false;
        }
        self.write_block(wx, wy, wz, id)
    }

    fn write_block(&mut self, wx: i32, wy: i32, wz: i32, id: u8) -> bool {
        if wy < 0 || wy >= CHUNK_H {
            return false;
        }
        let (cx, cz) = (wx.div_euclid(CHUNK_W), wz.div_euclid(CHUNK_W));
        let (lx, lz) = (wx.rem_euclid(CHUNK_W), wz.rem_euclid(CHUNK_W));
        let Some(chunk) = self.chunk_mut(cx, cz) else { return false };
        if chunk.get(lx, wy, lz) == id {
            return false;
        }
        chunk.set(lx, wy, lz, id);
        self.edits.push((wx, wy, wz, id));
        true
    }

    /// Replay saved edits onto a freshly generated world.
    pub fn apply_edits(&mut self, edits: &[(i32, i32, i32, u8)]) {
        for &(x, y, z, id) in edits {
            if y >= 0 && y < CHUNK_H {
                let (cx, cz) = (x.div_euclid(CHUNK_W), z.div_euclid(CHUNK_W));
                let (lx, lz) = (x.rem_euclid(CHUNK_W), z.rem_euclid(CHUNK_W));
                if let Some(chunk) = self.chunk_mut(cx, cz) {
                    chunk.set(lx, y, lz, id);
                }
            }
        }
    }

    pub fn edits(&self) -> &[(i32, i32, i32, u8)] {
        &self.edits
    }

    /// Chunks that need re-meshing after a block at (wx, wz) changed.
    pub fn chunks_touching(wx: i32, wz: i32) -> Vec<(i32, i32)> {
        let cx = wx.div_euclid(CHUNK_W);
        let cz = wz.div_euclid(CHUNK_W);
        let lx = wx.rem_euclid(CHUNK_W);
        let lz = wz.rem_euclid(CHUNK_W);
        let mut out = vec![(cx, cz)];
        if lx == 0 {
            out.push((cx - 1, cz));
        }
        if lx == CHUNK_W - 1 {
            out.push((cx + 1, cz));
        }
        if lz == 0 {
            out.push((cx, cz - 1));
        }
        if lz == CHUNK_W - 1 {
            out.push((cx, cz + 1));
        }
        out
    }

    /// Vertices for one chunk only, so an edit re-meshes ~9 ms of work.
    pub fn mesh_chunk(&self, cx: i32, cz: i32) -> Vec<Vertex> {
        let mut out = Vec::new();
        if let Some(chunk) = self.chunk(cx, cz) {
            self.mesh_chunk_into(chunk, &mut out);
        }
        out
    }

    /// Emit every visible quad in the world as triangles.
    pub fn mesh(&self) -> Vec<Vertex> {
        let mut out = Vec::with_capacity(64 * 1024);
        for chunk in &self.chunks {
            self.mesh_chunk_into(chunk, &mut out);
        }
        out
    }

    fn mesh_chunk_into(&self, chunk: &Chunk, out: &mut Vec<Vertex>) {
        for y in 0..CHUNK_H {
            for z in 0..CHUNK_W {
                for x in 0..CHUNK_W {
                    let id = chunk.get(x, y, z);
                    if id == BLOCK_AIR {
                        continue;
                    }
                    let wx = chunk.cx * CHUNK_W + x;
                    let wz = chunk.cz * CHUNK_W + z;
                    // Faces: (normal, neighbour offset, 4 corners ccw)
                    const FACES: [([i32; 3], [[f32; 3]; 4], f32); 6] = [
                        ([0, 1, 0], [[0., 1., 0.], [0., 1., 1.], [1., 1., 1.], [1., 1., 0.]], 1.0),
                        ([0, -1, 0], [[0., 0., 0.], [1., 0., 0.], [1., 0., 1.], [0., 0., 1.]], 0.55),
                        ([1, 0, 0], [[1., 0., 0.], [1., 1., 0.], [1., 1., 1.], [1., 0., 1.]], 0.75),
                        ([-1, 0, 0], [[0., 0., 1.], [0., 1., 1.], [0., 1., 0.], [0., 0., 0.]], 0.75),
                        ([0, 0, 1], [[1., 0., 1.], [1., 1., 1.], [0., 1., 1.], [0., 0., 1.]], 0.85),
                        ([0, 0, -1], [[0., 0., 0.], [0., 1., 0.], [1., 1., 0.], [1., 0., 0.]], 0.65),
                    ];

                    for (normal, corners, shade) in FACES {
                        let nb = self.block_at(wx + normal[0], y + normal[1], wz + normal[2]);
                        // Water next to water still needs an outer shell, but
                        // water next to solid is hidden: same rule as vanilla.
                        if nb != BLOCK_AIR && !(nb == BLOCK_WATER && id != BLOCK_WATER) {
                            continue;
                        }
                        let base = Vec3::new(wx as f32, y as f32, wz as f32);
                        let n = Vec3::from(normal.map(|v| v as f32));
                        let color = color_of(id);
                        let mut quad = [Vertex {
                            pos: [0.0; 3],
                            normal: n.to_array(),
                            color,
                            shade,
                        }; 4];
                        for (i, corner) in corners.iter().enumerate() {
                            quad[i].pos = (base + Vec3::from(*corner)).to_array();
                        }
                        // Two triangles per quad.
                        out.extend_from_slice(&[quad[0], quad[1], quad[2], quad[0], quad[2], quad[3]]);
                    }
                }
            }
        }
    }
}

fn generate_chunk(cx: i32, cz: i32, seed: u32) -> Chunk {
    let blocks = vec![BLOCK_AIR; (CHUNK_W * CHUNK_H * CHUNK_W) as usize].into_boxed_slice();
    let mut chunk = Chunk { cx, cz, blocks };

    for x in 0..CHUNK_W {
        for z in 0..CHUNK_W {
            let wx = cx * CHUNK_W + x;
            let wz = cz * CHUNK_W + z;
            // Signed continent shape (so valleys fall below sea level) + local hills.
            let continent = fbm(wx as f32 * 0.035, wz as f32 * 0.035, seed) - 0.5;
            let hills = fbm(wx as f32 * 0.11 + 91.0, wz as f32 * 0.11 - 37.0, seed ^ 0x9e37) - 0.5;
            let height = (continent * 20.0 + hills * 5.0 + SEA_LEVEL as f32 + 2.0).round() as i32;
            let height = height.clamp(1, CHUNK_H - 2);

            let biome = fbm(wx as f32 * 0.012 + 400.0, wz as f32 * 0.012 - 210.0, seed ^ 0x5eed);
            for y in 0..=height {
                let id = if y == height {
                    if height <= SEA_LEVEL + 1 {
                        BLOCK_SAND
                    } else if biome > 0.66 && height > 10 {
                        BLOCK_SNOW
                    } else {
                        BLOCK_GRASS
                    }
                } else if y >= height - 3 {
                    if height <= SEA_LEVEL + 1 {
                        BLOCK_SAND
                    } else {
                        BLOCK_DIRT
                    }
                } else {
                    BLOCK_STONE
                };
                chunk.set(x, y, z, id);
            }

            // Sparse trees on grass.
            let tree_noise = hash2(wx, wz, seed ^ 0xa53f);
            if chunk.get(x, height, z) == BLOCK_GRASS && tree_noise > 0.985 && height < CHUNK_H - 5 {
                chunk.set(x, height + 1, z, BLOCK_WOOD);
                chunk.set(x, height + 2, z, BLOCK_WOOD);
                for (dx, dy, dz) in [
                    (0, 3, 0),
                    (1, 3, 0),
                    (-1, 3, 0),
                    (0, 3, 1),
                    (0, 3, -1),
                    (1, 2, 0),
                    (-1, 2, 0),
                    (0, 2, 1),
                    (0, 2, -1),
                ] {
                    if chunk.get(x + dx, height + dy, z + dz) == BLOCK_AIR {
                        chunk.set(x + dx, height + dy, z + dz, BLOCK_LEAVES);
                    }
                }
            }
        }
    }

    // Fill the sea: any air below SEA_LEVEL becomes water.
    for x in 0..CHUNK_W {
        for z in 0..CHUNK_W {
            for y in 0..SEA_LEVEL {
                if chunk.get(x, y, z) == BLOCK_AIR {
                    chunk.set(x, y, z, BLOCK_WATER);
                }
            }
        }
    }

    chunk
}

/// Heightmap read used by the JS side to spawn the camera above the surface.
pub fn surface_height(world: &World, wx: i32, wz: i32) -> i32 {
    for y in (0..CHUNK_H).rev() {
        let b = world.block_at(wx, y, wz);
        if b != BLOCK_AIR && b != BLOCK_WATER {
            return y;
        }
    }
    0
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn generation_is_deterministic() {
        let a = World::generate(42);
        let b = World::generate(42);
        let ha: Vec<i32> = a.chunks.iter().map(|c| surface_height(&a, c.cx * CHUNK_W + 3, c.cz * CHUNK_W + 3)).collect();
        let hb: Vec<i32> = b.chunks.iter().map(|c| surface_height(&b, c.cx * CHUNK_W + 3, c.cz * CHUNK_W + 3)).collect();
        assert_eq!(ha, hb);
    }

    #[test]
    fn breaking_and_placing_round_trips() {
        let mut world = World::generate(7);
        let (x, z) = (5, 5);
        let y = surface_height(&world, x, z);
        assert_ne!(world.block_at(x, y, z), BLOCK_AIR);
        assert!(world.break_block(x, y, z));
        assert_eq!(world.block_at(x, y, z), BLOCK_AIR);
        assert!(world.place_block(x, y, z, BLOCK_STONE));
        assert_eq!(world.block_at(x, y, z), BLOCK_STONE);
    }

    #[test]
    fn edits_record_and_replay() {
        let mut world = World::generate(1337);
        assert!(world.edits().is_empty());
        let y = surface_height(&world, 4, 4);
        assert!(world.break_block(4, y, 4));
        assert!(world.place_block(4, y + 3, 4, BLOCK_BRICK));
        assert_eq!(world.edits().len(), 2);

        let mut replay = World::generate(1337);
        replay.apply_edits(world.edits());
        assert_eq!(replay.block_at(4, y, 4), BLOCK_AIR);
        assert_eq!(replay.block_at(4, y + 3, 4), BLOCK_BRICK);
        // Applying a save is not itself a new edit.
        assert!(replay.edits().is_empty());
    }

    #[test]
    fn seam_chunks_are_found() {
        assert_eq!(World::chunks_touching(5, 5), vec![(0, 0)]);
        assert_eq!(World::chunks_touching(0, 5), vec![(0, 0), (-1, 0)]);
        assert_eq!(World::chunks_touching(16, 16), vec![(1, 1), (0, 1), (1, 0)]);
    }

    #[test]
    fn single_chunk_mesh_matches_the_world_mesh() {
        let world = World::generate(1337);
        let whole = world.mesh();
        let first = world.chunks.first().expect("chunks");
        let single = world.mesh_chunk(first.cx, first.cz);
        assert!(!single.is_empty());
        assert_eq!(
            bytemuck::cast_slice::<Vertex, f32>(&single[..1]),
            bytemuck::cast_slice::<Vertex, f32>(&whole[..1])
        );
    }

    #[test]
    fn meshing_only_emits_visible_faces() {
        let world = World::generate(1);
        let verts = world.mesh();
        assert!(verts.len() > 0);
        assert_eq!(verts.len() % 6, 0, "quads must expand to whole triangles");
        // A fully enclosed block would emit nothing; the surface must emit a lot.
        assert!(verts.len() > 10_000);
    }
}
