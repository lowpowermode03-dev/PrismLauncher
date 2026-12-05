/**
 * Renderer facade with two interchangeable backends:
 *
 *  1. "wasm"  — the Rust/wgpu crate in `web/renderer` (WebGPU, WGSL shader).
 *     Used automatically when `public/wasm/prism_renderer.js` exists, i.e.
 *     after `npm run wasm:build`.
 *  2. "webgpu" — a dependency-free WebGPU backend written in TS, same world
 *     generator (`world.ts`), same palette, same physics (`player.ts`).
 *
 * Both expose the same tiny API so the React layer never has to care, and both
 * keep one vertex buffer per chunk so breaking a block re-meshes ~9 ms of work
 * instead of the whole 9×9 world.
 */
import { Player, type PlayerInput, type PlayerSnapshot } from "./player";
import { BLOCK_COLORS, World, pickBlockFace, type BlockEdit } from "./world";

export type Backend = "wasm" | "webgpu";

export interface RendererStats {
  backend: Backend;
  fps: number;
  triangles: number;
  camera: [number, number, number];
  target: string;
  drawCalls: number;
  onGround: boolean;
  flying: boolean;
  edits: number;
}

export interface FrameInput {
  dt: number;
  forward: number;
  strafe: number;
  mouseDx: number;
  mouseDy: number;
  jump: boolean;
  sneak: boolean;
  fly: boolean;
  sprint: boolean;
}

export interface RendererHandle {
  backend: Backend;
  frame(input: FrameInput): void;
  breakBlock(): boolean;
  placeBlock(id: number): boolean;
  stats(): RendererStats;
  resize(width: number, height: number): void;
  dispose(): void;
  /** Player state for saving / HUD. */
  player(): PlayerSnapshot;
  restorePlayer(snapshot: Partial<PlayerSnapshot>): void;
  respawn(): void;
  /** Saved block edits, so a build survives a reload. */
  edits(): BlockEdit[];
  /** PNG data URL of the current frame, or null if the backend can't. */
  screenshot(): string | null;
}

const FOV = (70 * Math.PI) / 180;
const NEAR = 0.1;
const FAR = 512;
const SKY: [number, number, number] = [0.55, 0.72, 0.92];

/* -------------------------------------------------------------------------- */
/* Camera + matrices (column-major, WebGPU clip space z in 0..1)               */
/* -------------------------------------------------------------------------- */

function forwardOf(yaw: number, pitch: number): [number, number, number] {
  return [
    -Math.sin(yaw) * Math.cos(pitch),
    Math.sin(pitch),
    -Math.cos(yaw) * Math.cos(pitch),
  ];
}

function perspective(fovY: number, aspect: number): Float32Array {
  const f = 1 / Math.tan(fovY / 2);
  const nf = 1 / (NEAR - FAR);
  const m = new Float32Array(16);
  m[0] = f / aspect;
  m[5] = f;
  m[10] = FAR * nf;
  m[11] = -1;
  m[14] = FAR * NEAR * nf;
  return m;
}

const sub = (a: number[], b: number[]) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: number[], b: number[]) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const norm = (a: number[]) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

function lookAt(eye: number[], target: number[], up: number[]): Float32Array {
  const z = norm(sub(eye, target));
  const x = norm(cross(up, z));
  const y = cross(z, x);
  return new Float32Array([
    x[0], y[0], z[0], 0,
    x[1], y[1], z[1], 0,
    x[2], y[2], z[2], 0,
    -dot(x, eye), -dot(y, eye), -dot(z, eye), 1,
  ]);
}

/**
 * Camera matrices as WebGPU wants them: column-major, clip-space z in 0..1
 * (`Mat4::perspective_rh`, not the OpenGL -1..1 variant). Exported so the
 * projection can be unit-testable without a GPU.
 */
export function viewProjection(
  pos: [number, number, number],
  yaw: number,
  pitch: number,
  aspect: number,
): Float32Array {
  const fwd = forwardOf(yaw, pitch);
  const proj = perspective(FOV, Math.max(aspect, 0.05));
  const view = lookAt(pos, [pos[0] + fwd[0], pos[1] + fwd[1], pos[2] + fwd[2]], [0, 1, 0]);
  return multiply(proj, view);
}

