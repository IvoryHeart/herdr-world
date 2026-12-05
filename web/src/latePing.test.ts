import { expect, test } from "bun:test";

test("?latePing delays one heartbeat ping and leaves the address", async () => {
  const replaced: string[] = [];
  Object.assign(globalThis, {
    location: new URL("https://world.example/town?latePing=12&keep=yes"),
    history: {
      state: null,
      replaceState: (_: unknown, __: string, url: URL) =>
        replaced.push(String(url)),
    },
  });
  try {
    const { latePingMs, pingParams } = await import("./latePing");
    expect(latePingMs()).toBe(12_000);
    expect(replaced).toEqual(["https://world.example/town?keep=yes"]);
    expect(pingParams()).toEqual({ test_delay_ms: 12_000 });
    // Only the next ping is late; later pings carry nothing.
    expect(pingParams()).toEqual({});
  } finally {
    Reflect.deleteProperty(globalThis, "location");
    Reflect.deleteProperty(globalThis, "history");
  }
});
