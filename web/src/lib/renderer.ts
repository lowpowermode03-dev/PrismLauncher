/**
 * Renderer facade with two interchangeable backends:
 *
 *  1. "wasm"  — the Rust/wgpu crate in `web/renderer` (WebGPU, WGSL shader).
 *     Used automatically when `public/wasm/prism_renderer.js` exists, i.e.
 *     after `npm run wasm:build` + `npm run wasm:copy`.
 *  2. "webgpu" — a dependency-free WebGPU fallback written in TS, same world
 *     generator (`world.ts`), same palette and face shading. Runs when the
 *     wasm bundle is absent but the browser has `navigator.gpu`.
 *
 * If neither is available the caller shows a "WebGPU unavailable" panel —
 * there is deliberately no canvas2d/fake fallback: the panel is honest about
 * it instead of pretending to render.
 */
import { BLOCK_COLORS, World, pickBlock } from "./world";

export type Backend = "wasm" | "webgpu";

export interface RendererStats {
  backend: Backend;
  fps: number;
  triangles: number;
  camera: [number, number, number];
  blocks: string;
  drawCalls: number;
}

export interface FrameInput {
  dt: number;
  forward: number;
  strafe: number;
  mouseDx: number;
  mouseDy: number;
  fly: number;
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
}

const FOV = (70 * Math.PI) / 180;
const NEAR = 0.1;
const FAR = 512;
const SKY: [number, number, number] = [0.55, 0.72, 0.92];

/* -------------------------------------------------------------------------- */
/* Camera + matrices (column-major, WebGPU clip space z in 0..1)               */
/* -------------------------------------------------------------------------- */

interface Camera {
  pos: [number, number, number];
  yaw: number;
  pitch: number;
}

