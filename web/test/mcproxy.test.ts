// @vitest-environment node
import { createServer as createHttpServer, type Server as HttpServer } from "node:http";
import { createServer as createTcpServer, type Server as TcpServer, type Socket } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createMcProxy } from "../lib/mcProxy.mjs";

/**
 * The bridge the browser client needs to reach a real server: HTTP to get a
 * token, then a WebSocket that carries the raw TCP stream. Tested against a
 * local echo server so it needs no Minecraft and no network.
 */
describe("TCP-over-WebSocket proxy", () => {
  let echo: TcpServer;
  let echoPort = 0;
  let http: HttpServer;
  let base = "";
  let proxy: ReturnType<typeof createMcProxy>;
  const sockets: Socket[] = [];

  beforeAll(async () => {
    echo = createTcpServer((socket) => {
      sockets.push(socket);
      socket.on("data", (chunk) => socket.write(chunk)); // echo
    });
    await new Promise<void>((resolve) => echo.listen(0, "127.0.0.1", resolve));
    echoPort = (echo.address() as { port: number }).port;

    proxy = createMcProxy({ allowedPorts: [echoPort] });
    http = createHttpServer((req, res) => {
      if (!proxy.handleRequest(req, res)) {
        res.statusCode = 404;
        res.end("not the proxy");
      }
    });
    http.on("upgrade", (req, socket, head) => {
      sockets.push(socket as unknown as Socket);
      if (!proxy.handleUpgrade(req, socket, head)) socket.destroy();
    });
    await new Promise<void>((resolve) => http.listen(0, "127.0.0.1", resolve));
    base = `127.0.0.1:${(http.address() as { port: number }).port}`;
  });

  afterAll(async () => {
    proxy?.close();
    sockets.forEach((s) => s.destroy());
    http?.closeAllConnections(); // fetch keeps its sockets alive; upgraded ones are in `sockets`
    echo?.close();
    // Never let teardown hang the suite: both servers only hold sockets we own.
    await Promise.race([
      new Promise<void>((resolve) => http?.close(() => resolve())),
      new Promise<void>((resolve) => setTimeout(resolve, 500).unref?.()),
    ]);
  });

  it("answers the health probe the client uses before joining", async () => {
    const res = await fetch(`http://${base}/api/vm/net/connect`);
    expect(res.status).toBe(200);
    expect((await res.json()).code).toBe(200);
  });

  it("opens a token and tunnels bytes both ways", async () => {
    const res = await fetch(`http://${base}/api/vm/net/connect`, {
      method: "POST",
      body: JSON.stringify({ host: "127.0.0.1", port: echoPort }),
      headers: { "content-type": "application/json" },
    });
    expect(res.status).toBe(200);
    const { token } = await res.json();
    expect(token).toMatch(/^[0-9a-f]{32}$/);

    const ws = new WebSocket(`ws://${base}/api/vm/net/socket?token=${token}`);
    ws.binaryType = "arraybuffer";
    await new Promise<void>((resolve, reject) => {
      ws.onopen = () => resolve();
      ws.onerror = () => reject(new Error("websocket failed to open"));
    });

    const payload = new Uint8Array([0x10, 0x00, 0xf8, 0x05, 0x0a]);
    const echoed = new Promise<Uint8Array>((resolve) => {
      ws.onmessage = (event) => resolve(new Uint8Array(event.data as ArrayBuffer));
    });
    ws.send(payload);
    expect([...(await echoed)]).toEqual([...payload]);
    ws.close();
  });

  it("replies to the ping used for latency display", async () => {
    const ws = new WebSocket(`ws://${base}/api/vm/net/ping`);
    await new Promise<void>((resolve, reject) => {
      ws.onopen = () => resolve();
      ws.onerror = () => reject(new Error("ping socket failed to open"));
    });
    const answer = new Promise<string>((resolve) => {
      ws.onmessage = (event) => resolve(String(event.data));
    });
    ws.send("ping:42");
    expect(await answer).toBe("pong:42");
    ws.close();
  });

  it("refuses ports it was not told to open", async () => {
    const res = await fetch(`http://${base}/api/vm/net/connect`, {
      method: "POST",
      body: JSON.stringify({ host: "127.0.0.1", port: 22 }),
      headers: { "content-type": "application/json" },
    });
    expect(res.status).toBe(403);
    expect((await res.json()).error).toContain("not allowed");
  });

  it("rejects malformed connect requests", async () => {
    const res = await fetch(`http://${base}/api/vm/net/connect`, {
      method: "POST",
      body: JSON.stringify({ host: "", port: echoPort }),
      headers: { "content-type": "application/json" },
    });
    expect(res.status).toBe(400);
  });

  it("closes a socket opened with a token it never issued", async () => {
    const ws = new WebSocket(`ws://${base}/api/vm/net/socket?token=deadbeef`);
    const outcome = await new Promise<string>((resolve) => {
      ws.onclose = () => resolve("closed");
      ws.onerror = () => resolve("closed");
      ws.onopen = () => ws.send(new Uint8Array([1]));
    });
    expect(outcome).toBe("closed");
  });
});
