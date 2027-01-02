import { runtimeHas } from "./runtimeAbilities";
/**
 * Town's sections (openspec/changes/towns-per-host D1, D2, D5): a per-host
 * building is split into a section per host, `<place>/<host id>`. World
 * derives every section's label, colour, state, counts and allowed actions
 * here, once, and publishes them in `world.snapshot`; Town's strip
 * (web/src/world/town/TownSectionStrip.tsx), the World view and the CLI
 * (`herdr-world ls --json`) only show them. The University, Library,
 * Observatory and Apartments each have a section per host.
 */

import { harnessName } from "./harnessLabels";
import type { HostGrouping } from "./hostGrouping";
import type { WorldHostHarnesses } from "./hostHarnesses";
import {
  hostColorKey,
  TERMINAL_COLOR_NAMES,
  type TerminalColorName,
} from "./terminalColor";

/** The buildings split into a section per host. */
export const TOWN_SECTION_PLACES = [
  "university",
  "library",
  "observatory",
  "apartments",
] as const;
export type TownSectionPlace = (typeof TOWN_SECTION_PLACES)[number];

const SECTION_STATES = ["live", "reading", "unavailable", "offline"] as const;
/**
 * `live`: facts and actions. `reading`: no facts yet, never shown as zero.
 * `unavailable`: the host is connected but World cannot read it; greyed, with
 * why and what would fix it. `offline`: the host is not connected; its last
 * facts stay, marked `as_of`, and every action is off.
 */
type TownSectionState = (typeof SECTION_STATES)[number];

const SECTION_ACTIONS = ["hire", "teach", "edit", "resume"] as const;
export type TownSectionAction = (typeof SECTION_ACTIONS)[number];

/** What a live section of each building allows. */
const PLACE_ACTIONS: Record<TownSectionPlace, TownSectionAction[]> = {
  university: ["hire", "teach"],
  library: ["edit"],
  observatory: [],
  apartments: ["resume"],
};

export type TownSection = {
  /** `<place>/<host id>`, for example `university/ssh:buildbox`. */
  id: string;
  place: TownSectionPlace;
  /** The host id World publishes (`local`, `ssh:<destination>`, …). */
  host: string;
  /** The host's name. */
  label: string;
  /** World's own computer. */
  this_computer: boolean;
  /** The host's colour, when one is chosen. */
  colour: TerminalColorName | null;
  state: TownSectionState;
  /**
   * Why it is not live; on a live section, what World could not read there
   * and why (the Observatory's "Codex limits not read: …"); else null.
   */
  reason: string | null;
  /** What would make it live, else null. */
  fix: string | null;
  /** When its facts were read; null before the first read. */
  as_of: number | null;
  /** The tab's count; null while nothing has been read. */
  count: number | null;
  /** How many of its things need you. */
  needs_you: number;
  /** What the section allows; none unless live. */
  actions: TownSectionAction[];
  /** The runtime connection whose facts the section shows, and its generation. */
  connection_id: string;
  generation: number | null;
  /**
   * Every runtime connection of the host, in World's order: a building
   * shows the facts read through these, and no other host's.
   */
  connections: string[];
  /**
   * The names the section keeps ready for search (file, skill, harness and
   * conversation names), as last read, bounded per host; absent when it
   * keeps none.
   */
  names?: string[];
};

/**
 * At most this many names a section keeps ready for search, each at most
 * TOWN_SECTION_NAME_LENGTH characters.
 * @internal
 */
export const TOWN_SECTION_NAMES_LIMIT = 100;
const TOWN_SECTION_NAME_LENGTH = 200;
/**
 * A section's reason is at most this long: a live Observatory section names
 * each harness whose limits were not read, with the service's sentence why.
 */
const TOWN_SECTION_REASON_LENGTH = 600;

/** A host's names for search, deduplicated and bounded. */
export function townSectionNames(names: Iterable<string>): string[] {
  const kept = new Set<string>();
  for (const name of names) {
    const one = name.trim().slice(0, TOWN_SECTION_NAME_LENGTH);
    if (one) kept.add(one);
    if (kept.size >= TOWN_SECTION_NAMES_LIMIT) break;
  }
  return [...kept];
}

/**
 * At most this many hosts are published per building.
 * @internal Exported for tests.
 */
export const TOWN_SECTION_HOSTS_LIMIT = 64;
/** At most this many runtime connections are named per section. */
const SECTION_CONNECTIONS_LIMIT = 16;

