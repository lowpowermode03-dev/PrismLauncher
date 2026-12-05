import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../lib/Icons";
import { createRenderer, webgpuSupported, type RendererHandle, type RendererStats } from "../lib/renderer";
import { BLOCK_COLORS, BLOCK_NAMES, GRASS, SNOW, STONE, WOOD, SAND, LEAVES } from "../lib/world";

const HOTBAR = [GRASS, STONE, WOOD, SAND, LEAVES, SNOW];

const KEYS: Record<string, string> = {
  KeyW: "forward",
  ArrowUp: "forward",
  KeyS: "back",
  ArrowDown: "back",
  KeyA: "left",
  ArrowLeft: "left",
  KeyD: "right",
  ArrowRight: "right",
};

export function WorldScreen({ seed = 1337 }: { seed?: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<RendererHandle | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "unsupported" | "error">("loading");
  const [error, setError] = useState<string>("");
  const [stats, setStats] = useState<RendererStats | null>(null);
  const [selected, setSelected] = useState(HOTBAR[0]);
  const [locked, setLocked] = useState(false);
  const [hud, setHud] = useState(true);
  const held = useRef(new Set<string>());
  const mouse = useRef({ dx: 0, dy: 0, wheel: 0 });
  const dragging = useRef(false);

  const supported = useMemo(webgpuSupported, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let disposed = false;
    let raf = 0;
    let last = performance.now();
    let cleanup = () => {};

    if (!supported) {
      setStatus("unsupported");
      return;
    }

    setStatus("loading");
    createRenderer(canvas, { seed })
      .then((renderer) => {
        if (disposed) {
          renderer.dispose();
          return;
        }
        rendererRef.current = renderer;
        setStatus("ready");

        const resize = () => {
          const rect = canvas.getBoundingClientRect();
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          renderer.resize(Math.round(rect.width * dpr), Math.round(rect.height * dpr));
        };
        resize();
        window.addEventListener("resize", resize);

        let frames = 0;
        let statAt = performance.now();
        const loop = (now: number) => {
          const dt = Math.min((now - last) / 1000, 0.1);
          last = now;
          const k = held.current;
          const forward = (k.has("forward") ? 1 : 0) - (k.has("back") ? 1 : 0);
          const strafe = (k.has("right") ? 1 : 0) - (k.has("left") ? 1 : 0);
          const fly = (k.has("up") ? 1 : 0) - (k.has("down") ? 1 : 0);
          renderer.frame({
            dt,
            forward,
            strafe,
            fly,
            sprint: k.has("sprint"),
            mouseDx: mouse.current.dx,
            mouseDy: mouse.current.dy,
          });
          mouse.current.dx = 0;
          mouse.current.dy = 0;

          frames++;
          if (now - statAt > 500) {
            setStats({ ...renderer.stats(), fps: Math.round((frames * 1000) / (now - statAt)) });
            frames = 0;
            statAt = now;
          }
          raf = requestAnimationFrame(loop);
        };
        raf = requestAnimationFrame(loop);

        cleanup = () => {
          window.removeEventListener("resize", resize);
        };
      })
      .catch((err: Error) => {
        if (disposed) return;
        setStatus("error");
        setError(err.message);
      });

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      cleanup();
      rendererRef.current?.dispose();
      rendererRef.current = null;
    };
  }, [seed, supported]);

  // Pointer lock: click the canvas to capture the mouse.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onLockChange = () => setLocked(document.pointerLockElement === canvas);
    const onMove = (e: MouseEvent) => {
      // Pointer lock is the good path; drag-to-look is the fallback for
      // sandboxed iframes where the browser refuses to lock the pointer.
      if (document.pointerLockElement !== canvas && !dragging.current) return;
      mouse.current.dx += e.movementX;
      mouse.current.dy += e.movementY;
    };
    const onDown = () => {
      dragging.current = true;
    };
    const onUp = () => {
      dragging.current = false;
    };
    const onWheel = (e: WheelEvent) => {
      if (document.pointerLockElement !== canvas) return;
      e.preventDefault();
      const i = HOTBAR.indexOf(selected);
      const next = (i + (e.deltaY > 0 ? 1 : -1) + HOTBAR.length) % HOTBAR.length;
      setSelected(HOTBAR[next]);
    };
    document.addEventListener("pointerlockchange", onLockChange);
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
    canvas.addEventListener("mousedown", onDown);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      document.removeEventListener("pointerlockchange", onLockChange);
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
      canvas.removeEventListener("mousedown", onDown);
      canvas.removeEventListener("wheel", onWheel);
    };
  }, [selected]);

  // Keyboard + mouse buttons.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === "KeyE" || e.code === "KeyF") return;
      const action = KEYS[e.code];
      if (action) held.current.add(action);
      if (e.code === "Space") {
        e.preventDefault();
        held.current.add("up");
      }
      if (e.code === "ShiftLeft" || e.code === "ShiftRight") held.current.add("sprint");
      if (e.code === "ControlLeft") held.current.add("down");
      if (e.code === "KeyH") setHud((v) => !v);
      if (/^Digit[1-6]$/.test(e.code)) setSelected(HOTBAR[Number(e.code.slice(5)) - 1]);
      if (e.code === "KeyQ" || e.code === "Escape") {
        document.exitPointerLock?.();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const action = KEYS[e.code];
      if (action) held.current.delete(action);
      if (e.code === "Space") held.current.delete("up");
      if (e.code === "ShiftLeft" || e.code === "ShiftRight") held.current.delete("sprint");
      if (e.code === "ControlLeft") held.current.delete("down");
    };
    const onClick = (e: MouseEvent) => {
      if (document.pointerLockElement !== canvasRef.current) return;
      // Only act once the pointer is captured, so the "click to play" click
      // does not also punch a hole in the ground.
      if (e.button === 0) rendererRef.current?.breakBlock();
      if (e.button === 2) rendererRef.current?.placeBlock(selected);
    };
    const onContext = (e: Event) => e.preventDefault();
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("mousedown", onClick);
    window.addEventListener("contextmenu", onContext);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("mousedown", onClick);
      window.removeEventListener("contextmenu", onContext);
    };
  }, [selected]);

  const enter = useCallback(() => {
    canvasRef.current?.requestPointerLock?.();
  }, []);

  return (
    <div className="content-inner" data-wide="true" style={{ paddingBottom: 8 }}>
      <div className="hstack" style={{ marginBottom: 12, flexWrap: "wrap", gap: 10 }}>
        <div>
          <h2 style={{ fontSize: 19, fontWeight: 720, letterSpacing: "-0.02em" }}>World preview</h2>
          <p className="small muted" style={{ marginTop: 2 }}>
            Rust + wgpu world renderer over WebGPU · seed {seed}
          </p>
        </div>
        <div className="grow" />
        <span className="badge" data-tone={status === "ready" ? "ok" : status === "loading" ? "info" : "warn"}>
          <span className="dot" />
          {status === "ready" ? (stats?.backend === "wasm" ? "Rust / wgpu" : "TS / WebGPU") : status}
        </span>
        <button className="btn" data-size="sm" onClick={() => setHud((v) => !v)}>
          <Icon name="monitor" size={13} />
          {hud ? "Hide HUD" : "Show HUD"}
        </button>
      </div>

      <div
        className="panel"
        style={{
          position: "relative",
          overflow: "hidden",
          borderRadius: "var(--radius-xl)",
          borderColor: "var(--border-strong)",
          background: "#0f1016",
        }}
      >
        <canvas
          ref={canvasRef}
          onClick={enter}
          style={{ display: "block", width: "100%", height: "min(62vh, 620px)", outline: "none", cursor: locked ? "none" : "pointer" }}
          tabIndex={0}
          aria-label="World preview canvas"
        />

        {status === "ready" && !locked && (
          <div
            style={{
              position: "absolute",
              inset: 0,
              display: "grid",
              placeItems: "center",
              background: "linear-gradient(rgb(10 12 20 / 0.15), rgb(10 12 20 / 0.55))",
              pointerEvents: "none",
            }}
          >
            <div
              className="panel"
              style={{ padding: "14px 18px", textAlign: "center", background: "color-mix(in srgb, var(--surface) 88%, transparent)", backdropFilter: "blur(8px)" }}
            >
              <div style={{ fontSize: 13.5, fontWeight: 680 }}>Click to look around</div>
              <div className="small muted" style={{ marginTop: 4 }}>
                WASD move · Space/Ctrl fly · Shift sprint · LMB break · RMB place · 1–6 / wheel block · Esc release
              </div>
              <div className="small muted" style={{ marginTop: 2, opacity: 0.7 }}>
                No pointer lock here? Drag to look instead.
              </div>
            </div>
          </div>
        )}

        {status === "ready" && locked && (
          <div
            aria-hidden
            style={{
              position: "absolute",
              left: "50%",
              top: "50%",
              width: 16,
              height: 16,
              marginLeft: -8,
              marginTop: -8,
              pointerEvents: "none",
            }}
          >
            <div style={{ position: "absolute", left: 7, top: 0, width: 2, height: 16, background: "#fff", opacity: 0.75 }} />
            <div style={{ position: "absolute", top: 7, left: 0, height: 2, width: 16, background: "#fff", opacity: 0.75 }} />
          </div>
        )}

        {status === "ready" && hud && (
          <>
            <div
              className="mono"
              style={{ position: "absolute", left: 12, top: 12, fontSize: 11, lineHeight: 1.7, color: "#d7e3f4", textShadow: "0 1px 2px #000" }}
            >
              <div>
                {stats?.backend === "wasm" ? "rust/wgpu" : "ts/webgpu"} · {stats?.fps ?? 0} fps
              </div>
              <div>{stats?.triangles.toLocaleString() ?? 0} tris · {stats?.drawCalls ?? 0} draw</div>
              <div>
                xyz {stats ? stats.camera.map((n) => n.toFixed(1)).join(" ") : "—"}
              </div>
              <div style={{ opacity: 0.75 }}>{stats?.blocks}</div>
            </div>
            <div
              style={{
                position: "absolute",
                left: "50%",
                bottom: 12,
                transform: "translateX(-50%)",
                display: "flex",
                gap: 6,
                padding: 6,
                borderRadius: 12,
                background: "rgb(12 14 22 / 0.55)",
                backdropFilter: "blur(6px)",
              }}
            >
              {HOTBAR.map((id, i) => (
                <button
                  key={id}
                  onClick={() => setSelected(id)}
                  title={`${BLOCK_NAMES[id]} (${i + 1})`}
                  aria-label={BLOCK_NAMES[id]}
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 8,
                    border: `2px solid ${selected === id ? "#fff" : "transparent"}`,
                    background: `rgb(${BLOCK_COLORS[id].map((c) => Math.round(c * 255)).join(" ")})`,
                    boxShadow: "0 1px 4px rgb(0 0 0 / 0.4)",
                  }}
                />
              ))}
            </div>
          </>
        )}

        {status === "loading" && (
          <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: "#cdd6ea" }}>
            <div className="vstack" style={{ alignItems: "center", gap: 10 }}>
              <Icon name="refresh" size={22} className="spin" />
              <span className="small">Requesting WebGPU adapter…</span>
            </div>
          </div>
        )}

        {(status === "unsupported" || status === "error") && (
          <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", padding: 24, background: "#0f1016" }}>
            <div style={{ maxWidth: 460, textAlign: "center" }}>
              <Icon name="cpu" size={26} />
              <h3 style={{ fontSize: 15, fontWeight: 680, margin: "10px 0 6px", color: "#e8ecf6" }}>
                {status === "unsupported" ? "WebGPU is not available in this browser" : "Could not create the renderer"}
              </h3>
              <p className="small" style={{ lineHeight: 1.6, color: "#9aa6bd" }}>
                {status === "unsupported"
                  ? "This world preview renders through WebGPU (Rust/wgpu when built, TypeScript fallback otherwise). Try Chrome 113+, Edge 113+, or enable WebGPU in Firefox."
                  : error}
              </p>
              <p className="small" style={{ lineHeight: 1.6, color: "#7f8aa0", marginTop: 10 }}>
                The rest of Prism Web works without it — instance management and exports do not need a GPU.
              </p>
            </div>
          </div>
        )}
      </div>

      <div className="hstack small muted" style={{ marginTop: 10, gap: 8, flexWrap: "wrap" }}>
        <Icon name="info" size={12} />
        <span>
          This is a <b>world preview</b>, not Minecraft: generated terrain, break/place and a first-person camera, no mobs, no
          survival, no network play. The renderer lives in <span className="mono">web/renderer</span> (Rust, wgpu/WebGPU);
          the TypeScript backend mirrors it so the preview runs before the wasm is built.
        </span>
      </div>
    </div>
  );
}
