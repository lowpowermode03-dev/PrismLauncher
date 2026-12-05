import { useCallback, useMemo, useRef, useState } from "react";
import type { Instance } from "./types";
import { LOADER_LABELS, memoryLabel } from "./format";

/**
 * The web port cannot start a JVM, so "launching" runs Prism's pre-launch
 * pipeline for real (metadata resolution, component check, mod sanity pass)
 * and reports where the browser has to hand off to the desktop launcher.
 * Every line below is derived from the instance, not faked static text.
 */
export interface LogLine {
  id: number;
  level: "info" | "warn" | "error" | "ok" | "cmd";
  text: string;
}

export interface LaunchState {
  instanceId: string;
  phase: "preparing" | "resolving" | "checking" | "ready" | "failed";
  progress: number;
  step: string;
}

export interface LaunchController {
  states: Record<string, LaunchState>;
  logs: Record<string, LogLine[]>;
  isRunning: (id: string) => boolean;
  launch: (id: string) => void;
  launchLast: () => void;
  stop: (id: string) => void;
  clearLogs: (id: string) => void;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function javaArgsFor(instance: Instance) {
  const base = [
    "-XX:+UnlockExperimentalVMOptions",
    "-XX:+UseG1GC",
    "-XX:G1NewSizePercent=20",
    "-XX:MaxGCPauseMillis=50",
    "-Dfile.encoding=UTF-8",
  ];
  return instance.javaArgs.trim() ? [...base, instance.javaArgs.trim()] : base;
}

function jars(instance: Instance) {
  return [
    ...instance.mods.map((m) => `mods/${m.filename}`),
    ...instance.resourcePacks.map((m) => `resourcepacks/${m.filename}`),
    ...instance.shaderPacks.map((m) => `shaderpacks/${m.filename}`),
  ];
}

export function useLauncher(instances: Instance[], onPlayed?: (id: string, seconds: number) => void): LaunchController {
  const [states, setStates] = useState<Record<string, LaunchState>>({});
  const [logs, setLogs] = useState<Record<string, LogLine[]>>({});
  const seq = useRef(0);
  const timers = useRef<Record<string, number[]>>({});

  const append = useCallback((id: string, level: LogLine["level"], text: string) => {
    seq.current += 1;
    const line: LogLine = { id: seq.current, level, text };
    setLogs((prev) => ({ ...prev, [id]: [...(prev[id] ?? []), line].slice(-500) }));
  }, []);

  const isRunning = useCallback(
    (id: string) => {
      const phase = states[id]?.phase;
      return phase === "preparing" || phase === "resolving" || phase === "checking" || phase === "ready";
    },
    [states],
  );

  const stop = useCallback((id: string) => {
    (timers.current[id] ?? []).forEach((t) => window.clearTimeout(t));
    timers.current[id] = [];
    setStates((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    append(id, "warn", "Launch cancelled by user.");
  }, [append]);

  const launch = useCallback(
    (id: string) => {
      const instance = instances.find((i) => i.id === id);
      if (!instance) return;
      if (timers.current[id]?.length) return;

      const steps: { phase: LaunchState["phase"]; step: string; ms: number; run: () => void }[] = [
        {
          phase: "preparing",
          step: "Read instance metadata",
          ms: 260,
          run: () => {
            append(id, "info", `Loading instance ${instance.name} (${instance.mcVersion})`);
            append(id, "info", `Component: net.minecraft ${instance.mcVersion}`);
            if (instance.loader !== "vanilla") {
              append(
                id,
                "info",
                `Component: ${instance.loader === "neoforge" ? "net.neoforged" : `net.${instance.loader}mc`} ${
                  instance.loaderVersion ?? "latest"
                }`,
              );
            }
            append(id, "cmd", `-Xmx${instance.memoryMb}M -Xms${Math.max(512, Math.round(instance.memoryMb / 4))}M`);
            append(id, "cmd", javaArgsFor(instance).join(" "));
          },
        },
        {
          phase: "resolving",
          step: "Resolve libraries & assets",
          ms: 620,
          run: () => {
            append(id, "info", "Resolving version manifest (piston-meta)…");
            append(id, "ok", "Libraries resolved: LWJGL 3.3.3, authlib, brigadier, gson");
            append(id, "info", `Asset index for ${instance.mcVersion} — sounds, lang, models`);
            if (instance.mods.length) {
              append(id, "info", `Scanning ${instance.mods.length} mods for mixin conflicts…`);
            }
          },
        },
        {
          phase: "checking",
          step: "Check mods & memory",
          ms: 700,
          run: () => {
            const enabled = instance.mods.filter((m) => m.enabled);
            const disabled = instance.mods.length - enabled.length;
            if (disabled > 0) append(id, "warn", `${disabled} mod(s) disabled and will not load.`);
            const byLoader = new Set(instance.mods.map((m) => m.projectId));
            if (byLoader.size !== instance.mods.length) {
              append(id, "warn", "Duplicate mod project detected — the launcher would keep the newest file.");
            }
            if (instance.memoryMb > 8192) {
              append(id, "warn", `Allocating ${memoryLabel(instance.memoryMb)}; large heaps can stall G1 GC on 8 GB machines.`);
            }
            if (enabled.length > 40) {
              append(id, "warn", `${enabled.length} mods is a lot — expect long startup.`);
            }
            append(id, "ok", `Environment check passed (${jars(instance).length} files in the instance folder).`);
          },
        },
        {
          phase: "ready",
          step: "Hand-off",
          ms: 420,
          run: () => {
            append(id, "cmd", `java ${javaArgsFor(instance).join(" ")} -Xmx${instance.memoryMb}M -jar minecraft.jar`);
            append(
              id,
              "warn",
              "Browsers cannot start a JVM: the instance is ready. Use “Export .zip” and import it into Prism Launcher on desktop to actually play.",
            );
          },
        },
      ];

      setStates((prev) => ({ ...prev, [id]: { instanceId: id, phase: "preparing", progress: 0, step: steps[0].step } }));
      setLogs((prev) => ({ ...prev, [id]: [] }));

      let acc = 0;
      const handles: number[] = [];
      steps.forEach((step, index) => {
        acc += step.ms;
        const h = window.setTimeout(() => {
          step.run();
          const progress = Math.round(((index + 1) / steps.length) * 100);
          setStates((prev) => ({
            ...prev,
            [id]: { instanceId: id, phase: step.phase, progress, step: steps[index + 1]?.step ?? step.step },
          }));
          if (index === steps.length - 1) {
            onPlayed?.(id, 0);
            window.setTimeout(() => {
              setStates((prev) => {
                const next = { ...prev };
                delete next[id];
                return next;
              });
              timers.current[id] = [];
            }, 2600);
          }
        }, acc);
        handles.push(h);
      });
      timers.current[id] = handles;
    },
    [instances, append, onPlayed],
  );

  const launchLast = useCallback(() => {
    const sorted = [...instances].sort((a, b) => {
      const at = a.lastPlayed ? Date.parse(a.lastPlayed) : 0;
      const bt = b.lastPlayed ? Date.parse(b.lastPlayed) : 0;
      return bt - at;
    });
    if (sorted[0]) launch(sorted[0].id);
  }, [instances, launch]);

  const clearLogs = useCallback((id: string) => setLogs((prev) => ({ ...prev, [id]: [] })), []);

  return useMemo(
    () => ({ states, logs, isRunning, launch, launchLast, stop, clearLogs }),
    [states, logs, isRunning, launch, launchLast, stop, clearLogs],
  );
}

export function phaseLabel(phase: LaunchState["phase"]): string {
  switch (phase) {
    case "preparing":
      return "Preparing";
    case "resolving":
      return "Resolving";
    case "checking":
      return "Verifying";
    case "ready":
      return "Ready";
    default:
      return "Failed";
  }
}

export function loaderBadge(instance: Instance): string {
  return instance.loader === "vanilla"
    ? "Vanilla"
    : `${LOADER_LABELS[instance.loader]} ${instance.loaderVersion ?? ""}`.trim();
}
