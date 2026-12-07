/**
 * The Library fixture's synthetic agents (`?memoryFixture`,
 * memory/memoryFixture.ts), small enough for World's startup load: its
 * switch (memory/memoryFixtureSwitch.ts) names the synthetic host's agents.
 */

/**
 * The `=crowd` switch's extra agents: Claude in web-app (reading as
 * web-builder does) and docs-site (as docs-writer does), in turn.
 */
export const CROWD = Array.from({ length: 56 }, (_, index) => ({
  id: `c${index + 1}`,
  name: `reader-${String(index + 1).padStart(2, "0")}`,
  like: index % 2 ? "p3" : "w1:p1",
}));

/** Names World would show for the synthetic agents. */
export const MEMORY_FIXTURE_AGENT_NAMES: Record<string, string> = {
  "w1:p1": "web-builder",
  p2: "web-reviewer",
  p3: "docs-writer",
  p4: "helper",
  p5: "opencode-builder",
  ...Object.fromEntries(CROWD.map((one) => [one.id, one.name])),
};