function multiply(a: Float32Array, b: Float32Array): Float32Array {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] =
        a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/* WebGPU fallback backend                                                     */
/* -------------------------------------------------------------------------- */

const WGSL = /* wgsl */ `
struct Uniforms {
  view_proj: mat4x4<f32>,
  camera: vec4<f32>,
  sun: vec4<f32>,
};
@group(0) @binding(0) var<uniform> u: Uniforms;

struct In {
  @location(0) pos: vec3<f32>,
  @location(1) normal: vec3<f32>,
  @location(2) color: vec3<f32>,
  @location(3) shade: f32,
};
struct Out {
  @builtin(position) clip: vec4<f32>,
  @location(0) normal: vec3<f32>,
  @location(1) color: vec3<f32>,
  @location(2) shade: f32,
  @location(3) depth: f32,
};

@vertex
fn vs(in: In) -> Out {
  var out: Out;
  out.clip = u.view_proj * vec4<f32>(in.pos, 1.0);
  out.normal = in.normal;
  out.color = in.color;
  out.shade = in.shade;
  out.depth = in.pos.y;
  return out;
}

@fragment
fn fs(in: Out) -> @location(0) vec4<f32> {
  let sun = normalize(vec3<f32>(0.35, 0.86, 0.38));
  let diffuse = max(dot(normalize(in.normal), sun), 0.0) * 0.55 + 0.5;
  var rgb = in.color * in.shade * diffuse;
  // Cheap depth fog toward the sky colour so chunk edges dissolve.
  let d = length(in.clip.xyz);
  let fog = clamp((d - 42.0) / 38.0, 0.0, 0.85);
  rgb = mix(rgb, vec3<f32>(0.55, 0.72, 0.92), fog);
  return vec4<f32>(rgb, 1.0);
}
`;

const FLOATS_PER_VERTEX = 10;

class WebGpuBackend implements RendererHandle {
  readonly backend = "webgpu" as const;
  private device!: GPUDevice;
  private context!: GPUCanvasContext;
  private pipeline!: GPURenderPipeline;
  private uniformBuffer!: GPUBuffer;
  private bindGroup!: GPUBindGroup;
  private chunks = new Map<string, { buffer: GPUBuffer | null; count: number }>();
  private depth: GPUTexture | null = null;
  private avatar: Player;
  private world: World;
  private frames = 0;
  private fpsAt = 0;
  private fps = 0;

  private constructor(private canvas: HTMLCanvasElement, private seed: number, edits: BlockEdit[] = []) {
    this.world = new World(seed);
    this.world.applyEdits(edits);
    this.avatar = new Player();
    this.avatar.teleportToSurface(this.world, 8, 8);
  }

  static async create(
    canvas: HTMLCanvasElement,
    seed = 1337,
    edits: BlockEdit[] = [],
  ): Promise<WebGpuBackend> {
    const backend = new WebGpuBackend(canvas, seed, edits);
    await backend.init();
    return backend;
  }