/** A section's id for a building and host. */
const townSectionId = (place: TownSectionPlace, host: string) =>
  `${place}/${host}`;

const OFFLINE_REASON = "This host is offline.";
const OFFLINE_FIX =
  "World reconnects by itself when the host is reachable; check it in Settings › Connections.";
const UNREADABLE_FIX =
  "World reads it again on the next change; if this stays, check the host in Settings › Connections.";

/** What World has read of one host for one building. */
type SectionRead = {
  /** The connection the facts came through, and its generation. */
  connection_id: string;
  generation: number | null;
  /** When; null before a first read. */
  as_of: number | null;
  /** The first read is under way: no facts yet. */
  reading: boolean;
  /** Why World cannot read it now, else null. */
  unavailable: string | null;
  /** On a live section, what World could not read and why, else null. */
  not_read: string | null;
  count: number | null;
  needs_you: number;
  names?: readonly string[];
};

type SectionConnections = readonly {
  connection_id: string;
  stale?: boolean;
  generation?: number;
}[];

/**
 * A building's sections: one per host, in World's host order, each from
 * `readOf` (what World read of that host's connections; null before any
 * read), offline when none of the host's connections is current.
 */
function hostSections(
  place: TownSectionPlace,
  grouping: Pick<HostGrouping, "hosts">,
  connections: SectionConnections,
  colours: Readonly<Record<string, TerminalColorName>>,
  readOf: (ids: readonly string[]) => SectionRead | null,
): TownSection[] {
  const live = new Set(
    connections.flatMap((each) => (each.stale ? [] : [each.connection_id])),
  );
  return grouping.hosts.slice(0, TOWN_SECTION_HOSTS_LIMIT).map((host) => {
    const ids = host.members
      .map((member) => member.connection_id)
      .slice(0, SECTION_CONNECTIONS_LIMIT);
    const online = ids.some((id) => live.has(id));
    const read = readOf(ids);
    const colour =
      ids.map((id) => colours[hostColorKey(id)]).find(Boolean) ?? null;
    const status: Pick<TownSection, "state" | "reason" | "fix" | "actions"> =
      !online
        ? {
            state: "offline",
            reason: OFFLINE_REASON,
            fix: OFFLINE_FIX,
            actions: [],
          }
        : !read || read.reading
          ? { state: "reading", reason: null, fix: null, actions: [] }
          : read.unavailable
            ? {
                state: "unavailable",
                reason: read.unavailable,
                fix: UNREADABLE_FIX,
                actions: [],
              }
            : {
                state: "live",
                reason: read.not_read,
                fix: null,
                actions: [...PLACE_ACTIONS[place]],
              };
    return {
      id: townSectionId(place, host.key),
      place,
      host: host.key,
      label: host.label,
      this_computer: host.key === "local",
      colour,
      ...status,
      as_of: read?.as_of ?? null,
      ...(status.state === "reading" || !read
        ? { count: null, needs_you: 0 }
        : { count: read.count, needs_you: read.needs_you }),
      connection_id:
        read?.connection_id ?? ids.find((id) => live.has(id)) ?? ids[0] ?? "",
      generation: read?.generation ?? null,
      connections: ids,
      ...(status.state !== "reading" && read?.names?.length
        ? { names: townSectionNames(read.names) }
        : {}),
    };
  });
}

/**
 * The University's sections: one per host, in World's host order. A section
 * counts its ready harnesses, and its installed harnesses that need signing
 * in need you. It shows the first of its runtimes World has a current read
 * of, else the first read at all.
 */
export function universitySections(
  grouping: Pick<HostGrouping, "hosts">,
  harnesses: readonly WorldHostHarnesses[],
  connections: SectionConnections,
  colours: Readonly<Record<string, TerminalColorName>>,
): TownSection[] {
  const reads = new Map(harnesses.map((read) => [read.connection_id, read]));
  return hostSections("university", grouping, connections, colours, (ids) => {
    const read =
      ids.map((id) => reads.get(id)).find((each) => each && !each.stale) ??
      ids.map((id) => reads.get(id)).find(Boolean);
    if (!read) return null;
    return {
      connection_id: read.connection_id,
      generation: read.generation,
      as_of: read.read_at,
      reading: read.read_at === null,
      unavailable: read.stale?.message ?? null,
      not_read: null,
      count: read.harnesses.filter((each) => each.state === "ready").length,
      needs_you: read.harnesses.filter((each) => each.state === "logged-out")
        .length,
      // Harness names first, then their skills.
      names: [
        ...read.harnesses.map((each) => harnessName(each.harness)),
        ...read.harnesses.flatMap((each) =>
          each.skills.map((skill) => skill.name),
        ),
      ],
    };
  });
}

