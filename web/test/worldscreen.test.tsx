import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BLOCK_COLORS, GRASS, WATER } from "../src/lib/world";
import { WorldScreen } from "../src/screens/WorldScreen";

describe("World preview screen", () => {
  it("renders the preview chrome and points at the Rust renderer", () => {
    render(<WorldScreen seed={1337} />);
    expect(screen.getByText("World preview")).toBeTruthy();
    expect(screen.getByText(/Rust \+ wgpu renderer over WebGPU/)).toBeTruthy();
    expect(screen.getByLabelText("World seed")).toBeTruthy();
    // Honest labelling: it is a preview, not Minecraft.
    expect(screen.getByText(/not Minecraft/)).toBeTruthy();
  });

  it("shows a clear message instead of a blank canvas when WebGPU is missing", () => {
    // jsdom has no navigator.gpu, so this is exactly the Firefox-without-flag case.
    render(<WorldScreen />);
    expect(screen.getByText(/WebGPU is not available in this browser/)).toBeTruthy();
    expect(screen.getByText(/rest of Prism Web works without it/)).toBeTruthy();
  });

  it("keeps the palette in sync with the HUD swatches", () => {
    expect(BLOCK_COLORS[GRASS]).toEqual([0.36, 0.67, 0.29]);
    expect(BLOCK_COLORS[WATER]).toEqual([0.22, 0.45, 0.78]);
  });
});
