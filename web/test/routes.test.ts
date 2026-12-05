import { describe, expect, it } from "vitest";
import { parseHash, toHash } from "../src/lib/routes";

describe("hash routes", () => {
  it("parses the world preview's seed deep link", () => {
    const state = parseHash("#/world?seed=99201733");
    expect(state.route).toBe("world");
    expect(state.worldSeed).toBe(99201733);
  });

  it("ignores a missing or nonsense seed", () => {
    expect(parseHash("#/world").worldSeed).toBeUndefined();
    expect(parseHash("#/world?seed=abc").worldSeed).toBeUndefined();
  });

  it("round-trips every route", () => {
    const cases = [
      { route: "world" as const, worldSeed: 42 },
      { route: "world" as const },
      { route: "instances" as const },
      { route: "instance" as const, instanceId: "inst-1" },
      { route: "browse" as const, browseType: "mod" },
    ];
    for (const state of cases) {
      const parsed = parseHash(toHash(state));
      expect(parsed.route).toBe(state.route);
      if (state.route === "world") expect(parsed.worldSeed).toBe((state as { worldSeed?: number }).worldSeed);
      if (state.route === "instance") expect(parsed.instanceId).toBe(state.instanceId);
      if (state.route === "browse") expect(parsed.browseType).toBe(state.browseType);
    }
  });

  it("falls back to instances for unknown paths", () => {
    expect(parseHash("#/nope").route).toBe("instances");
    expect(parseHash("").route).toBe("instances");
  });
});