/**
 * What World has read of each host for the Library, the Observatory and
 * the Apartments, by connection: a count with its read time (or null while
 * the first read is under way), and why a host cannot be read.
 */
export type TownSectionCounts = ReadonlyMap<
  string,
  {
    generation: number | null;
    as_of: number | null;
    count: number | null;
    needs_you?: number;
    unavailable?: string | null;
    /**
     * What a live section could not read and why (the Observatory's
     * harnesses whose limits were not read), else absent.
     */
    not_read?: string | null;
    /** The names kept ready for search, as last read. */
    names?: readonly string[];
    /**
     * The files counted, by path: a machine's runtimes that found the same
     * file count it once in the Library's section.
     */
    files?: readonly string[];
  }
>;

/**
 * One machine's Library over its live runtimes' current reads: every file
 * they found, a file two of them found counted once, with all their names.
 * The runtime that found the most stands for it; it is as old as its oldest
 * read and unavailable only when no read of it succeeded. Null while fewer
 * than two runtimes have a count (the section shows its one runtime).
 */
function libraryOfMachine(
  ids: readonly string[],
  counts: TownSectionCounts,
): SectionRead | null {
  const read = ids.flatMap((id) => {
    const count = counts.get(id);
    return count && count.as_of !== null && count.count !== null
      ? [{ id, ...count, as_of: count.as_of, count: count.count }]
      : [];
  });
  if (read.length < 2) return null;
  read.sort((a, b) => b.count - a.count);
  const first = read[0]!;
  const files = new Set<string>();
  let unlisted = 0;
  for (const each of read)
    if (each.files) for (const path of each.files) files.add(path);
    else unlisted += each.count;
  const fine = read.find((each) => !each.unavailable);
  return {
    connection_id: first.id,
    generation: first.generation,
    as_of: Math.min(...read.map((each) => each.as_of)),
    reading: false,
    unavailable: fine ? null : (first.unavailable ?? null),
    not_read: null,
    count: files.size + unlisted,
    needs_you: 0,
    names: townSectionNames(read.flatMap((each) => each.names ?? [])),
  };
}

/**
 * The Library's, Observatory's and Apartments' sections. Each host shows
 * its first current connection World has counts for; the Library counts
 * the files every live runtime on the machine found, each file once
 * (#1919). A host World keeps no
 * counts for yet (the Library reads a host's shelves when its section opens)
 * is live with no count, as long as one of its connections is current.
 */
export function placeSectionsOf(
  place: Exclude<TownSectionPlace, "university">,
  grouping: Pick<HostGrouping, "hosts">,
  connections: SectionConnections,
  colours: Readonly<Record<string, TerminalColorName>>,
  counts: TownSectionCounts,
): TownSection[] {
  const current = new Map(
    connections.map((each) => [each.connection_id, each]),
  );
  // A count read on an earlier generation of a connection is not this
  // generation's: World waits for this generation's read instead.
  const isCurrent = (id: string) => {
    const count = counts.get(id);
    const generation = current.get(id)?.generation;
    return (
      count !== undefined &&
      (count.generation === null ||
        generation === undefined ||
        count.generation === generation)
    );
  };
  return hostSections(place, grouping, connections, colours, (ids) => {
    const live = ids.filter(
      (each) => isCurrent(each) && !current.get(each)?.stale,
    );
    // A machine's runtimes each read its shelves from the agents they run,
    // so the Library counts what all of them found (#1919).
    const machine = place === "library" ? libraryOfMachine(live, counts) : null;
    if (machine) return machine;
    const id = live[0] ?? ids.find((each) => isCurrent(each));
    const counted = id === undefined ? undefined : counts.get(id);
    if (id !== undefined && counted)
      return {
        connection_id: id,
        generation: counted.generation,
        as_of: counted.as_of,
        reading: counted.as_of === null,
        unavailable: counted.unavailable ?? null,
        not_read: counted.not_read ?? null,
        count: counted.count,
        needs_you: counted.needs_you ?? 0,
        ...(counted.names ? { names: counted.names } : {}),
      };
    const up = ids.find(
      (each) => current.has(each) && !current.get(each)?.stale,
    );
    return up === undefined
      ? null
      : {
          connection_id: up,
          generation: current.get(up)?.generation ?? null,
          // Live: what it holds is read when the section opens.
          as_of: null,
          reading: false,
          unavailable: null,
          not_read: null,
          count: null,
          needs_you: 0,
        };
  });
}

