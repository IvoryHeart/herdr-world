import type { MemoryTarget } from "../../../../shared/memory";
import { clock } from "../../clock";
import type { ArtefactShelfClient } from "./artefactShelfClient";
import type { MemoryClient } from "./memoryClient";

export { MEMORY_FIXTURE_AGENT_NAMES } from "../testing/memoryFixtureNames";

/**
 * The switch for the testing-only Library fixture (`?memoryFixture`,
 * described in `memoryFixture.ts`), and the services the Library and its
 * shelf read through while it is on. Only this small part is in World's
 * startup load; the synthetic host loads with its first read.
 */

const PARAM = "memoryFixture";
let on: boolean | undefined;
/**
 * The switch's values: `unsupported`, `gone`, `crowd` and `windows`
 * (read-only), as `memoryFixture.ts` describes them.
 */
export const memoryFixtureFlags = {
  unsupported: false,
  gone: false,
  crowd: false,
  readOnly: false,
};

export function memoryFixtureHasMemory() {
  return !memoryFixtureFlags.unsupported && !memoryFixtureFlags.gone;
}

/** The `=gone` switch: a host with no agents left, only what they made. */
export function memoryFixtureGone() {
  return memoryFixtureFlags.gone;
}

/** The switch, read once per page load; the parameter is removed. */
export function memoryFixtureOn(): boolean {
  if (on !== undefined) return on;
  on = false;
  if (typeof location === "undefined") return on;
  const url = new URL(location.href);
  if (!url.searchParams.has(PARAM)) return on;
  on = true;
  const value = url.searchParams.get(PARAM);
  memoryFixtureFlags.unsupported = value === "unsupported";
  memoryFixtureFlags.gone = value === "gone";
  memoryFixtureFlags.crowd = value === "crowd";
  memoryFixtureFlags.readOnly = value === "windows";
  url.searchParams.delete(PARAM);
  history.replaceState(history.state, "", url);
  return on;
}

/**
 * For tests, through `setMemoryFixtureForTests` (memoryFixture.ts).
 * @internal
 */
export function setMemoryFixtureSwitch(
  value: boolean | undefined,
  unsupported: boolean,
  gone: boolean,
  many: boolean,
  readonlyHost: boolean,
) {
  memoryFixtureFlags.unsupported = unsupported;
  memoryFixtureFlags.gone = gone;
  memoryFixtureFlags.crowd = many;
  memoryFixtureFlags.readOnly = readonlyHost;
  on = value;
}

export const MEMORY_FIXTURE_TARGET: MemoryTarget & { label: string } = {
  connection_id: "memory-fixture",
  connection_generation: 1,
  label: "Example host",
};

/** The synthetic host's memory service, loaded with its first call. */
export const memoryFixtureService: MemoryClient = {
  list: (...args) =>
    import("./memoryFixture").then((m) =>
      m.memoryFixtureClient().list(...args),
    ),
  search: (...args) =>
    import("./memoryFixture").then((m) =>
      m.memoryFixtureClient().search(...args),
    ),
  read: (...args) =>
    import("./memoryFixture").then((m) =>
      m.memoryFixtureClient().read(...args),
    ),
  create: (...args) =>
    import("./memoryFixture").then((m) =>
      m.memoryFixtureClient().create(...args),
    ),
  update: (...args) =>
    import("./memoryFixture").then((m) =>
      m.memoryFixtureClient().update(...args),
    ),
  remove: (...args) =>
    import("./memoryFixture").then((m) =>
      m.memoryFixtureClient().remove(...args),
    ),
};

/** The synthetic host's "Made by agents" shelf, loaded with its first call. */
export const artefactFixtureService: ArtefactShelfClient = {
  list: (target) =>
    import("./artefactFixture").then((m) =>
      m.artefactFixtureShelf(target, clock.now(), memoryFixtureGone()),
    ),
  read: (_target, _workspaceId, path) =>
    import("./artefactFixture").then((m) => m.artefactFixtureRead(path)),
};
