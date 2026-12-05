/**
 * Dependency-free TCP-over-WebSocket proxy.
 *
 * A browser cannot open a raw TCP socket, so every Minecraft server connection
 * from the web client goes through a bridge that turns WebSocket frames back
 * into a TCP stream. Upstream runs `net-browserify` behind express for this
 * (`server.js` in zardoy/minecraft-web-client); this module implements the same
 * wire protocol with nothing but node:http, node:net and node:crypto, so a
 * self-hosted Prism Web can offer online play without pulling in a server
 * framework — and, like upstream, from the same origin as the game.
 *
 *   POST /api/vm/net/connect {host, port} -> {token, remote}
 *   WS   /api/vm/net/socket?token=<token> -> binary frames <-> TCP bytes
 *   WS   /api/vm/net/ping                 -> text "ping:<id>" -> "pong:<id>"
 *
 * Text frames on the socket channel are control messages ("ping:…" →
 * "pong:…", "proxy-shutdown:<reason>" → the client shows it and stops).
 */
import { createHash, randomBytes } from "node:crypto";
import { connect as netConnect } from "node:net";

const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const BASE_PATH = "/api/vm/net";

const OP_CONT = 0x0;
const OP_TEXT = 0x1;
const OP_BINARY = 0x2;
const OP_CLOSE = 0x8;
const OP_PING = 0x9;
const OP_PONG = 0xa;

/** Default: the two Minecraft Java ports. Anything else must be asked for explicitly. */
export const DEFAULT_PORTS = [25565, 25566, 19132, 19133];

function parsePorts(spec) {
  if (spec === "*" || spec === "any") return null;
  return new Set(
    String(spec)
      .split(",")
      .map((p) => Number(p.trim()))
      .filter((p) => Number.isInteger(p) && p > 0 && p < 65536),
  );
}

function encodeFrame(opcode, payload) {
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  header[0] = 0x80 | opcode;
  return Buffer.concat([header, payload]);
}

/**
 * Incremental WebSocket frame reader. Client frames are always masked; control
 * frames may arrive between the fragments of a data message, so fragments are
 * buffered per connection until FIN.
 */
function createFrameReader(onMessage, onClose) {
  let buffer = Buffer.alloc(0);
  let fragments = [];
  let fragmentOpcode = 0;

  return (chunk) => {
    buffer = buffer.length ? Buffer.concat([buffer, chunk]) : chunk;
    for (;;) {
      if (buffer.length < 2) return;
      const fin = (buffer[0] & 0x80) !== 0;
      const opcode = buffer[0] & 0x0f;
      const masked = (buffer[1] & 0x80) !== 0;
      let length = buffer[1] & 0x7f;
      let offset = 2;

      if (length === 126) {
        if (buffer.length < 4) return;
        length = buffer.readUInt16BE(2);
        offset = 4;
      } else if (length === 127) {
        if (buffer.length < 10) return;
        const big = buffer.readBigUInt64BE(2);
        if (big > BigInt(16 * 1024 * 1024)) {
          onClose(1009, "frame too large");
          return;
        }
        length = Number(big);
        offset = 10;
      }

      const maskLength = masked ? 4 : 0;
      if (buffer.length < offset + maskLength + length) return;

      const mask = masked ? buffer.subarray(offset, offset + 4) : null;
      offset += maskLength;
      const payload = Buffer.from(buffer.subarray(offset, offset + length));
      buffer = buffer.subarray(offset + length);

      if (mask) {
        for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
      }

      if (opcode === OP_CLOSE) {
        onClose(1000, null);
        return;
      }
      if (opcode === OP_PING) {
        onMessage({ type: "control", opcode: OP_PONG, payload });
        continue;
      }
      if (opcode === OP_PONG) continue;

      if (opcode === OP_TEXT || opcode === OP_BINARY) {
        if (fin) {
          onMessage({ type: opcode === OP_TEXT ? "text" : "binary", payload });
        } else {
          fragmentOpcode = opcode;
          fragments = [payload];
        }
        continue;
      }
      if (opcode === OP_CONT) {
        fragments.push(payload);
        if (fin) {
          const joined = Buffer.concat(fragments);
          fragments = [];
          onMessage({ type: fragmentOpcode === OP_TEXT ? "text" : "binary", payload: joined });
        }
        continue;
      }
    }
  };
}

