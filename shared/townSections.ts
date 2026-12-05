/**
 * Town's sections (openspec/changes/towns-per-host D1, D2, D5): a per-host
 * building is split into a section per host, `<place>/<host id>`. World
 * derives every section's label, colour, state, counts and allowed actions
 * here, once, and publishes them in `world.snapshot`; Town's strip
 * (web/src/world/town/TownSectionStrip.tsx), the World view and the CLI only
 * show them. The University is the first building with sections.
 */

import type { HostGrouping } from "./hostGrouping";
import type { WorldHostHarnesses } from "./hostHarnesses";
import {
  hostColorKey,
  TERMINAL_COLOR_NAMES,
  type TerminalColorName,
} from "./terminalColor";

/** The buildings split into a section per host, so far. */
const TOWN_SECTION_PLACES = ["university"] as const;
export type TownSectionPlace = (typeof TOWN_SECTION_PLACES)[number];

const SECTION_STATES = ["live", "reading", "unavailable", "offline"] as const;
/**
 * `live`: facts and actions. `reading`: no facts yet, never shown as zero.
 * `unavailable`: the host is connected but World cannot read it; greyed, with
 * why and what would fix it. `offline`: the host is not connected; its last
 * facts stay, marked `as_of`, and every action is off.
 */
type TownSectionState = (typeof SECTION_STATES)[number];

const SECTION_ACTIONS = ["hire", "teach"] as const;
export type TownSectionAction = (typeof SECTION_ACTIONS)[number];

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
  /** Why it is not live, else null. */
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
};

/**
 * At most this many hosts are published per building.
 * @internal Exported for tests.
 */
export const TOWN_SECTION_HOSTS_LIMIT = 64;

/** A section's id for a building and host. */
const townSectionId = (place: TownSectionPlace, host: string) =>
  `${place}/${host}`;

const OFFLINE_REASON = "This host is offline.";
const OFFLINE_FIX =
  "World reconnects by itself when the host is reachable; check it in Settings › Connections.";
const UNREADABLE_FIX =
  "World reads it again on the next change; if this stays, check the host in Settings › Connections.";

/**
 * The University's sections: one per host, in World's host order. A section
 * counts its ready harnesses, and its installed harnesses that need signing
 * in need you. It shows the first of its runtimes World has a current read
 * of, else the first read at all.
 */
export function universitySections(
  grouping: Pick<HostGrouping, "hosts">,
  harnesses: readonly WorldHostHarnesses[],
  connections: readonly { connection_id: string; stale?: boolean }[],
  colours: Readonly<Record<string, TerminalColorName>>,
): TownSection[] {
  const reads = new Map(harnesses.map((read) => [read.connection_id, read]));
  const live = new Set(
    connections.flatMap((each) => (each.stale ? [] : [each.connection_id])),
  );
  return grouping.hosts.slice(0, TOWN_SECTION_HOSTS_LIMIT).map((host) => {
    const ids = host.members.map((member) => member.connection_id);
    const online = ids.some((id) => live.has(id));
    const read =
      ids.map((id) => reads.get(id)).find((each) => each && !each.stale) ??
      ids.map((id) => reads.get(id)).find(Boolean) ??
      null;
    const shown =
      read?.connection_id ?? ids.find((id) => live.has(id)) ?? ids[0] ?? "";
    const colour =
      ids.map((id) => colours[hostColorKey(id)]).find(Boolean) ?? null;
    const counted = read
      ? {
          count: read.harnesses.filter((each) => each.state === "ready").length,
          needs_you: read.harnesses.filter(
            (each) => each.state === "logged-out",
          ).length,
        }
      : { count: null, needs_you: 0 };
    const status: Pick<TownSection, "state" | "reason" | "fix" | "actions"> =
      !online
        ? {
            state: "offline",
            reason: OFFLINE_REASON,
            fix: OFFLINE_FIX,
            actions: [],
          }
        : !read || read.read_at === null
          ? { state: "reading", reason: null, fix: null, actions: [] }
          : read.stale
            ? {
                state: "unavailable",
                reason: read.stale.message,
                fix: UNREADABLE_FIX,
                actions: [],
              }
            : {
                state: "live",
                reason: null,
                fix: null,
                actions: ["hire", "teach"],
              };
    return {
      id: townSectionId("university", host.key),
      place: "university",
      host: host.key,
      label: host.label,
      this_computer: host.key === "local",
      colour,
      ...status,
      as_of: read?.read_at ?? null,
      ...(status.state === "reading" ? { count: null, needs_you: 0 } : counted),
      connection_id: shown,
      generation: read?.generation ?? null,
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
      reason: text(row.reason, 300),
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
  runtime: "herdr" | "herdr-core",
): string | null {
  if (!section || section.this_computer) return null;
  return runtime === "herdr-core"
    ? `Without the herdr-world CLI on ${section.label}, this agent can report only to its parent.`
    : `Without the herdr-world CLI on ${section.label}, this agent's asks and results can't reach World.`;
}
