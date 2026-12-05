/**
 * Integration tests: mount the real app against the real API middleware.
 * Run the API first:  npm run dev   (or npm run build && npm start)
 * then:               npm test
 */
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { App } from "../src/App";
import { StoreProvider } from "../src/lib/store";

function mount(hash = "#/instances") {
  location.hash = hash;
  const user = userEvent.setup();
  const utils = render(
    <StoreProvider>
      <App />
    </StoreProvider>,
  );
  return { user, ...utils };
}

describe("Prism Web", () => {
  it("renders the seeded instance library with loader metadata", async () => {
    mount();
    expect(await screen.findByText("Fabulously Optimized")).toBeTruthy();
    expect(screen.getByText("Create: Above and Beyond")).toBeTruthy();
    expect(screen.getByText("Vanilla 1.21.8")).toBeTruthy();
    expect(screen.getAllByText(/Fabric/).length).toBeGreaterThan(0);
  });

  it("filters instances and switches groups", async () => {
    const { user } = mount();
    const search = await screen.findByLabelText("Search instances");
    await user.type(search, "vanilla");
    await waitFor(() => {
      expect(screen.queryByText("Fabulously Optimized")).toBeNull();
      expect(screen.getByText("Vanilla 1.21.8")).toBeTruthy();
    });
    await user.clear(search);
    await user.click(screen.getAllByRole("button", { name: /Modpacks/ })[0]);
    await waitFor(() => expect(screen.queryByText("Vanilla 1.21.8")).toBeNull());
  });

  it("runs the launch pipeline and prints real resolution output", async () => {
    const { user } = mount("#/instances");
    // Navigate through the UI instead of guessing an id.
    const card = (await screen.findByText("Fabulously Optimized")).closest(".inst-card") as HTMLElement;
    await user.click(within(card).getByRole("button", { name: "Launch" }));

    // The card shows live steps from the pipeline…
    await waitFor(() => expect(screen.getByText(/Read instance metadata|Resolve libraries/)).toBeTruthy(), {
      timeout: 5000,
    });
    await waitFor(() => expect(within(card).getByText("Running", { selector: ".badge" })).toBeTruthy(), {
      timeout: 5000,
    });

    // …and the console keeps the real log.
    await user.click(within(card).getByText("Fabulously Optimized"));
    await waitFor(() => expect(screen.getByRole("button", { name: /Console/ })).toBeTruthy());
    await user.click(screen.getByRole("button", { name: /Console/ }));
    await waitFor(() => expect(screen.getByText(/Resolving version manifest/)).toBeTruthy(), { timeout: 6000 });
    await waitFor(() => expect(screen.getByText(/Libraries resolved/)).toBeTruthy(), { timeout: 8000 });
    await waitFor(() => expect(screen.getByText(/Environment check passed/)).toBeTruthy(), { timeout: 9000 });
    expect(screen.getByText(/The web build runs Prism's metadata pipeline/)).toBeTruthy();

    // The JVM hand-off opens the converted launcher sources.
    await user.click(screen.getByRole("button", { name: /Run launcher code/ }));
    await waitFor(() => expect(screen.getByText(/Code hand-off/)).toBeTruthy());
    await user.click(screen.getByRole("button", { name: /Show sources/ }));
    await waitFor(() => {
      const frame = document.querySelector("iframe[title$='source']") as HTMLIFrameElement | null;
      expect(frame?.getAttribute("src")).toBe("/java/org/prismlauncher/EntryPoint.html");
    });
  });

  it("browses the Modrinth catalogue and installs a mod into a matching instance", async () => {
    const { user } = mount("#/browse");
    await waitFor(() => expect(screen.getByText("Fabulously Optimized")).toBeTruthy(), { timeout: 8000 });
    // Switch to the Mods section, then open a mod (not a modpack).
    await user.click(screen.getAllByRole("button", { name: "Mods" })[0]);
    await waitFor(() => expect(screen.getByText("Sodium")).toBeTruthy(), { timeout: 8000 });
    await user.click(screen.getByText("Sodium"));
    await waitFor(() => expect(screen.getByRole("dialog")).toBeTruthy());
    const dialog = screen.getByRole("dialog");
    // Wait for versions to load, then install.
    await waitFor(() => expect(within(dialog).getByRole("button", { name: /^Install$/ })).toBeTruthy());
    const install = within(dialog).getByRole("button", { name: /^Install$/ });
    await waitFor(() => expect((install as HTMLButtonElement).disabled).toBe(false), { timeout: 8000 });
    await user.click(install);
    await waitFor(() => expect(screen.getByText(/Installed/)).toBeTruthy(), { timeout: 5000 });
  });

  it("creates a new instance through the wizard using live loader metadata", async () => {
    const { user } = mount("#/instances");
    await user.click(await screen.findByRole("button", { name: /New instance/ }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/Step 1 of 3/)).toBeTruthy();
    await user.click(within(dialog).getByRole("button", { name: /Include snapshots|Releases only/ }));
    await user.click(within(dialog).getByRole("button", { name: /Continue/ }));
    await waitFor(() => expect(within(dialog).getByText(/Mod loader/)).toBeTruthy());
    // Pick Forge, whose versions come from the loader API.
    await user.click(within(dialog).getByText("Forge", { selector: "b" }));
    await waitFor(() => expect(within(dialog).getByText(/Maven metadata|meta\./)).toBeTruthy());
    await user.click(within(dialog).getByRole("button", { name: /Continue/ }));
    const name = within(dialog).getByPlaceholderText(/Fabric 1\.21\.8|Forge/);
    await user.type(name, "Integration Test Pack");
    await user.click(within(dialog).getByRole("button", { name: /Create instance/ }));
    await waitFor(() =>
      expect(screen.getAllByText("Integration Test Pack").length).toBeGreaterThan(0),
    );
  });

  it("keeps settings in sync with the document theme", async () => {
    const { user } = mount("#/settings");
    const before = document.documentElement.dataset.theme;
    await user.click(screen.getAllByRole("button", { name: /Light/ })[0]);
    await waitFor(() =>
      expect(document.documentElement.dataset.theme).toBe(before === "light" ? "dark" : "light"),
    );
  });

  it("lists instance worlds and deep-links one into the browser preview", async () => {
    const { user } = mount();
    await user.click(await screen.findByText("Fabulously Optimized"));
    await user.click(await screen.findByRole("button", { name: /Worlds/ }));
    expect(await screen.findByText("Survival island")).toBeTruthy();
    expect(screen.getByText(/seed 99201733/)).toBeTruthy();

    await user.click(screen.getAllByRole("button", { name: /Preview/ })[0]);
    await waitFor(() => expect(location.hash).toContain("seed="));
    expect(await screen.findByText(/Rust \+ wgpu renderer over WebGPU/)).toBeTruthy();
    expect(screen.getByText(/seed 99201733/)).toBeTruthy();
  });

  it("shows the instance check for a modded instance", async () => {
    const { user } = mount();
    await user.click(await screen.findByText("Create: Above and Beyond"));
    await user.click(await screen.findByRole("button", { name: /Mods/ }));
    expect(await screen.findByText("Instance check")).toBeTruthy();
  });

  it("exports a backup file from the instances toolbar", async () => {
    const { user } = mount();
    expect(await screen.findByRole("button", { name: /Backup/ })).toBeTruthy();
    // jsdom has no object URLs; the click must not throw.
    await user.click(screen.getByRole("button", { name: /Backup/ }));
  });

  it("retargets an instance's version through the editor", async () => {
    const { user } = mount();
    await user.click(await screen.findByText("Vanilla 1.21.8"));
    const tabs = await screen.findByRole("tablist").catch(() => null);
    const settingsTab = tabs
      ? within(tabs).getByRole("button", { name: /Settings/ })
      : screen.getAllByRole("button", { name: /^Settings$/ }).at(-1)!;
    await user.click(settingsTab);
    await user.click(await screen.findByRole("button", { name: /Change version/ }));
    expect(await screen.findByText("Change Minecraft version")).toBeTruthy();
    expect(await screen.findByText(/No compatibility problems|would no longer match/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /Cancel/ }));
    await waitFor(() => expect(screen.queryByText("Change Minecraft version")).toBeNull());
  });
});