/**
 * @param {object} [options]
 * @param {number[]|string} [options.allowedPorts] ports the bridge will dial (default {@link DEFAULT_PORTS})
 * @param {number} [options.maxConnections] concurrent tunnels (default 64)
 * @param {boolean} [options.log] log connections
 * @param {number} [options.connectTimeout] ms to wait for the TCP handshake
 * @param {number} [options.idleTimeout] ms of silence before the tunnel is closed
 */
export function createMcProxy(options = {}) {
  const allowedPorts = options.allowedPorts === undefined ? new Set(DEFAULT_PORTS) : parsePorts(options.allowedPorts);
  const maxConnections = options.maxConnections ?? 64;
  const connectTimeout = options.connectTimeout ?? 8000;
  const idleTimeout = options.idleTimeout ?? 120_000;
  const log = options.log ? (...args) => console.log("[mc-proxy]", ...args) : () => {};

  /** @type {Map<string, {socket: import("node:net").Socket, host: string, port: number, at: number}>} */
  const pending = new Map();
  const tunnels = new Set();

  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [token, entry] of pending) {
      // A token that was never upgraded (client gave up, or a scan) is dropped.
      if (now - entry.at > connectTimeout * 2) {
        entry.socket.destroy();
        pending.delete(token);
      }
    }
  }, 15_000);
  sweep.unref?.();

  function deny(res, status, message) {
    res.statusCode = status;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ code: status, error: message }));
  }

  function handleConnect(req, res) {
    if (pending.size + tunnels.size >= maxConnections) {
      deny(res, 503, "Proxy is at capacity, try again shortly.");
      return;
    }

    let body = "";
    let tooBig = false;
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 4096) tooBig = true;
    });
    req.on("end", () => {
      if (tooBig) return deny(res, 413, "Request body too large");
      let parsed;
      try {
        parsed = JSON.parse(body || "{}");
      } catch {
        return deny(res, 400, "Expected JSON {host, port}");
      }
      const host = String(parsed.host || "").trim();
      const port = Number(parsed.port);
      if (!host || !Number.isInteger(port)) return deny(res, 400, "No host and port specified");
      if (allowedPorts && !allowedPorts.has(port)) {
        return deny(res, 403, `Port ${port} is not allowed by this proxy (allowed: ${[...allowedPorts].join(", ")})`);
      }
      // Reject absurd hostnames early; the DNS lookup happens in net.connect.
      if (host.length > 255 || /[\s/]/.test(host)) return deny(res, 400, "Malformed host");

      const socket = netConnect({ host, port, timeout: connectTimeout });
      let settled = false;
      const fail = (status, message) => {
        if (settled) return;
        settled = true;
        socket.destroy();
        deny(res, status, message);
      };

      socket.once("connect", () => {
        if (settled) return;
        settled = true;
        socket.setTimeout(idleTimeout);
        const token = randomBytes(16).toString("hex");
        pending.set(token, { socket, host, port, at: Date.now() });
        log("connect", host, port, token);
        socket.once("close", () => pending.delete(token));
        let remote = {};
        try {
          remote = socket.address() ?? {};
        } catch {
          /* unix sockets / already closed */
        }
        res.statusCode = 200;
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.end(JSON.stringify({ token, remote }));
      });
      socket.once("timeout", () => fail(504, `Timed out connecting to ${host}:${port}`));
      socket.once("error", (err) => fail(502, `Socket error: ${err.code || err.message}`));
    });
    req.on("error", () => res.destroy());
  }

  function acceptUpgrade(req, socket) {
    const key = req.headers["sec-websocket-key"];
    if (!key) {
      socket.end("HTTP/1.1 400 Bad Request\r\n\r\n");
      return null;
    }
    const accept = createHash("sha1").update(key + WS_GUID).digest("base64");
    socket.write(
      "HTTP/1.1 101 Switching Protocols\r\n" +
        "Upgrade: websocket\r\n" +
        "Connection: Upgrade\r\n" +
        `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
    );
    socket.setNoDelay?.(true);
    return {
      send: (opcode, payload) => {
        if (!socket.destroyed && socket.writable) socket.write(encodeFrame(opcode, payload));
      },
      close: (code = 1000, reason = "") => {
        if (socket.destroyed) return;
        const payload = Buffer.alloc(2 + Buffer.byteLength(reason));
        payload.writeUInt16BE(code, 0);
        payload.write(reason, 2);
        try {
          socket.write(encodeFrame(OP_CLOSE, payload));
        } catch {
          /* already gone */
        }
        socket.end();
      },
    };
  }

  /** WebSocket upgrade handler for /ping and /socket. */
  function handleUpgrade(req, socket, head) {
    const url = new URL(req.url || "/", "http://proxy.local");
    if (!url.pathname.startsWith(`${BASE_PATH}/`)) {
      socket.end("HTTP/1.1 404 Not Found\r\n\r\n");
      return false;
    }

    const ws = acceptUpgrade(req, socket);
    if (!ws) return true;

    if (url.pathname === `${BASE_PATH}/ping`) {
      const reader = createFrameReader(
        (message) => {
          if (message.type === "text") {
            const text = message.payload.toString();
            if (text.startsWith("ping:")) ws.send(OP_TEXT, Buffer.from(`pong:${text.slice(5)}`));
          }
        },
        () => ws.close(),
      );
      socket.on("data", reader);
      socket.on("error", () => socket.destroy());
      return true;
    }

    if (url.pathname !== `${BASE_PATH}/socket`) {
      ws.close(1008, "unknown endpoint");
      return true;
    }

    const token = url.searchParams.get("token") || "";
    const entry = pending.get(token);
    if (!entry) {
      ws.close(1008, "unknown token");
      return true;
    }
    pending.delete(token);
    tunnels.add(token);

    const { socket: tcp } = entry;
    let closed = false;
    const shutdown = (reason) => {
      if (closed) return;
      closed = true;
      ws.send(OP_TEXT, Buffer.from(`proxy-shutdown:${reason}`));
    };

    const reader = createFrameReader(
      (message) => {
        if (message.type === "binary") {
          tcp.write(message.payload);
        } else if (message.type === "control") {
          ws.send(message.opcode, message.payload);
        } else {
          const text = message.payload.toString();
          if (text.startsWith("ping:")) ws.send(OP_TEXT, Buffer.from(`pong:${text.slice(5)}`));
        }
      },
      (code, reason) => {
        closed = true;
        tcp.end();
        ws.close(code ?? 1000, reason ?? "");
      },
    );

    socket.on("data", reader);
    tcp.on("data", (chunk) => ws.send(OP_BINARY, chunk));
    tcp.on("timeout", () => shutdown(`Connection timed out after ${Math.round(idleTimeout / 1000)}s of silence.`));
    tcp.on("error", (err) => shutdown(`Issue with the connection to ${entry.host}:${entry.port}: ${err.message}`));
    tcp.on("close", () => {
      shutdown("Minecraft server closed the connection.");
      tunnels.delete(token);
      ws.close(1000, "");
    });
    socket.on("close", () => {
      tunnels.delete(token);
      tcp.destroy();
    });
    socket.on("error", () => {
      tunnels.delete(token);
      tcp.destroy();
    });

    if (head?.length) reader(head);
    return true;
  }

  /**
   * HTTP side of the protocol. Returns true when the request was a proxy call.
   */
  function handleRequest(req, res) {
    const path = (req.url || "").split("?")[0];
    if (path === `${BASE_PATH}/connect`) {
      if (req.method === "POST") {
        handleConnect(req, res);
        return true;
      }
      if (req.method === "GET") {
        // Health probe: the client pings this before offering "join server".
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.end(JSON.stringify({ code: 200, description: "Prism Web TCP proxy for the browser Minecraft client" }));
        return true;
      }
    }
    return false;
  }

  function close() {
    clearInterval(sweep);
    for (const entry of pending.values()) entry.socket.destroy();
    pending.clear();
  }

  return { handleRequest, handleUpgrade, handleConnect, close, paths: { base: BASE_PATH } };
}