function forwardOf(cam: Camera): [number, number, number] {
  return [
    -Math.sin(cam.yaw) * Math.cos(cam.pitch),
    Math.sin(cam.pitch),
    -Math.cos(cam.yaw) * Math.cos(cam.pitch),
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
  const fwd = forwardOf({ pos, yaw, pitch });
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
  private vertexBuffer: GPUBuffer | null = null;
  private vertexCount = 0;
  private depth: GPUTexture | null = null;
  private camera: Camera = { pos: [8, 18, 8], yaw: 0, pitch: -0.18 };
  private world: World;
  private frames = 0;
  private fpsAt = 0;
  private fps = 0;

  private constructor(private canvas: HTMLCanvasElement, seed: number) {
    this.world = new World(seed);
    this.camera.pos[1] = this.world.surfaceHeight(8, 8) + 3.2;
  }

  static async create(canvas: HTMLCanvasElement, seed = 1337): Promise<WebGpuBackend> {
    const backend = new WebGpuBackend(canvas, seed);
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

    this.uploadMesh();
    this.resize(this.canvas.width, this.canvas.height);
  }

  private uploadMesh() {
    const mesh = this.world.mesh();
    this.vertexCount = mesh.length / FLOATS_PER_VERTEX;
    this.vertexBuffer?.destroy();
    this.vertexBuffer = this.device.createBuffer({
      size: Math.max(mesh.byteLength, 4),
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    });
    this.device.queue.writeBuffer(this.vertexBuffer, 0, mesh.buffer as ArrayBuffer, mesh.byteOffset, mesh.byteLength);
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
    const cam = this.camera;
    if (input.mouseDx || input.mouseDy) {
      cam.yaw -= input.mouseDx * 0.0022;
      cam.pitch = Math.max(-1.55, Math.min(1.55, cam.pitch - input.mouseDy * 0.0022));
    }
    const speed = (input.sprint ? 11 : 6.2) * Math.min(input.dt, 0.1);
    const fwd = forwardOf(cam);
    const flat = norm([fwd[0], 0, fwd[2]]);
    const right = [-flat[2], 0, flat[0]];
    if (input.forward || input.strafe) {
      cam.pos[0] += (flat[0] * input.forward + right[0] * input.strafe) * speed;
      cam.pos[2] += (flat[2] * input.forward + right[2] * input.strafe) * speed;
    }
    if (input.fly) cam.pos[1] += input.fly * speed;
    const floor = this.world.surfaceHeight(Math.floor(cam.pos[0]), Math.floor(cam.pos[2])) + 1.75;
    if (cam.pos[1] < floor) cam.pos[1] = floor;

    const vp = viewProjection(cam.pos, cam.yaw, cam.pitch, this.canvas.width / Math.max(1, this.canvas.height));

    const uniforms = new Float32Array(24);
    uniforms.set(vp, 0);
    uniforms.set([...cam.pos, 1], 16);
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
    if (this.vertexBuffer && this.vertexCount) {
      pass.setPipeline(this.pipeline);
      pass.setBindGroup(0, this.bindGroup);
      pass.setVertexBuffer(0, this.vertexBuffer);
      pass.draw(this.vertexCount);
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
    const fwd = forwardOf(this.camera);
    const hit = pickBlock(this.world, this.camera.pos, fwd, 6);
    if (!hit) return false;
    if (!this.world.breakBlock(hit[0], hit[1], hit[2])) return false;
    this.uploadMesh();
    return true;
  }

  placeBlock(id: number): boolean {
    const fwd = forwardOf(this.camera);
    const hit = pickBlock(this.world, this.camera.pos, fwd, 6);
    if (!hit) return false;
    // Place on the face the ray entered from.
    const target: [number, number, number] = [hit[0], hit[1] + 1, hit[2]];
    if (!this.world.placeBlock(target[0], target[1], target[2], id)) return false;
    this.uploadMesh();
    return true;
  }

  stats(): RendererStats {
    const hit = pickBlock(this.world, this.camera.pos, forwardOf(this.camera), 6);
    return {
      backend: this.backend,
      fps: this.fps,
      triangles: Math.floor(this.vertexCount / 3),
      camera: [...this.camera.pos] as [number, number, number],
      blocks: hit ? `looking at ${hit.join(", ")}` : "looking at nothing",
      drawCalls: this.vertexCount ? 1 : 0,
    };
  }

  dispose() {
    this.vertexBuffer?.destroy();
    this.depth?.destroy();
    this.uniformBuffer.destroy();
  }
}

/* -------------------------------------------------------------------------- */
/* wasm backend adapter                                                        */
/* -------------------------------------------------------------------------- */

interface WasmModule {
  default: () => Promise<void>;
  PrismRenderer: { create(canvas: HTMLCanvasElement, seed: number): Promise<WasmInstance> };
}
interface WasmInstance {
  frame(dt: number, keys: Float32Array, mouse: Float32Array): void;
  break_block(): boolean;
  place_block(id: number): boolean;
  resize(w: number, h: number): void;
  triangles(): number;
  camera(): Float32Array;
  dispose(): void;
}

async function tryWasmBackend(canvas: HTMLCanvasElement, seed: number): Promise<RendererHandle | null> {
  try {
    // Served from public/wasm after `npm run wasm:build && npm run wasm:copy`.
    const url = "/wasm/prism_renderer.js";
    const head = await fetch(url, { method: "HEAD" });
    // Dev servers with SPA fallback answer 200 + text/html for missing files,
    // so the content type decides, not just the status.
    if (!head.ok || !/javascript/i.test(head.headers.get("content-type") ?? "")) return null;
    const mod = (await import(/* @vite-ignore */ url)) as WasmModule;
    await mod.default();
    const instance = await mod.PrismRenderer.create(canvas, seed);
    return {
      backend: "wasm",
      frame: ({ dt, forward, strafe, mouseDx, mouseDy }) =>
        instance.frame(dt, Float32Array.from([forward, strafe]), Float32Array.from([mouseDx, mouseDy])),
      breakBlock: () => instance.break_block(),
      placeBlock: (id) => instance.place_block(id),
      resize: (w, h) => instance.resize(w, h),
      stats: () => {
        const cam = instance.camera();
        return {
          backend: "wasm",
          fps: 0,
          triangles: instance.triangles(),
          camera: [cam[0] ?? 0, cam[1] ?? 0, cam[2] ?? 0],
          blocks: "wgpu mesh",
          drawCalls: 1,
        };
      },
      dispose: () => instance.dispose(),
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
  opts: { seed?: number; prefer?: Backend | "auto" } = {},
): Promise<RendererHandle> {
  const seed = opts.seed ?? 1337;
  const prefer = opts.prefer ?? "auto";
  if (prefer === "auto" || prefer === "wasm") {
    const wasm = await tryWasmBackend(canvas, seed);
    if (wasm) return wasm;
    if (prefer === "wasm") throw new Error("wasm renderer not built");
  }
  return WebGpuBackend.create(canvas, seed);
}

export function webgpuSupported(): boolean {
  return typeof navigator !== "undefined" && !!navigator.gpu;
}

export { BLOCK_COLORS };