  private async init() {
    if (!navigator.gpu) throw new Error("navigator.gpu missing");
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
    if (!adapter) throw new Error("no WebGPU adapter");
    this.device = await adapter.requestDevice();
    const ctx = this.canvas.getContext("webgpu");
    if (!ctx) throw new Error("canvas.getContext('webgpu') failed");
    this.context = ctx;

    const format = navigator.gpu.getPreferredCanvasFormat();
    this.context.configure({ device: this.device, format, alphaMode: "opaque" });

    const module = this.device.createShaderModule({ code: WGSL });
    this.uniformBuffer = this.device.createBuffer({
      size: 96,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    const layout = this.device.createBindGroupLayout({
      entries: [
        {
          binding: 0,
          visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
          buffer: { type: "uniform" },
        },
      ],
    });
    this.bindGroup = this.device.createBindGroup({
      layout,
      entries: [{ binding: 0, resource: { buffer: this.uniformBuffer } }],
    });

    this.pipeline = this.device.createRenderPipeline({
      layout: this.device.createPipelineLayout({ bindGroupLayouts: [layout] }),
      vertex: {
        module,
        entryPoint: "vs",
        buffers: [
          {
            arrayStride: FLOATS_PER_VERTEX * 4,
            attributes: [
              { shaderLocation: 0, offset: 0, format: "float32x3" },
              { shaderLocation: 1, offset: 12, format: "float32x3" },
              { shaderLocation: 2, offset: 24, format: "float32x3" },
              { shaderLocation: 3, offset: 36, format: "float32" },
            ],
          },
        ],
      },
      fragment: {
        module,
        entryPoint: "fs",
        targets: [{ format }],
      },
      primitive: { topology: "triangle-list", cullMode: "back", frontFace: "ccw" },
      depthStencil: {
        format: "depth24plus",
        depthWriteEnabled: true,
        depthCompare: "less",
      },
    });

    this.uploadAll();
    this.resize(this.canvas.width, this.canvas.height);
  }

  private uploadChunk(cx: number, cz: number) {
    const key = `${cx},${cz}`;
    const mesh = this.world.meshChunkAt(cx, cz);
    const existing = this.chunks.get(key);
    const count = mesh.length / FLOATS_PER_VERTEX;
    if (count === 0) {
      existing?.buffer?.destroy();
      this.chunks.set(key, { buffer: null, count: 0 });
      return;
    }
    const needed = Math.max(mesh.byteLength, 4);
    let buffer = existing?.buffer ?? null;
    if (!buffer || buffer.size < needed) {
      buffer?.destroy();
      buffer = this.device.createBuffer({
        size: needed + 4096,
        usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
      });
    }
    this.device.queue.writeBuffer(buffer, 0, mesh.buffer as ArrayBuffer, mesh.byteOffset, mesh.byteLength);
    this.chunks.set(key, { buffer, count });
  }

  private uploadAll() {
    for (const chunk of this.world.chunks) this.uploadChunk(chunk.cx, chunk.cz);
  }

  /** Re-mesh the chunks a block at (wx, wz) belongs to, plus seams. */
  private remeshAround(wx: number, wz: number) {
    for (const { cx, cz } of this.world.chunksTouching(wx, wz)) {
      if (this.world.chunk(cx, cz)) this.uploadChunk(cx, cz);
    }
  }

  resize(width: number, height: number) {
    if (width === 0 || height === 0) return;
    this.canvas.width = width;
    this.canvas.height = height;
    this.depth?.destroy();
    this.depth = this.device.createTexture({
      size: [width, height],
      format: "depth24plus",
      usage: GPUTextureUsage.RENDER_ATTACHMENT,
    });
  }

  frame(input: FrameInput) {
    if (input.mouseDx || input.mouseDy) this.avatar.look(input.mouseDx, input.mouseDy);

    const physics: PlayerInput = {
      forward: input.forward,
      strafe: input.strafe,
      jump: input.jump,
      sneak: input.sneak,
      fly: input.fly,
      sprint: input.sprint,
      dt: input.dt,
    };
    this.avatar.update(this.world, physics);

    const eye = this.avatar.eye();
    const vp = viewProjection(
      eye,
      this.avatar.yaw,
      this.avatar.pitch,
      this.canvas.width / Math.max(1, this.canvas.height),
    );

    const uniforms = new Float32Array(24);
    uniforms.set(vp, 0);
    uniforms.set([...eye, 1], 16);
    uniforms.set([0.35, 0.86, 0.38, 0.35], 20);
    this.device.queue.writeBuffer(
      this.uniformBuffer,
      0,
      uniforms.buffer as ArrayBuffer,
      uniforms.byteOffset,
      uniforms.byteLength,
    );

    const encoder = this.device.createCommandEncoder();
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: this.context.getCurrentTexture().createView(),
          clearValue: { r: SKY[0], g: SKY[1], b: SKY[2], a: 1 },
          loadOp: "clear",
          storeOp: "store",
        },
      ],
      depthStencilAttachment: this.depth
        ? {
            view: this.depth.createView(),
            depthClearValue: 1,
            depthLoadOp: "clear",
            depthStoreOp: "store",
          }
        : undefined,
    });
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, this.bindGroup);
    for (const { buffer, count } of this.chunks.values()) {
      if (!buffer || count === 0) continue;
      pass.setVertexBuffer(0, buffer);
      pass.draw(count);
    }
    pass.end();
    this.device.queue.submit([encoder.finish()]);

    this.frames++;
    const now = performance.now();
    if (now - this.fpsAt > 500) {
      this.fps = Math.round((this.frames * 1000) / (now - this.fpsAt));
      this.frames = 0;
      this.fpsAt = now;
    }
  }

  breakBlock(): boolean {
    const hit = pickBlockFace(this.world, this.avatar.eye(), this.avatar.forward(), 6);
    if (!hit) return false;
    if (!this.world.breakBlock(hit.block[0], hit.block[1], hit.block[2])) return false;
    this.remeshAround(hit.block[0], hit.block[2]);
    return true;
  }

  placeBlock(id: number): boolean {
    const hit = pickBlockFace(this.world, this.avatar.eye(), this.avatar.forward(), 6);
    if (!hit) return false;
    const [x, y, z] = [hit.block[0] + hit.normal[0], hit.block[1] + hit.normal[1], hit.block[2] + hit.normal[2]];
    // Never build inside the player.
    const feet = this.avatar.pos;
    const inside =
      x === Math.floor(feet[0]) &&
      z === Math.floor(feet[2]) &&
      (y === Math.floor(feet[1]) || y === Math.floor(feet[1] + 1));
    if (inside) return false;
    if (!this.world.placeBlock(x, y, z, id)) return false;
    this.remeshAround(x, z);
    return true;
  }

  stats(): RendererStats {
    const hit = pickBlockFace(this.world, this.avatar.eye(), this.avatar.forward(), 6);
    const eye = this.avatar.eye();
    let draws = 0;
    let tris = 0;
    let edits = 0;
    for (const { buffer, count } of this.chunks.values()) {
      if (!buffer || count === 0) continue;
      draws++;
      tris += count / 3;
    }
    edits = this.world.editCount;
    return {
      backend: this.backend,
      fps: this.fps,
      triangles: Math.round(tris),
      camera: [...eye] as [number, number, number],
      target: hit ? `block ${hit.block.join(", ")}` : "nothing in reach",
      drawCalls: draws,
      onGround: this.avatar.onGround,
      flying: this.avatar.flying,
      edits,
    };
  }

  player(): PlayerSnapshot {
    return this.avatar.snapshot();
  }

  restorePlayer(snapshot: Partial<PlayerSnapshot>) {
    this.avatar.restore(snapshot);
  }

  respawn() {
    this.avatar.teleportToSurface(this.world, 8, 8);
    this.avatar.yaw = 0;
    this.avatar.pitch = -0.12;
  }

  edits(): BlockEdit[] {
    return this.world.savedEdits();
  }

  screenshot(): string | null {
    try {
      return this.canvas.toDataURL("image/png");
    } catch {
      return null;
    }
  }

  dispose() {
    for (const { buffer } of this.chunks.values()) buffer?.destroy();
    this.chunks.clear();
    this.depth?.destroy();
    this.uniformBuffer.destroy();
  }
}

