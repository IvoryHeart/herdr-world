import { expect, test } from "bun:test";

test("startup reads every testing switch, so one whose reader runs later survives the views rewriting the address", async () => {
  const replaced: string[] = [];
  const page = {
    location: new URL(
      "https://world.example/world?memoryFixture&integrationsFixture&latePing=3&moveBoardRefuses&keep=yes",
    ),
  };
  Object.assign(globalThis, {
    location: page.location,
    history: {
      state: null,
      replaceState: (_: unknown, __: string, url: URL) =>
        replaced.push(String(url)),
    },
  });
  try {
    const { readTestingSwitches } = await import("./testingSwitches");
    readTestingSwitches();
    // View routing then rewrites the address without them, before the
    // World view's map opens the Library and its first memory read.
    Object.assign(globalThis, {
      location: new URL("https://world.example/world"),
    });
    const { memoryFixtureOn } = await import(
      "./world/memory/memoryFixtureSwitch"
    );
    const { integrationsFixtureEnabled } = await import(
      "./integrationsFixture"
    );
    const { latePingMs } = await import("./latePing");
    const { moveBoardRefuses } = await import("./world/moveBoardRefuses");
    expect(memoryFixtureOn()).toBe(true);
    expect(integrationsFixtureEnabled()).toBe(true);
    expect(latePingMs()).toBe(3_000);
    expect(moveBoardRefuses()).toBe(true);
    // Each dropped its own parameter and kept the rest.
    for (const url of replaced) expect(url).toContain("keep=yes");
    expect(replaced.some((url) => !url.includes("memoryFixture"))).toBe(true);
  } finally {
    Reflect.deleteProperty(globalThis, "location");
    Reflect.deleteProperty(globalThis, "history");
  }
});
