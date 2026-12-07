/**
 * Apartments' pages (openspec apartments-paged-reads): the window, a
 * resident's card, the concierge's search and the sign's arrivals each ask
 * the service for what they show, never for every resident. The service
 * holds the list; a page is at most APARTMENT_ROWS_SHOWN residents and
 * APARTMENT_PAGE_BYTES of JSON, so no reply stalls the connection Chat and
 * the heartbeat share.
 */
import {
  APARTMENT_PAGE_BYTES,
  APARTMENT_ROWS_SHOWN,
  apartmentQueryConnections,
  apartmentResidentsOf,
  apartmentResidentsWithin,
} from "./apartmentBlocks";
import {
  type ApartmentResident,
  apartmentResumeArgs,
  apartmentSearchText,
} from "./apartments";
import { residentUsageSharing } from "./usageDerived";

/** IDs or terminals one page asks about at most. */
const APARTMENT_PAGE_ASKS = APARTMENT_ROWS_SHOWN;
/** A search's text at most. */
const APARTMENT_PAGE_TEXT = 200;

/** A terminal Town saw walking in at Apartments' door. */
export type ApartmentTerminal = { connection_id: string; terminal_id: string };

/**
 * A page query on `world.apartments.list` (`{ page }`). Without `ids` it
 * asks for the residents matching every word of `text` (apartmentSearchText:
 * name, harness, folder, room, host, summary, report, session, day, PR),
 * newest first, from `offset`. With `ids` it asks for those residents only
 * (an open card). With `away` it asks for the newest resident of each away
 * agent World can resume (Resume agents), from `offset`: paged like any
 * other page, so thousands of away agents never make one large reply.
 * `terminals` asks which of them Apartments lists (the sign's arrivals).
 */
export type ApartmentPageQuery = {
  text?: string;
  offset?: number;
  ids?: string[];
  terminals?: ApartmentTerminal[];
  away?: true;
  /**
   * One host's section (towns-per-host D1): only residents found through
   * these connections, the section's published `connections`.
   */
  connections?: string[];
};

export type ApartmentPage = {
  revision: number;
  /** Residents listed now. */
  total: number;
  /** Of them, those matching `text`, found of `ids`, or the away agents'. */
  found: number;
  offset: number;
  /** Newest first: at most APARTMENT_ROWS_SHOWN and APARTMENT_PAGE_BYTES. */
  residents: ApartmentResident[];
  /**
   * For each resident shown, how many other residents share one of its
   * usage agent IDs (residentUsageSharing); absent when none.
   */
  sharing: Record<string, number>;
  /** Of the terminals asked, those Apartments lists. */
  listed: ApartmentTerminal[];
};

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const short = (value: unknown, max: number): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= max;

/** A page query from untrusted params; null when it is none. */
export function parseApartmentPageQuery(
  value: unknown,
): ApartmentPageQuery | null {
  if (!record(value)) return null;
  const query: ApartmentPageQuery = {};
  if (typeof value.text === "string" && value.text.trim())
    query.text = value.text.slice(0, APARTMENT_PAGE_TEXT);
  const offset = Number(value.offset);
  if (Number.isSafeInteger(offset) && offset > 0) query.offset = offset;
  if (Array.isArray(value.ids))
    query.ids = value.ids
      .filter((id): id is string => short(id, 200))
      .slice(0, APARTMENT_PAGE_ASKS);
  if (Array.isArray(value.terminals))
    query.terminals = value.terminals
      .filter(
        (item): item is ApartmentTerminal =>
          record(item) &&
          short(item.connection_id, 200) &&
          short(item.terminal_id, 200),
      )
      .slice(0, APARTMENT_PAGE_ASKS)
      .map(({ connection_id, terminal_id }) => ({
        connection_id,
        terminal_id,
      }));
  if (value.away === true) query.away = true;
  const connections = apartmentQueryConnections(value.connections);
  if (connections) query.connections = connections;
  return query;
}

const terminal = (item: ApartmentTerminal) =>
  `${item.connection_id}\0${item.terminal_id}`;

/**
 * The listed residents, newest first, as the service holds them for pages:
 * each one's search text and JSON size read once per resident object, and
 * the residents sharing its usage IDs counted once per list.
 */
export type ApartmentPageSource = {
  revision: number;
  newest: readonly ApartmentResident[];
  search(resident: ApartmentResident): string;
  bytes(resident: ApartmentResident): number;
  sharing(): ReadonlyMap<string, number>;
  terminals(): ReadonlySet<string>;
  away(): readonly ApartmentResident[];
};

const searched = new WeakMap<ApartmentResident, string>();
const sized = new WeakMap<ApartmentResident, number>();
const once = <T>(read: () => T) => {
  let value: { read: T } | null = null;
  return () => (value ??= { read: read() }).read;
};

/**
 * The page source over `residents` as Apartments lists them, oldest first.
 * A resident object keeps its search text and size, so a source rebuilt
 * after a write reads only the residents that write changed.
 */
export function apartmentPageSource(
  revision: number,
  residents: readonly ApartmentResident[],
): ApartmentPageSource {
  const newest = [...residents].reverse();
  return {
    revision,
    newest,
    search(resident) {
      let text = searched.get(resident);
      if (text === undefined)
        searched.set(resident, (text = apartmentSearchText(resident)));
      return text;
    },
    bytes(resident) {
      let size = sized.get(resident);
      if (size === undefined)
        sized.set(resident, (size = JSON.stringify(resident).length));
      return size;
    },
    sharing: once(() => residentUsageSharing(newest)),
    terminals: once(() => new Set(newest.map(terminal))),
    // The newest resident of each away agent World can resume.
    away: once(() => {
      const agents = new Set<string>();
      return newest.filter((resident) => {
        const agent = resident.away_agent_id;
        if (!agent || agents.has(agent) || !apartmentResumeArgs(resident))
          return false;
        agents.add(agent);
        return true;
      });
    }),
  };
}

/** The page `query` asks of `source`. */
export function apartmentPage(
  source: ApartmentPageSource,
  query: ApartmentPageQuery,
): ApartmentPage {
  const words = (query.text ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const ids = query.ids ? new Set(query.ids) : null;
  const matches = apartmentResidentsOf(
    query.away
      ? source.away()
      : source.newest.filter((resident) => {
          if (ids) return ids.has(resident.id);
          if (!words.length) return true;
          const text = source.search(resident);
          return words.every((word) => text.includes(word));
        }),
    query.connections,
  );
  const offset = Math.min(query.offset ?? 0, matches.length);
  const { residents } = apartmentResidentsWithin(
    source.bytes,
    matches.slice(offset),
    { rows: APARTMENT_ROWS_SHOWN, bytes: APARTMENT_PAGE_BYTES, first: true },
  );
  const sharing: Record<string, number> = {};
  const shared = source.sharing();
  for (const resident of residents) {
    const count = shared.get(resident.id);
    if (count) sharing[resident.id] = count;
  }
  const listed = query.terminals?.length ? source.terminals() : null;
  return {
    revision: source.revision,
    total: source.newest.length,
    found: matches.length,
    offset,
    residents,
    sharing,
    listed: listed
      ? (query.terminals ?? []).filter((item) => listed.has(terminal(item)))
      : [],
  };
}
