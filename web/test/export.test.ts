/**
 * The export path is the bridge to the desktop launcher, so it gets its own
 * round-trip test: instance → zip → parsed files.
 */
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { instanceToZip, offlineUuid } from "../src/lib/exporter";
import type { Instance } from "../src/lib/types";

const instance: Instance = {
  id: "inst-test",
  name: "Export Test Pack",
  group: "Testing",
  mcVersion: "1.21.8",
  loader: "neoforge",
  loaderVersion: "21.8.32",
  icon: "star",
  accent: "#8a6ee8",
  createdAt: new Date("2026-01-01").toISOString(),
  lastPlayed: null,
  playTimeSeconds: 0,
  memoryMb: 6144,
  javaArgs: "-XX:+UseZGC",
  notes: "line one\nline two",
  mods: [
    {
      id: "r1",
      projectId: "AANobbMI",
      title: "Sodium",
      versionNumber: "0.6.13",
      filename: "sodium-0.6.13.jar",
      size: 1_500_000,
      enabled: true,
      installedAt: new Date("2026-01-02").toISOString(),
      kind: "mod",
      downloadUrl: "https://cdn.modrinth.com/data/AANobbMI/versions/x/sodium.jar",
    },
  ],
  resourcePacks: [],
  shaderPacks: [
    {
      id: "r2",
      projectId: "sh-bsl",
      title: "BSL Shaders",
      versionNumber: "8.5.1",
      filename: "bsl-8.5.1.zip",
      size: 2_600_000,
      enabled: false,
      installedAt: new Date("2026-01-03").toISOString(),
      kind: "shader",
    },
  ],
};

describe("Prism-compatible export", () => {
  it("writes instance.cfg, mmc-pack.json and content manifests", async () => {
    const zip = instanceToZip(instance);
    const files = Object.keys(zip.files);

    expect(files).toContain("instance.cfg");
    expect(files).toContain("mmc-pack.json");
    expect(files).toContain("mods/sodium-0.6.13.jar.manifest.json");
    expect(files).toContain("shaderpacks/bsl-8.5.1.zip.manifest.json");
    expect(files).toContain("README.prism-web.txt");

    const cfg = await zip.file("instance.cfg")!.async("string");
    expect(cfg).toContain("name=Export Test Pack");
    expect(cfg).toContain("MaxMemAlloc=6144");
    expect(cfg).toContain("JvmArgs=-XX:+UseZGC");
    expect(cfg).toContain("group=Testing");
    expect(cfg).toContain("notes=line one\\nline two");

    const pack = JSON.parse(await zip.file("mmc-pack.json")!.async("string"));
    expect(pack.components).toEqual([
      { cached: { version: "1.21.8" }, important: true, uid: "net.minecraft", version: "1.21.8" },
      { cached: { version: "21.8.32" }, important: true, uid: "net.neoforged", version: "21.8.32" },
    ]);

    const manifest = JSON.parse(await zip.file("mods/sodium-0.6.13.jar.manifest.json")!.async("string"));
    expect(manifest.modrinthProject).toBe("AANobbMI");
    expect(manifest.downloadUrl).toContain("cdn.modrinth.com");
  });

  it("round-trips through a real zip archive", async () => {
    const blob = await instanceToZip(instance).generateAsync({ type: "uint8array" });
    const reopened = await JSZip.loadAsync(blob);
    const cfg = await reopened.file("instance.cfg")!.async("string");
    expect(cfg).toContain("name=Export Test Pack");
  });

  it("keeps vanilla instances loader-free", () => {
    const zip = instanceToZip({ ...instance, loader: "vanilla", loaderVersion: null });
    return zip
      .file("mmc-pack.json")!
      .async("string")
      .then((raw) => {
        expect(JSON.parse(raw).components).toHaveLength(1);
      });
  });

  it("derives a stable offline UUID per username", () => {
    expect(offlineUuid("PrismPlayer")).toBe(offlineUuid("PrismPlayer"));
    expect(offlineUuid("PrismPlayer")).not.toBe(offlineUuid("Other"));
    expect(offlineUuid("PrismPlayer")).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  });
});
