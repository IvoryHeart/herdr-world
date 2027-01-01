import type { MemoryTarget } from "../../../../shared/memory";

/**
 * A testing-only switch for the Library (#1027): open World with
 * `?memoryFixture` and the Library reads a synthetic host's memory, kept in
 * this page only, instead of any real host's. The page drops the parameter
 * at once; a reload ends it. It has every state worth seeing: shared and
 * stale files, a file another hides, an empty one, a refused one, a missing
 * file to create, a missing memory folder whose first note creates it and
 * an agent whose harness has no reader, and past readers (Apartments
 * residents) whose project is live, whose project is gone and whose harness
 * has no reader. Edits, adds and
 * deletes work and conflicts can be forced (`memoryFixtureTouch`); saving
 * text with `[uncertain]` in it acts out a lost, uncertain write. Paths
 * are synthetic and nothing reaches a host. `?memoryFixture=gone` is the
 * same host after every agent on it stopped (#1342): no memory to read,
 * and everything on its "Made by agents" shelf made by agents now gone.
 * `?memoryFixture=crowd` is the same host with fifty-six more Claude
 * agents reading in web-app and docs-site: sixty readers in the reading
 * room, enough that it scrolls.
 *
 * Only the switch loads with the page; the synthetic host itself
 * (memoryFixture.ts, artefactFixture.ts) loads when the switch is on.
 */

const PARAM = "memoryFixture";
let on: boolean | undefined;
let unsupportedOnly = false;
let goneOnly = false;
let crowd = false;
let readOnly = false;
let resets = 0;

export function memoryFixtureHasMemory() {
  return !unsupportedOnly && !goneOnly;
}

/** The `=gone` switch: a host with no agents left, only what they made. */
export function memoryFixtureGone() {
  return goneOnly;
}

/** What the synthetic host (memoryFixture.ts) answers with. */
export function memoryFixtureState() {
  return { unsupportedOnly, crowd, readOnly, resets };
}

/** The switch, read once per page load; the parameter is removed. */
export function memoryFixtureOn(): boolean {
  if (on !== undefined) return on;
  on = false;
  if (typeof location === "undefined") return on;
  const url = new URL(location.href);
  if (!url.searchParams.has(PARAM)) return on;
  on = true;
  unsupportedOnly = url.searchParams.get(PARAM) === "unsupported";
  goneOnly = url.searchParams.get(PARAM) === "gone";
  crowd = url.searchParams.get(PARAM) === "crowd";
  readOnly = url.searchParams.get(PARAM) === "windows";
  url.searchParams.delete(PARAM);
  history.replaceState(history.state, "", url);
  return on;
}

/**
 * For tests: set the switch (undefined: read the URL again).
 * @internal
 */
export function setMemoryFixtureForTests(
  value: boolean | undefined,
  unsupported = false,
  gone = false,
  many = false,
  readonlyHost = false,
) {
  unsupportedOnly = unsupported;
  goneOnly = gone;
  crowd = many;
  readOnly = readonlyHost;
  on = value;
  resets++;
}

export const MEMORY_FIXTURE_TARGET: MemoryTarget & { label: string } = {
  connection_id: "memory-fixture",
  connection_generation: 1,
  label: "Example host",
};

/**
 * The `=crowd` switch's extra agents: Claude in web-app (reading as
 * web-builder does) and docs-site (as docs-writer does), in turn.
 */
export const MEMORY_FIXTURE_CROWD = Array.from({ length: 56 }, (_, index) => ({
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
  ...Object.fromEntries(MEMORY_FIXTURE_CROWD.map((one) => [one.id, one.name])),
};