/* -------------------------------------------------------------------------- */
/* wasm backend adapter                                                        */
/* -------------------------------------------------------------------------- */

interface WasmModule {
  default: () => Promise<void>;
  PrismRenderer: {
    create(canvas: HTMLCanvasElement, seed: number, edits: Int32Array): Promise<WasmInstance>;
  };
}
interface WasmInstance {
  frame(dt: number, keys: Float32Array, mouse: Float32Array): void;
  break_block(): boolean;
  place_block(id: number): boolean;
  resize(w: number, h: number): void;
  triangles(): number;
  camera(): Float32Array;
  /** `[x, y, z, yaw, pitch, onGround, flying]` */
  player(): Float32Array;
  restore_player(values: Float32Array): void;
  respawn(): void;
  /** flat `[x, y, z, blockId, …]` */
  edits(): Int32Array;
  dispose(): void;
}

const flattenEdits = (edits: BlockEdit[]): Int32Array =>
  Int32Array.from(edits.flatMap(([x, y, z, id]) => [x, y, z, id]));

const unflattenEdits = (flat: ArrayLike<number>): BlockEdit[] => {
  const out: BlockEdit[] = [];
  for (let i = 0; i + 3 < flat.length; i += 4) {
    out.push([flat[i], flat[i + 1], flat[i + 2], flat[i + 3]]);
  }
  return out;
};

