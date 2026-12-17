import { expect, test } from "bun:test";
import {
  assertNoHighlightDeprecations,
  assertRangerCatalogue,
} from "./ranger-catalogue";

test.each([
  [
    "Pi catalogue",
    {
      result: {
        providers: [{ id: "anthropic", methods: ["api_key"] }],
        models: [],
      },
    },
    undefined,
  ],
  [
    "RPC refusal",
    { error: { message: "catalogue unavailable" } },
    "The real Ranger catalogue RPC must succeed",
  ],
  [
    "catalogue without Pi",
    { result: { providers: [{ id: "claude-code", methods: [] }], models: [] } },
    "The packaged catalogue must load Pi's provider registry",
  ],
] as const)(
  "packaged catalogue smoke handles %s",
  async (_name, response, error) => {
    const requests: unknown[] = [];
    const headers: { cookie: string | null; origin: string | null }[] = [];
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch(request, server) {
        headers.push({
          cookie: request.headers.get("cookie"),
          origin: request.headers.get("origin"),
        });
        if (new URL(request.url).pathname === "/ws" && server.upgrade(request))
          return;
        return new Response(null, { status: 404 });
      },
      websocket: {
        open(socket) {
          socket.send(JSON.stringify({ hello: true }));
        },
        message(socket, data) {
          const request = JSON.parse(String(data));
          requests.push(request);
          socket.send(JSON.stringify({ id: request.id, ...response }));
        },
      },
    });
    const base = server.url.origin;
    try {
      const catalogue = assertRangerCatalogue(base, "synthetic=session");
      if (error) await expect(catalogue).rejects.toThrow(error);
      else await catalogue;
      expect(headers[0]).toEqual({ cookie: "synthetic=session", origin: base });
      expect(requests[0]).toEqual({
        id: "packaged-ranger-catalogue",
        method: "bridge.assistant.get",
        params: {},
      });
    } finally {
      await server.stop(true);
    }
  },
);

test("catalogue log check rejects deprecated language imports and permits unrelated warnings", () => {
  const unrelated =
    "unrelated warning probe\nDeprecation (warning): another library warning";
  expect(() => assertNoHighlightDeprecations(unrelated)).not.toThrow();
  const deprecated =
    'Deprecation (warning): Using file extension in specifier is deprecated, use "highlight.js/lib/languages/bash" instead of "highlight.js/lib/languages/bash.js"';
  for (const output of [
    `${deprecated}\n${unrelated}`,
    `${unrelated}\n${deprecated}`,
  ])
    expect(() => assertNoHighlightDeprecations(output)).toThrow(
      "Startup and the real Ranger catalogue must not emit highlight.js import deprecations",
    );
});
