import { expect, test } from "bun:test";
import { gzipSync } from "node:zlib";
// Bypass Bun's built-in undici shim to exercise the installed npm payload.
import { Agent, fetch, request } from "undici/index.js";

test("service HTTP dependencies follow redirects and decode compressed JSON", async () => {
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      if (new URL(request.url).pathname === "/redirect") {
        return new Response(null, {
          status: 302,
          headers: { location: "/catalog" },
        });
      }
      return new Response(gzipSync(JSON.stringify({ models: ["synthetic"] })), {
        headers: {
          "content-type": "application/json",
          "content-encoding": "gzip",
        },
      });
    },
  });
  const dispatcher = new Agent();
  try {
    const response = await fetch(new URL("/redirect", server.url), {
      dispatcher,
    });
    expect(response.status).toBe(200);
    expect(response.redirected).toBe(true);
    expect(await response.json()).toEqual({ models: ["synthetic"] });
  } finally {
    await dispatcher.destroy();
    await server.stop(true);
  }
});

test("a queued HTTP request aborts before the occupied connection is released", async () => {
  const arrived = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const paths: string[] = [];
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      paths.push(new URL(request.url).pathname);
      arrived.resolve();
      await release.promise;
      return new Response("complete");
    },
  });
  const dispatcher = new Agent({ connections: 1, pipelining: 1 });
  try {
    const first = request(new URL("/first", server.url), { dispatcher });
    await arrived.promise;
    const controller = new AbortController();
    const queued = request(new URL("/queued", server.url), {
      dispatcher,
      signal: controller.signal,
    });
    const reason = new Error("synthetic cancellation");
    controller.abort(reason);
    await expect(queued).rejects.toBe(reason);
    release.resolve();
    expect(await (await first).body.text()).toBe("complete");
    expect(paths).toEqual(["/first"]);
  } finally {
    release.resolve();
    await dispatcher.destroy();
    await server.stop(true);
  }
});