const playerFromFloats = (values: ArrayLike<number>): PlayerSnapshot => ({
  pos: [values[0] ?? 0, values[1] ?? 0, values[2] ?? 0],
  yaw: values[3] ?? 0,
  pitch: values[4] ?? 0,
  onGround: (values[5] ?? 0) > 0.5,
  flying: (values[6] ?? 0) > 0.5,
});

async function tryWasmBackend(
  canvas: HTMLCanvasElement,
  seed: number,
  edits: BlockEdit[],
): Promise<RendererHandle | null> {
  try {
    // Served from public/wasm after `npm run wasm:build`.
    const url = "/wasm/prism_renderer.js";
    const head = await fetch(url, { method: "HEAD" });
    // Dev servers with SPA fallback answer 200 + text/html for missing files,
    // so the content type decides, not just the status.
    if (!head.ok || !/javascript/i.test(head.headers.get("content-type") ?? "")) return null;
    const mod = (await import(/* @vite-ignore */ url)) as WasmModule;
    await mod.default();
    const instance = await mod.PrismRenderer.create(canvas, seed, flattenEdits(edits));

    return {
      backend: "wasm",
      frame: ({ dt, forward, strafe, jump, sneak, fly, sprint, mouseDx, mouseDy }: FrameInput) =>
        instance.frame(
          dt,
          Float32Array.from([forward, strafe, jump ? 1 : 0, sneak ? 1 : 0, fly ? 1 : 0, sprint ? 1 : 0]),
          Float32Array.from([mouseDx, mouseDy]),
        ),
      breakBlock: () => instance.break_block(),
      placeBlock: (id) => instance.place_block(id),
      resize: (w, h) => instance.resize(w, h),
      stats: () => {
        const cam = instance.camera();
        const snapshot = playerFromFloats(instance.player());
        return {
          backend: "wasm",
          fps: 0,
          triangles: instance.triangles(),
          camera: [cam[0] ?? 0, cam[1] ?? 0, cam[2] ?? 0],
          target: "wgpu mesh",
          drawCalls: 1,
          onGround: snapshot.onGround,
          flying: snapshot.flying,
          edits: instance.edits().length / 4,
        };
      },
      dispose: () => instance.dispose(),
      player: () => playerFromFloats(instance.player()),
      restorePlayer: (snapshot) => {
        const base = playerFromFloats(instance.player());
        const merged = { ...base, ...snapshot };
        instance.restore_player(
          Float32Array.from([
            merged.pos[0],
            merged.pos[1],
            merged.pos[2],
            merged.yaw,
            merged.pitch,
            merged.onGround ? 1 : 0,
            merged.flying ? 1 : 0,
          ]),
        );
      },
      respawn: () => instance.respawn(),
      edits: () => unflattenEdits(instance.edits()),
      // The wasm canvas is owned by wgpu; toDataURL is not reliable there.
      screenshot: () => null,
    };
  } catch {
    return null;
  }
}

/* -------------------------------------------------------------------------- */
/* Public factory                                                              */
/* -------------------------------------------------------------------------- */

export async function createRenderer(
  canvas: HTMLCanvasElement,
  opts: { seed?: number; edits?: BlockEdit[]; prefer?: Backend | "auto" } = {},
): Promise<RendererHandle> {
  const seed = opts.seed ?? 1337;
  const edits = opts.edits ?? [];
  const prefer = opts.prefer ?? "auto";
  if (prefer === "auto" || prefer === "wasm") {
    const wasm = await tryWasmBackend(canvas, seed, edits);
    if (wasm) return wasm;
    if (prefer === "wasm") throw new Error("wasm renderer not built");
  }
  return WebGpuBackend.create(canvas, seed, edits);
}

export function webgpuSupported(): boolean {
  return typeof navigator !== "undefined" && !!navigator.gpu;
}

export { BLOCK_COLORS };
