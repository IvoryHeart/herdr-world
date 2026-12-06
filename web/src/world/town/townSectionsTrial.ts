/**
 * Testing only: `?townHosts=10` (2 to 20) adds stand-in hosts after the
 * ones World publishes in every per-host building, so a preview with one or
 * two hosts can show the section strip with 3 or 10 hosts, its Hosts (N) list, an offline tab and
 * an unavailable one, and names for search to find ("deploy notes"). The parameter is removed at once, as `?awaySince=`
 * and `?outOfFuel=` are; the stand-ins live in this page only, allow no
 * hire or copy, and go on reload. It is not a user-facing control.
 */

import { harnessName, WORLD_HARNESSES } from "../../../../shared/harnessLabels";
import {
  TERMINAL_COLOR_NAMES,
  type TerminalColorName,
} from "../../../../shared/terminalColor";
import {
  TOWN_SECTION_PLACES,
  type TownSection,
  type TownSectionPlace,
} from "../../../../shared/townSections";

const PARAM = "townHosts";
const MAX = 20;

/**
 * How many hosts the switch asks for, or null without it.
 * @internal Exported for tests.
 */
export function townHostsParam(search: string): number | null {
  const value = new URLSearchParams(search).get(PARAM);
  const match = value?.match(/^(\d{1,2})$/u);
  if (!match) return null;
  const hosts = Number(match[1]);
  return hosts >= 2 && hosts <= MAX ? hosts : null;
}

let taken: number | null | undefined;

/** Reads and removes the switch once per page load. */
export function takeTownHostsParam(): number | null {
  if (taken !== undefined) return taken;
  if (typeof location === "undefined") return null;
  taken = townHostsParam(location.search);
  if (taken !== null) {
    const url = new URL(location.href);
    url.searchParams.delete(PARAM);
    history.replaceState(history.state, "", url);
  }
  return taken;
}

/** What a stand-in keeps ready for search, by building. */
// Harness names come from World's one registry, never written here.
const TRIAL_NAMES: Record<TownSectionPlace, (n: number) => string[]> = {
  university: () => [harnessName(WORLD_HARNESSES[0]!), "release-review"],
  library: (n) => ["deploy notes.md", `release checklist ${n}.md`],
  observatory: () => [harnessName(WORLD_HARNESSES[1]!)],
  apartments: (n) => [`agent-${n}`],
};

const NO_ACTIONS =
  "a testing stand-in from ?townHosts; nothing can be done there.";
/**
 * A live Observatory stand-in says whose limits were not read, as World does
 * for a harness that keeps its sign-in in the keyring: the stand-in's own
 * harness, from the registry.
 */
const KEYRING_HARNESS = harnessName(WORLD_HARNESSES[1]!);
const OBSERVATORY_NOT_READ = `${KEYRING_HARNESS} limits not read: ${KEYRING_HARNESS} keeps its sign-in in the system keyring (or in memory only) on this host, which World does not read; its limits come from ${KEYRING_HARNESS}'s session logs.`;

/**
 * World's sections with stand-ins added to each building up to `hosts`:
 * the second stand-in is offline as of a quarter of an hour ago, the third
 * is unavailable, the rest look live with counts (a live Observatory one
 * saying its harness's limits were not read). Never fewer than World's.
 */
export function townSectionsTrial(
  published: readonly TownSection[],
  hosts: number,
  now: number,
): TownSection[] {
  return [
    ...published,
    ...TOWN_SECTION_PLACES.flatMap((place) =>
      standIns(
        place,
        hosts - published.filter((each) => each.place === place).length,
        now,
      ),
    ),
  ];
}

function standIns(
  place: TownSectionPlace,
  added: number,
  now: number,
): TownSection[] {
  return Array.from({ length: Math.max(0, added) }, (_, index): TownSection => {
    const n = index + 1;
    const host = `trial:host-${n}.example`;
    const state = n === 2 ? "offline" : n === 3 ? "unavailable" : "live";
    return {
      id: `${place}/${host}`,
      place,
      host,
      label: `host-${n}.example`,
      this_computer: false,
      colour: TERMINAL_COLOR_NAMES[
        n % TERMINAL_COLOR_NAMES.length
      ] as TerminalColorName,
      state,
      reason:
        state === "offline"
          ? "World lost its connection to host-2.example."
          : state === "unavailable"
            ? "World cannot read this host's files."
            : place === "observatory"
              ? OBSERVATORY_NOT_READ
              : NO_ACTIONS,
      fix:
        state === "offline"
          ? "Reconnect it in Settings → Hosts."
          : state === "unavailable"
            ? "Make the folders readable for your account there."
            : null,
      as_of: state === "unavailable" ? null : now - 15 * 60_000,
      count: state === "unavailable" ? null : (n * 2) % 7,
      needs_you: n % 4 === 1 ? 1 : 0,
      actions: [],
      connection_id: `trial-host-${n}`,
      generation: null,
      connections: [`trial-host-${n}`],
      ...(state === "unavailable" ? {} : { names: TRIAL_NAMES[place](n) }),
    };
  });
}
