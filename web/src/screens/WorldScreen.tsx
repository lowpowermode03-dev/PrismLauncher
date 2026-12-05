import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../lib/Icons";
import {
  createRenderer,
  webgpuSupported,
  type RendererHandle,
  type RendererStats,
} from "../lib/renderer";
import {
  BLOCK_COLORS,
  BLOCK_NAMES,
  BUILDABLE,
  GRASS,
  WORLD_SEED,
} from "../lib/world";
import { clearWorldSave, loadWorldSave, savedSeeds, saveWorld } from "../lib/worldSave";

const HOTBAR = BUILDABLE;
const DIGITS = ["Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9", "Digit0"];

export function WorldScreen({ seed: seedProp }: { seed?: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<RendererHandle | null>(null);
  const initialSeed = seedProp ?? WORLD_SEED;
  const [seed, setSeed] = useState(initialSeed);
  const [generation, setGeneration] = useState(0); // bump to rebuild the world
  const [status, setStatus] = useState<"loading" | "ready" | "unsupported" | "error">("loading");
  const [error, setError] = useState<string>("");
  const [stats, setStats] = useState<RendererStats | null>(null);
  const [selected, setSelected] = useState<number>(GRASS);
  const [locked, setLocked] = useState(false);
  const [hud, setHud] = useState(true);
  const [seedInput, setSeedInput] = useState(String(initialSeed));
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [flash, setFlash] = useState<string>("");

  const held = useRef(new Set<string>());
  const mouse = useRef({ dx: 0, dy: 0 });
  const dragging = useRef(false);
  const saveTimer = useRef<number | null>(null);
  const dirty = useRef(false);

  const supported = useMemo(webgpuSupported, []);

  // A deep link (#/world?seed=…) re-targets an already mounted screen.
  useEffect(() => {
    if (seedProp !== undefined && seedProp !== seed) {
      setSeed(seedProp);
      setSeedInput(String(seedProp));
      setGeneration((g) => g + 1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seedProp]);
  const priorSave = useMemo(() => (supported ? loadWorldSave(seed) : null), [seed, supported]);
  const otherSeeds = useMemo(() => (supported ? savedSeeds() : []), [supported, savedAt]);

  const persist = useCallback(() => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    if (saveWorld(seed, renderer.edits(), renderer.player())) {
      setSavedAt(new Date().toISOString());
    }
    dirty.current = false;
  }, [seed]);

  const markDirty = useCallback(() => {
    dirty.current = true;
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(persist, 900);
  }, [persist]);

  const notify = useCallback((message: string) => {
    setFlash(message);
    window.setTimeout(() => setFlash(""), 1600);
  }, []);

  /* ------------------------------------------------------------------ setup */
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
    createRenderer(canvas, { seed, edits: priorSave?.edits ?? [] })
      .then((renderer) => {
        if (disposed) {
          renderer.dispose();
          return;
        }
        rendererRef.current = renderer;
        if (priorSave?.player) renderer.restorePlayer(priorSave.player);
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
          const dt = (now - last) / 1000;
          last = now;
          const k = held.current;
          renderer.frame({
            dt,
            forward: (k.has("forward") ? 1 : 0) - (k.has("back") ? 1 : 0),
            strafe: (k.has("right") ? 1 : 0) - (k.has("left") ? 1 : 0),
            jump: k.has("jump"),
            sneak: k.has("sneak"),
            fly: k.has("fly"),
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
            if (dirty.current) persist();
          }
          raf = requestAnimationFrame(loop);
        };
        raf = requestAnimationFrame(loop);

        cleanup = () => {
          window.removeEventListener("resize", resize);
          persist();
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
  }, [seed, generation, supported, persist, priorSave]);

  /* ------------------------------------------------------- pointer + wheel */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onLockChange = () => setLocked(document.pointerLockElement === canvas);
    const onMove = (e: MouseEvent) => {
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
      const i = HOTBAR.indexOf(selected as (typeof HOTBAR)[number]);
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

  /* ---------------------------------------------------------------- input */
  useEffect(() => {
    const movement: Record<string, string> = {
      KeyW: "forward",
      ArrowUp: "forward",
      KeyS: "back",
      ArrowDown: "back",
      KeyA: "left",
      ArrowLeft: "left",
      KeyD: "right",
      ArrowRight: "right",
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const action = movement[e.code];
      if (action) held.current.add(action);
      if (e.code === "Space") {
        e.preventDefault();
        held.current.add("jump");
      }
      if (e.code === "ShiftLeft" || e.code === "ShiftRight") held.current.add("sprint");
      if (e.code === "ControlLeft" || e.code === "KeyC") held.current.add("sneak");
      if (e.code === "KeyF") {
        held.current.has("fly") ? held.current.delete("fly") : held.current.add("fly");
      }
      if (e.code === "KeyH") setHud((v) => !v);
      if (e.code === "KeyR") {
        rendererRef.current?.respawn();
        notify("Respawned at spawn");
      }
      const digit = DIGITS.indexOf(e.code);
      if (digit >= 0) setSelected(HOTBAR[digit]);
      if (e.code === "Escape") document.exitPointerLock?.();
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const action = movement[e.code];
      if (action) held.current.delete(action);
      if (e.code === "Space") held.current.delete("jump");
      if (e.code === "ShiftLeft" || e.code === "ShiftRight") held.current.delete("sprint");
      if (e.code === "ControlLeft" || e.code === "KeyC") held.current.delete("sneak");
    };
    const onClick = (e: MouseEvent) => {
      if (document.pointerLockElement !== canvasRef.current) return;
      const renderer = rendererRef.current;
      if (!renderer) return;
      if (e.button === 0) {
        if (renderer.breakBlock()) {
          markDirty();
          notify("Block broken");
        }
      }
      if (e.button === 2) {
        if (renderer.placeBlock(selected)) {
          markDirty();
          notify(`Placed ${BLOCK_NAMES[selected]}`);
        } else {
          notify("No space to build there");
        }
      }
    };
    const onContext = (e: Event) => {
      if (document.pointerLockElement === canvasRef.current) e.preventDefault();
    };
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
  }, [selected, markDirty, notify]);

  /* ------------------------------------------------------------- lifecycle */
  useEffect(() => {
    const onHide = () => {
      if (dirty.current) persist();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onHide);
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
    };
  }, [persist]);

  const enter = useCallback(() => {
    canvasRef.current?.requestPointerLock?.();
  }, []);

  const regenerate = (next: number) => {
    if (!Number.isFinite(next)) return;
    rendererRef.current?.dispose();
    rendererRef.current = null;
    setSeed(next);
    setSeedInput(String(next));
    setGeneration((g) => g + 1);
    setSavedAt(null);
  };

  const resetWorld = () => {
    clearWorldSave(seed);
    setSavedAt(null);
    regenerate(seed);
    notify("World reset to the seed");
  };

  const screenshot = () => {
    const url = rendererRef.current?.screenshot?.();
    if (!url) {
      notify("This backend can't capture a screenshot");
      return;
    }
    const a = document.createElement("a");
    a.href = url;
    a.download = `prism-world-${seed}-${Date.now()}.png`;
    a.click();
    notify("Screenshot saved");
  };

  const target = stats?.target ?? "—";

  return (
    <div className="content-inner" data-wide="true" style={{ paddingBottom: 8 }}>
      <div className="hstack" style={{ marginBottom: 12, flexWrap: "wrap", gap: 10 }}>
        <div>
          <h2 style={{ fontSize: 19, fontWeight: 720, letterSpacing: "-0.02em" }}>World preview</h2>
          <p className="small muted" style={{ marginTop: 2 }}>
            Rust + wgpu renderer over WebGPU · seed {seed}
            {savedAt ? ` · saved ${new Date(savedAt).toLocaleTimeString()}` : ""}
          </p>
        </div>
        <div className="grow" />
        <span className="badge" data-tone={status === "ready" ? "ok" : status === "loading" ? "info" : "warn"}>
          <span className="dot" />
          {status === "ready" ? (stats?.backend === "wasm" ? "Rust / wgpu" : "TS / WebGPU") : status}
        </span>
        <button className="btn" data-size="sm" onClick={screenshot} disabled={status !== "ready"}>
          <Icon name="monitor" size={13} />
          Screenshot
        </button>
        <button className="btn" data-size="sm" onClick={resetWorld} disabled={status !== "ready"}>
          <Icon name="refresh" size={13} />
          Reset world
        </button>
        <button className="btn" data-size="sm" onClick={() => setHud((v) => !v)}>
          <Icon name="info" size={13} />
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
          style={{
            display: "block",
            width: "100%",
            height: "min(62vh, 620px)",
            outline: "none",
            cursor: locked ? "none" : "pointer",
          }}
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
              style={{
                padding: "14px 18px",
                textAlign: "center",
                background: "color-mix(in srgb, var(--surface) 88%, transparent)",
                backdropFilter: "blur(8px)",
              }}
            >
              <div style={{ fontSize: 13.5, fontWeight: 680 }}>Click to look around</div>
              <div className="small muted" style={{ marginTop: 4 }}>
                WASD walk · Space jump · Shift sprint · Ctrl sneak · F fly · LMB break · RMB place ·
                1–0 or wheel block · R respawn · H HUD · Esc release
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
              style={{
                position: "absolute",
                left: 12,
                top: 12,
                fontSize: 11,
                lineHeight: 1.7,
                color: "#d7e3f4",
                textShadow: "0 1px 2px #000",
              }}
            >
              <div>
                {stats?.backend === "wasm" ? "rust/wgpu" : "ts/webgpu"} · {stats?.fps ?? 0} fps
              </div>
              <div>
                {stats?.triangles.toLocaleString() ?? 0} tris · {stats?.drawCalls ?? 0} chunks drawn
              </div>
              <div>xyz {stats ? stats.camera.map((n) => n.toFixed(1)).join(" ") : "—"}</div>
              <div style={{ opacity: 0.8 }}>
                {stats?.flying ? "flying" : stats?.onGround ? "on ground" : "falling"} · {target}
              </div>
              <div style={{ opacity: 0.6 }}>{stats?.edits ?? 0} blocks changed</div>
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
                  title={`${BLOCK_NAMES[id]} (${i === 9 ? 0 : i + 1})`}
                  aria-label={BLOCK_NAMES[id]}
                  aria-pressed={selected === id}
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 8,
                    border: `2px solid ${selected === id ? "#fff" : "transparent"}`,
                    background: `rgb(${BLOCK_COLORS[id].map((c) => Math.round(c * 255)).join(" ")})`,
                    boxShadow: "0 1px 4px rgb(0 0 0 / 0.4)",
                  }}
                />
              ))}
            </div>

            {flash && (
              <div
                className="small"
                style={{
                  position: "absolute",
                  right: 12,
                  top: 12,
                  padding: "5px 10px",
                  borderRadius: 8,
                  background: "rgb(12 14 22 / 0.7)",
                  color: "#e6ecf8",
                }}
              >
                {flash}
              </div>
            )}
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

      <div className="hstack" style={{ marginTop: 10, gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <input
          className="input"
          style={{ maxWidth: 150 }}
          value={seedInput}
          onChange={(e) => setSeedInput(e.target.value.replace(/[^0-9-]/g, ""))}
          aria-label="World seed"
          inputMode="numeric"
        />
        <button className="btn" data-size="sm" onClick={() => regenerate(Number(seedInput))}>
          <Icon name="refresh" size={13} />
          Load seed
        </button>
        {otherSeeds.length > 0 && (
          <label className="hstack small muted" style={{ gap: 6 }}>
            Saved worlds
            <select
              className="input"
              style={{ maxWidth: 190 }}
              value={otherSeeds.some((s) => s.seed === seed) ? seed : ""}
              onChange={(e) => e.target.value && regenerate(Number(e.target.value))}
              aria-label="Saved worlds"
            >
              <option value="">Choose…</option>
              {otherSeeds.map((s) => (
                <option key={s.seed} value={s.seed}>
                  seed {s.seed} · {s.blocks} blocks
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="grow" />
        <span className="small muted" style={{ maxWidth: 620 }}>
          <Icon name="info" size={12} /> A <b>world preview</b>, not Minecraft: generated terrain, walking, jumping,
          breaking and placing, saved locally per seed. No mobs, survival or network play — and it cannot load
          instance mods, which are JVM bytecode. The renderer lives in <span className="mono">web/renderer</span>{" "}
          (Rust, wgpu/WebGPU); the TypeScript backend mirrors it so the preview runs before the wasm is built.
        </span>
      </div>
    </div>
  );
}
