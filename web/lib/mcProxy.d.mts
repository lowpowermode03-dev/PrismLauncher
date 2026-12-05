/** Types for lib/mcProxy.mjs (plain ESM, no build step). */
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Duplex } from "node:stream";

export interface McProxyOptions {
  /** Ports the bridge may dial; "*" allows any. Default 25565, 25566, 19132, 19133. */
  allowedPorts?: number[] | string;
  maxConnections?: number;
  log?: boolean;
  connectTimeout?: number;
  idleTimeout?: number;
}

export interface McProxy {
  /** true when the request was one of the proxy endpoints and has been answered */
  handleRequest(req: IncomingMessage, res: ServerResponse): boolean;
  /** WebSocket upgrade handler; returns false when the path is not ours */
  handleUpgrade(req: IncomingMessage, socket: Duplex, head?: Buffer): boolean;
  close(): void;
  paths: { base: string };
}

export function createMcProxy(options?: McProxyOptions): McProxy;