const oneOf = <T extends string>(
  value: unknown,
  values: readonly T[],
): T | null =>
  (values as readonly unknown[]).includes(value) ? (value as T) : null;

const text = (value: unknown, limit: number) =>
  typeof value === "string" ? value.slice(0, limit) : null;

const whole = (value: unknown) =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? value
    : null;

/**
 * `sections` in `world.snapshot`, as every view and the CLI read them; a
 * malformed section is dropped, never guessed (null when absent).
 */
export function parseTownSections(value: unknown): TownSection[] | null {
  if (!Array.isArray(value)) return null;
  const sections: TownSection[] = [];
  const ids = new Set<string>();
  for (const item of value.slice(
    0,
    TOWN_SECTION_HOSTS_LIMIT * TOWN_SECTION_PLACES.length,
  )) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const place = oneOf(row.place, TOWN_SECTION_PLACES);
    const state = oneOf(row.state, SECTION_STATES);
    const host = text(row.host, 300);
    const label = text(row.label, 200);
    const connection = text(row.connection_id, 300);
    if (!place || !state || !host || label === null || connection === null)
      continue;
    const id = townSectionId(place, host);
    if (row.id !== id || ids.has(id)) continue;
    ids.add(id);
    const asOf =
      typeof row.as_of === "number" && Number.isFinite(row.as_of)
        ? row.as_of
        : null;
    sections.push({
      id,
      place,
      host,
      label,
      this_computer: row.this_computer === true,
      colour: oneOf(row.colour, TERMINAL_COLOR_NAMES),
      state,
      reason: text(row.reason, TOWN_SECTION_REASON_LENGTH),
      fix: text(row.fix, 300),
      as_of: asOf,
      count: state === "reading" ? null : whole(row.count),
      needs_you: whole(row.needs_you) ?? 0,
      actions:
        state === "live" && Array.isArray(row.actions)
          ? SECTION_ACTIONS.filter((action) =>
              (row.actions as unknown[]).includes(action),
            )
          : [],
      connection_id: connection,
      generation: whole(row.generation),
      connections: Array.isArray(row.connections)
        ? row.connections
            .slice(0, SECTION_CONNECTIONS_LIMIT)
            .flatMap((each) => {
              const id = text(each, 300);
              return id ? [id] : [];
            })
        : connection
          ? [connection]
          : [],
      ...(Array.isArray(row.names) && state !== "reading"
        ? {
            names: townSectionNames(
              row.names
                .slice(0, TOWN_SECTION_NAMES_LIMIT)
                .flatMap((each) => (typeof each === "string" ? [each] : [])),
            ),
          }
        : {}),
    });
  }
  return sections;
}

/** One building's sections, in World's host order. */
export const placeSections = (
  sections: readonly TownSection[] | undefined,
  place: TownSectionPlace,
) => (sections ?? []).filter((section) => section.place === place);

/**
 * Why a section refuses an action, else null: only a live section acts, and
 * an offline one says so with its reason.
 */
export function townSectionRefusal(
  section: TownSection | null | undefined,
  action: TownSectionAction,
): string | null {
  if (!section || section.actions.includes(action)) return null;
  if (section.state === "reading") return `Still reading ${section.label}.`;
  return `${section.label} is ${section.state}: ${section.reason ?? "no actions now."}`;
}

/**
 * The hire card's note for a host other than World's own (towns-per-host
 * D7, `world-remote-agents` Q13): what an agent started there can reach
 * when the `herdr-world` CLI is not installed on it. A herdr-core agent
 * keeps its parent link; a Herdr TUI one starts with no parent link.
 */
export function hireReachNote(
  section: Pick<TownSection, "label" | "this_computer"> | null | undefined,
  runtime: string,
): string | null {
  if (!section || section.this_computer) return null;
  return runtimeHas(runtime, "terminalSeat")
    ? `Without the herdr-world CLI on ${section.label}, this agent can report only to its parent.`
    : `Without the herdr-world CLI on ${section.label}, this agent's asks and results can't reach World.`;
}
