import { describe, expect, it } from "vitest";
import { incompatibleResources, issueCounts, verifyInstance } from "../src/lib/verify";
import type { Instance, InstalledResource } from "../src/lib/types";

function resource(partial: Partial<InstalledResource> & { title: string }): InstalledResource {
  return {
    id: partial.title,
    projectId: partial.projectId ?? "proj",
    title: partial.title,
    versionNumber: "1.0.0",
    filename: partial.filename ?? `${partial.title}.jar`,
    size: 1024,
    enabled: true,
    installedAt: new Date().toISOString(),
    kind: "mod",
    ...partial,
  };
}

function instance(partial: Partial<Instance> = {}): Instance {
  return {
    id: "i",
    name: "Test",
    group: "Default",
    mcVersion: "1.21.8",
    loader: "fabric",
    loaderVersion: "0.17.2",
    icon: "grass",
    accent: "#8a6ee8",
    createdAt: new Date().toISOString(),
    lastPlayed: null,
    playTimeSeconds: 0,
    memoryMb: 4096,
    javaArgs: "",
    notes: "",
    mods: [],
    resourcePacks: [],
    shaderPacks: [],
    worlds: [
      {
        id: "w",
        name: "World",
        seed: 1,
        sizeBytes: 0,
        gameMode: "survival",
        lastPlayed: null,
        previewable: true,
      },
    ],
    ...partial,
  };
}

describe("instance verification", () => {
  it("flags mods on a vanilla instance", () => {
    const issues = verifyInstance(instance({ loader: "vanilla", mods: [resource({ title: "Sodium" })] }));
    expect(issues.some((i) => i.level === "error" && /vanilla/i.test(i.title))).toBe(true);
  });

  it("flags a mod built for the wrong loader", () => {
    const issues = verifyInstance(
      instance({ loader: "fabric", mods: [resource({ title: "Create", loaders: ["forge"] })] }),
    );
    expect(issues.some((i) => i.level === "error" && /built for forge/i.test(i.title))).toBe(true);
  });

  it("accepts loader aliases (fabric mods on quilt, forge mods on neoforge)", () => {
    const quilt = verifyInstance(
      instance({
        loader: "quilt",
        mods: [
          resource({ title: "Sodium", projectId: "AANobbMI", loaders: ["fabric"] }),
          resource({ title: "Fabric API", projectId: "P7dR8mSH", loaders: ["fabric"] }),
        ],
      }),
    );
    expect(quilt.filter((i) => i.level === "error")).toEqual([]);
    const neo = verifyInstance(
      instance({ loader: "neoforge", mods: [resource({ title: "Create", loaders: ["forge"] })] }),
    );
    expect(neo.filter((i) => i.level === "error")).toEqual([]);
  });

  it("warns when a mod does not list the instance's Minecraft version", () => {
    const issues = verifyInstance(
      instance({ mcVersion: "1.21.8", mods: [resource({ title: "Old mod", mcVersions: ["1.16.5"] })] }),
    );
    const warn = issues.find((i) => i.level === "warn" && /does not list 1.21.8/.test(i.title));
    expect(warn).toBeTruthy();
    expect(warn?.detail).toContain("1.16.5");
  });

  it("catches the Fabric API dependency Sodium and Iris need", () => {
    const missing = verifyInstance(
      instance({ mods: [resource({ title: "Sodium", projectId: "AANobbMI", loaders: ["fabric"] })] }),
    );
    expect(missing.some((i) => /Fabric API is missing/.test(i.title))).toBe(true);

    const present = verifyInstance(
      instance({
        mods: [
          resource({ title: "Sodium", projectId: "AANobbMI", loaders: ["fabric"] }),
          resource({ title: "Fabric API", projectId: "P7dR8mSH", loaders: ["fabric"] }),
        ],
      }),
    );
    expect(present.some((i) => /Fabric API is missing/.test(i.title))).toBe(false);
  });

  it("warns about duplicate filenames and low memory", () => {
    const issues = verifyInstance(
      instance({
        memoryMb: 1024,
        mods: [
          resource({ title: "A", filename: "same.jar" }),
          resource({ title: "B", filename: "SAME.jar" }),
        ],
      }),
    );
    expect(issues.some((i) => /Duplicate file/.test(i.title))).toBe(true);
    expect(issues.some((i) => /MB is tight/.test(i.title))).toBe(true);
  });

  it("notes an instance with no worlds, and counts by level", () => {
    const issues = verifyInstance(instance({ worlds: [] }));
    expect(issues.some((i) => /No worlds yet/.test(i.title))).toBe(true);
    const counts = issueCounts(issues);
    expect(counts.errors + counts.warnings + counts.info).toBe(issues.length);
  });

  it("stays quiet about a healthy instance", () => {
    const issues = verifyInstance(
      instance({
        mods: [
          resource({ title: "Sodium", projectId: "AANobbMI", loaders: ["fabric"], mcVersions: ["1.21.8"] }),
          resource({ title: "Fabric API", projectId: "P7dR8mSH", loaders: ["fabric"], mcVersions: ["1.21.8"] }),
        ],
      }),
    );
    expect(issues.filter((i) => i.level !== "info")).toEqual([]);
  });
});

describe("version changes", () => {
  it("lists the mods a retarget would strand, and nothing when compatible", () => {
    const mods = [
      resource({ title: "Fabric mod", loaders: ["fabric"], mcVersions: ["1.21.8"] }),
      resource({ title: "Forge mod", loaders: ["forge"], mcVersions: ["1.18.2"] }),
      resource({ title: "Unlabelled mod" }),
    ];
    const inst = instance({ mcVersion: "1.21.8", loader: "fabric", mods });

    const same = incompatibleResources(inst, { mcVersion: "1.21.8", loader: "fabric" });
    expect(same.map((m) => m.title)).toEqual(["Forge mod"]);

    const forge = incompatibleResources(inst, { mcVersion: "1.18.2", loader: "forge" });
    expect(forge.map((m) => m.title)).toEqual(["Fabric mod"]);

    const vanilla = incompatibleResources(inst, { mcVersion: "1.21.8", loader: "vanilla" });
    expect(vanilla).toHaveLength(3);
  });
});
