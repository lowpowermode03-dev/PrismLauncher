import { describe, expect, it } from "vitest";
import { BACKUP_KIND, BACKUP_VERSION, backupFilename, buildBackup } from "../src/lib/backup";
import { hydrateImportedState } from "../src/lib/importer";
import type { AppState } from "../src/lib/types";

const state: AppState = {
  version: 1,
  instances: [
    {
      id: "inst-1",
      name: "Backup round trip",
      group: "Test",
      mcVersion: "1.21.8",
      loader: "fabric",
      loaderVersion: "0.17.2",
      icon: "grass",
      accent: "#8a6ee8",
      createdAt: "2025-01-01T00:00:00.000Z",
      lastPlayed: null,
      playTimeSeconds: 120,
      memoryMb: 4096,
      javaArgs: "-XX:+UseZGC",
      notes: "keep me",
      mods: [],
      resourcePacks: [],
      shaderPacks: [],
      worlds: [
        {
          id: "world-1",
          name: "Survival island",
          seed: 99201733,
          sizeBytes: 1024,
          gameMode: "creative",
          lastPlayed: null,
          previewable: true,
        },
      ],
    },
  ],
  accounts: [],
  settings: {
    theme: "light",
    accent: "#4bd6a3",
    defaultMemoryMb: 6144,
    language: "en_US",
    showSnapshots: false,
    confirmDeletes: false,
    animate: true,
  },
};

describe("whole-launcher backup", () => {
  it("writes a tagged, versioned file", () => {
    const backup = buildBackup(state);
    expect(backup.kind).toBe(BACKUP_KIND);
    expect(backup.version).toBe(BACKUP_VERSION);
    expect(Date.parse(backup.exportedAt)).not.toBeNaN();
    expect(backupFilename(new Date("2025-06-01T12:34:56Z"))).toBe("prism-web-backup-2025-06-01-12-34-56.json");
  });

  it("round-trips through the importer without losing anything", () => {
    const restored = hydrateImportedState(JSON.parse(JSON.stringify(buildBackup(state))));
    expect(restored).not.toBeNull();
    expect(restored!.instances).toHaveLength(1);
    const [inst] = restored!.instances;
    expect(inst.name).toBe("Backup round trip");
    expect(inst.javaArgs).toBe("-XX:+UseZGC");
    expect(inst.notes).toBe("keep me");
    expect(inst.worlds).toHaveLength(1);
    expect(inst.worlds[0].seed).toBe(99201733);
    expect(inst.worlds[0].gameMode).toBe("creative");
    expect(restored!.settings.theme).toBe("light");
    expect(restored!.settings.confirmDeletes).toBe(false);
  });

  it("fills in worlds for older backups that predate them", () => {
    const legacy = {
      instances: [{ name: "Old", mcVersion: "1.20.1", loader: "forge" }],
      settings: {},
    };
    const restored = hydrateImportedState(legacy);
    expect(restored!.instances[0].worlds).toEqual([]);
    expect(restored!.instances[0].mcVersion).toBe("1.20.1");
  });

  it("rejects files that are not backups", () => {
    expect(hydrateImportedState(null)).toBeNull();
    expect(hydrateImportedState({ hello: "world" })).toBeNull();
    expect(hydrateImportedState({ instances: "nope" })).toBeNull();
  });
});
