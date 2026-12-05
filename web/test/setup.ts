import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

// This file also loads for the `@vitest-environment node` suites (the TCP proxy),
// so every DOM touch is guarded.
const hasDom = typeof window !== "undefined" && typeof document !== "undefined";

afterEach(() => {
  if (!hasDom) return;
  cleanup();
  localStorage.clear();
  location.hash = "";
});

if (hasDom) {
  // jsdom lacks matchMedia; the theme provider calls it.
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }),
  });

  if (!window.HTMLElement.prototype.scrollIntoView) {
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
  }
}

// The dev server runs on :4173 during `npm test -- --api`; default to it.
const API = process.env.PRISM_API ?? "http://127.0.0.1:4173";
const realFetch = globalThis.fetch;
globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  if (url.startsWith("/")) return realFetch(`${API}${url}`, init);
  return realFetch(input as RequestInfo, init);
}) as typeof fetch;
