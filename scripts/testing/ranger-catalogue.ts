import assert from "node:assert/strict";

/** Check both streams without filtering or silencing any other diagnostics. */
export function assertNoHighlightDeprecations(output: string) {
  const warnings = output.match(
    /Deprecation \(warning\): Using file extension in specifier is deprecated[^\r\n]*highlight\.js\/lib\/languages\//g,
  );
  assert.equal(
    warnings?.length ?? 0,
    0,
    "Startup and the real Ranger catalogue must not emit highlight.js import deprecations",
  );
}

/** Exercise the packaged service's lazy SDK load through its normal read-only RPC. */
export async function assertRangerCatalogue(base: string, cookie: string) {
  const BrowserSocket = WebSocket as unknown as new (
    url: string,
    options: Bun.WebSocketOptions,
  ) => WebSocket;
  const socket = new BrowserSocket(`${base.replace("http:", "ws:")}/ws`, {
    headers: { Cookie: cookie, Origin: base },
  });
  const reply = Promise.withResolvers<{
    error?: unknown;
    result?: {
      providers: { id: string; methods: string[] }[];
      models: unknown[];
    };
  }>();
  const deadline = setTimeout(
    () => reply.reject(new Error("Packaged Ranger catalogue timed out")),
    10_000,
  );
  socket.onmessage = (event) => {
    try {
      const message = JSON.parse(String(event.data));
      if (message.hello)
        socket.send(
          JSON.stringify({
            id: "packaged-ranger-catalogue",
            method: "bridge.assistant.get",
            params: {},
          }),
        );
      if (message.id === "packaged-ranger-catalogue") reply.resolve(message);
    } catch (error) {
      reply.reject(error);
    }
  };
  socket.onerror = () => reply.reject(new Error("Ranger WebSocket failed"));
  socket.onclose = () => reply.reject(new Error("Ranger WebSocket closed"));
  try {
    const { result, error } = await reply.promise;
    assert.equal(
      error,
      undefined,
      "The real Ranger catalogue RPC must succeed",
    );
    assert(Array.isArray(result?.models));
    assert(
      result?.providers.some(
        (provider) =>
          provider.id === "anthropic" && provider.methods.includes("api_key"),
      ),
      "The packaged catalogue must load Pi's provider registry",
    );
  } finally {
    clearTimeout(deadline);
    socket.close();
  }
}
