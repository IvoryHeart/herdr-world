import { certificate } from "./testing/certificate";
import { expect, test } from "bun:test";
import { X509Certificate } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { localWorldRequest } from "../http/local-world";
import { createTestCli } from "./test-context";
import { httpTransport } from "./world";
import { shipyardTransport } from "./shipyard";

test.skipIf(!Bun.which("openssl"))(
  "only the configured loopback listener receives credentials",
  async () => {
    const cli = createTestCli();
    const valid = certificate(cli.home, "valid", "IP:127.0.0.1");
    const unknown = certificate(cli.home, "unknown", "IP:127.0.0.1");
    const wrong = certificate(cli.home, "wrong", "DNS:localhost");
    const seen: string[] = [];
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      tls: { cert: Bun.file(valid.cert), key: Bun.file(valid.key) },
      fetch(request) {
        const path = new URL(request.url).pathname;
        seen.push(path + " " + request.headers.get("authorization"));
        if (path === "/redirect")
          return new Response(null, {
            status: 307,
            headers: { location: "/other" },
          });
        return Response.json({ ok: true, result: {} });
      },
    });
    try {
      const env = cli.context.runtime.env;
      env.HERDR_WORLD_URL = server.url.origin;
      env.HERDR_WORLD_TOKEN = "synthetic";
      const call = httpTransport(cli.context);
      for (const cert of [
        undefined,
        join(cli.home, "missing"),
        wrong.cert,
        unknown.cert,
      ]) {
        env.HERDR_WORLD_TLS_CERT = cert;
        expect((await call("ls", {})).ok).toBe(false);
      }
      expect(seen).toEqual([]);
      env.HERDR_WORLD_TLS_CERT = valid.cert;
      expect(await call("ls", {})).toMatchObject({ ok: true });
      expect((await shipyardTransport(cli.context, "list", {})).ok).toBe(true);
      const leaf = new X509Certificate(readFileSync(valid.cert)).raw;
      await localWorldRequest(new URL("/peer", server.url), leaf, {
        headers: { authorization: "Bearer peer" },
      });
      expect((await httpTransport(cli.context, "/redirect")("ls", {})).ok).toBe(
        false,
      );
      env.HERDR_WORLD_TLS_CERT = unknown.cert;
      expect((await call("ls", {})).ok).toBe(false);
      expect(seen).toHaveLength(4);
      expect(seen[0]).toBe("/api/world/cli Bearer synthetic");
      expect(seen[2]).toBe("/peer Bearer peer");
      expect(seen[3]).toBe("/redirect Bearer synthetic");
    } finally {
      server.stop(true);
      cli.cleanup();
    }
  },
);

test("a DNS name starting with 127 cannot receive a credential", () => {
  expect(() =>
    localWorldRequest(new URL("http://127.example.org"), undefined, {}),
  ).toThrow("loopback");
});
