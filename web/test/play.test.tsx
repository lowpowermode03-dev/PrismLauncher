import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { PlayScreen, buildClientUrl } from "../src/screens/PlayScreen";
import { StoreProvider } from "../src/lib/store";
import { parseHash, toHash } from "../src/lib/routes";

describe("web client launch URL", () => {
  it("asks for a locally generated singleplayer world", () => {
    const url = buildClientUrl({ mode: "singleplayer", server: "", version: "26.3", username: "Alex", seed: "42" });
    expect(url.startsWith("/play/index.html?")).toBe(true);
    const q = new URLSearchParams(url.split("?")[1]);
    expect(q.get("version")).toBe("26.3");
    expect(q.get("username")).toBe("Alex");
    expect(q.get("singleplayer")).toBe("true");
    expect(q.get("seed")).toBe("42");
    expect(q.get("ip")).toBeNull();
  });

  it("connects straight to a server when given one", () => {
    const url = buildClientUrl({ mode: "server", server: " play.example.net ", version: "1.21.4", username: "Alex", seed: "" });
    const q = new URLSearchParams(url.split("?")[1]);
    expect(q.get("ip")).toBe("play.example.net");
    expect(q.get("autoConnect")).toBe("true");
    expect(q.get("singleplayer")).toBeNull();
    expect(q.get("seed")).toBeNull();
  });

  it("passes an explicit proxy through", () => {
    const q = new URLSearchParams(
      buildClientUrl({ mode: "server", server: "mc.example.net", version: "26.3", username: "Alex", seed: "", proxy: " wss://proxy.example/w " }).split("?")[1],
    );
    expect(q.get("proxy")).toBe("wss://proxy.example/w");
  });

  it("leaves the proxy alone when it is blank", () => {
    const q = new URLSearchParams(
      buildClientUrl({ mode: "server", server: "mc.example.net", version: "26.3", username: "Alex", seed: "", proxy: "   " }).split("?")[1],
    );
    expect(q.get("proxy")).toBeNull();
  });

  it("only sends the username when there is one", () => {
    const q = new URLSearchParams(
      buildClientUrl({ mode: "singleplayer", server: "", version: "26.3", username: "", seed: "" }).split("?")[1],
    );
    expect(q.get("username")).toBeNull();
    expect(q.get("version")).toBe("26.3");
  });
});

describe("Play screen", () => {
  it("defaults to the current Minecraft version and the active account", () => {
    render(
      <StoreProvider>
        <PlayScreen />
      </StoreProvider>,
    );
    expect(screen.getByLabelText("Minecraft version")).toHaveProperty("value", "26.3");
    expect(screen.getByLabelText("Username")).toHaveProperty("value", "PrismPlayer");
    expect(screen.getByText(/Play Minecraft in this tab/)).toBeTruthy();
  });

  it("mounts the client in an iframe once launched", async () => {
    const user = userEvent.setup();
    render(
      <StoreProvider>
        <PlayScreen />
      </StoreProvider>,
    );
    await user.click(screen.getByRole("button", { name: /Play singleplayer/ }));
    const frame = await screen.findByTitle("Minecraft web client");
    expect(frame.getAttribute("src")).toContain("/play/index.html?");
    expect(frame.getAttribute("src")).toContain("singleplayer=true");
    expect(frame.getAttribute("allow")).toContain("pointer-lock");
  });

  it("takes a server from the deep link", () => {
    render(
      <StoreProvider>
        <PlayScreen initialServer="mc.example.net" initialVersion="1.20.4" />
      </StoreProvider>,
    );
    expect(screen.getByLabelText("Server address")).toHaveProperty("value", "mc.example.net");
    expect(screen.getByLabelText("Minecraft version")).toHaveProperty("value", "1.20.4");
  });

  it("refuses to connect to an empty server address", async () => {
    const user = userEvent.setup();
    render(
      <StoreProvider>
        <PlayScreen initialServer="" />
      </StoreProvider>,
    );
    await user.click(screen.getByRole("button", { name: /Server/ }));
    await user.click(screen.getByRole("button", { name: /^Connect$/ }));
    await waitFor(() => expect(screen.queryByTitle("Minecraft web client")).toBeNull());
  });
});

describe("play route", () => {
  it("round-trips server and version", () => {
    const state = { route: "play" as const, playServer: "mc.example.net", playVersion: "26.3" };
    const hash = toHash(state);
    expect(hash).toBe("#/play?server=mc.example.net&version=26.3");
    const parsed = parseHash(hash);
    expect(parsed.route).toBe("play");
    expect(parsed.playServer).toBe("mc.example.net");
    expect(parsed.playVersion).toBe("26.3");
  });

  it("stays clean without parameters", () => {
    expect(toHash({ route: "play" })).toBe("#/play");
    expect(parseHash("#/play").playServer).toBeUndefined();
  });
});
