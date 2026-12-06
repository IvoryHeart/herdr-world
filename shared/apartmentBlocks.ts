/**
 * Apartments' blocks (openspec town-apartments-blocks D2, D3, D5, D8, D10).
 * Town draws one block per harness with residents; its floors are move-in
 * days. The service owns every count and picks every floor's residents:
 *
 * - `apartments` in `world.snapshot` carries each harness's resident count,
 *   summed over hosts, with today's and yesterday's, and the number of away
 *   agents World can resume (apartmentCounts).
 * - `world.apartments.list` with a `query` returns the floors, a block's
 *   directory pages and one day's list (apartmentBlocks), within
 *   APARTMENT_PAGE_BYTES of residents. The away agents' residents are their
 *   own pages (`{ page: { away: true } }`, shared/apartmentPages.ts).
 *
 * A move-in day is the calendar day of `moved_out_at` in the service's local
 * time. The browser never counts residents by harness or day, nor picks a
 * floor's residents, itself.
 */
import {
  type ApartmentResident,
  apartmentDay,
  apartmentResumeArgs,
} from "./apartments";
import { harnessName } from "./harnessLabels";

/** How many residents a list shows at most: the window's rows, a day's list. */
export const APARTMENT_ROWS_SHOWN = 200;
/**
 * An Apartments reply's residents stop before their JSON passes this many
 * bytes, so no reply stalls the connection Chat and the heartbeat share
 * (#1740). @internal
 */
export const APARTMENT_PAGE_BYTES = 256 * 1024;

/**
 * Takes residents in order while they fit `limits.bytes` more bytes of JSON
 * (`bytes` sizes one) and `limits.rows` more rows; with `first`, the first
 * one always fits. Returns them and the bytes they took.
 */
export function apartmentResidentsWithin(
  bytes: (resident: ApartmentResident) => number,
  residents: Iterable<ApartmentResident>,
  limits: { rows: number; bytes: number; first: boolean },
): { residents: ApartmentResident[]; bytes: number } {
  const taken: ApartmentResident[] = [];
  let used = 0;
  for (const resident of residents) {
    if (taken.length >= limits.rows) break;
    const size = bytes(resident);
    if (used + size > limits.bytes && (taken.length || !limits.first)) break;
    taken.push(resident);
    used += size;
  }
  return { residents: taken, bytes: used };
}

/** A resident's JSON size, for callers without a page source's cache. */
const jsonBytes = (resident: ApartmentResident) =>
  JSON.stringify(resident).length;
/** Flats on one floor at most (a wide screen); a narrow block holds fewer. */
const APARTMENT_FLATS_MAX = 3;
/** Days on one directory page: one block's older floors at a time. */
export const APARTMENT_DAYS_PER_PAGE = 6;
/**
 * Directory pages a block offers; older residents are reached by search.
 * @internal
 */
export const APARTMENT_DIRECTORY_PAGES = 20;

/** Harnesses' block order (D2): these first, then the others by name. */
const FIRST = ["claude", "codex", "pi", "omp"];

/** A block's name: the harness's one display name (harnessLabels.ts), or Other. */
export function apartmentBlockName(harness: string | null): string {
  if (harness === null) return "Other";
  return harnessName(harness);
}

/**
 * Blocks in D2 order: Claude Code, Codex, Pi, Oh My Pi, others by name, Other.
 * @internal
 */
export function apartmentBlockOrder(a: string | null, b: string | null) {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  const first = (harness: string) => {
    const at = FIRST.indexOf(harness);
    return at < 0 ? FIRST.length : at;
  };
  return (
    first(a) - first(b) ||
    apartmentBlockName(a).localeCompare(apartmentBlockName(b)) ||
    a.localeCompare(b)
  );
}

/** A block's key in a query: its harness, or null for Other. */
export const apartmentBlockOf = (
  resident: Pick<ApartmentResident, "harness">,
) => resident.harness || null;

type ApartmentHarnessCount = {
  /** null: residents with no recorded harness (the Other block). */
  harness: string | null;
  total: number;
  today: number;
  yesterday: number;
};

/** Apartments' counts in `world.snapshot`. */
export type WorldApartmentCounts = {
  total: number;
  today: number;
  yesterday: number;
  /** Away agents World can resume (the lobby's away line). */
  away: number;
  /** Harnesses with residents, in block order. */
  harnesses: ApartmentHarnessCount[];
  /**
   * The census is still reading a host's long history (a first census):
   * views say so instead of showing the count as final.
   */
  reading?: true;
  /**
   * Each host's counts, by World's host key (towns-per-host D1): what that
   * host's Apartments section shows. Absent with one host.
   */
  hosts?: Record<string, WorldApartmentCounts>;
};

/** At most this many hosts' counts are published. */
const APARTMENT_HOSTS = 64;

/** The service's today and yesterday at `now`, as move-in day keys. */
export function apartmentDays(now: number) {
  const date = new Date(now);
  const yesterday = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate() - 1,
  );
  return {
    today: apartmentDay(now),
    yesterday: apartmentDay(yesterday.getTime()),
  };
}

/**
 * The away agents World can resume: residents naming an away agent, once
 * per agent, whose harness has a resume command (`awayAgentResumes`).
 */
function awayCount(residents: readonly ApartmentResident[]) {
  const agents = new Set<string>();
  for (const resident of residents)
    if (resident.away_agent_id && apartmentResumeArgs(resident))
      agents.add(resident.away_agent_id);
  return agents.size;
}

/** Counts by harness over the listed residents (D8). */
export function apartmentCounts(
  residents: readonly ApartmentResident[],
  now: number,
): WorldApartmentCounts {
  const { today, yesterday } = apartmentDays(now);
  const blocks = new Map<string | null, ApartmentHarnessCount>();
  const all = { total: 0, today: 0, yesterday: 0 };
  for (const resident of residents) {
    const harness = apartmentBlockOf(resident);
    let block = blocks.get(harness);
    if (!block) {
      block = { harness, total: 0, today: 0, yesterday: 0 };
      blocks.set(harness, block);
    }
    const day = apartmentDay(resident.moved_out_at);
    for (const count of [block, all]) {
      count.total += 1;
      if (day === today) count.today += 1;
      else if (day === yesterday) count.yesterday += 1;
    }
  }
  return {
    ...all,
    away: awayCount(residents),
    harnesses: [...blocks.values()].sort((a, b) =>
      apartmentBlockOrder(a.harness, b.harness),
    ),
  };
}

const count = (value: unknown) =>
  Number.isSafeInteger(value) && (value as number) >= 0
    ? (value as number)
    : null;

/** A published `apartments`, bounded; null when malformed. */
export function parseWorldApartmentCounts(
  value: unknown,
  nested = false,
): WorldApartmentCounts | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  const total = count(item.total);
  const today = count(item.today);
  const yesterday = count(item.yesterday);
  const away = count(item.away);
  if (
    total === null ||
    today === null ||
    yesterday === null ||
    away === null ||
    !Array.isArray(item.harnesses)
  )
    return null;
  const harnesses: ApartmentHarnessCount[] = [];
  for (const entry of item.harnesses.slice(0, 256)) {
    if (!entry || typeof entry !== "object") continue;
    const row = entry as Record<string, unknown>;
    const harness =
      row.harness === null
        ? null
        : typeof row.harness === "string" &&
            row.harness.length > 0 &&
            row.harness.length <= 40
          ? row.harness
          : undefined;
    const counts = [count(row.total), count(row.today), count(row.yesterday)];
    if (harness === undefined || counts.some((each) => each === null)) continue;
    harnesses.push({
      harness,
      total: counts[0]!,
      today: counts[1]!,
      yesterday: counts[2]!,
    });
  }
  return {
    total,
    today,
    yesterday,
    away,
    harnesses,
    ...(item.reading === true ? { reading: true as const } : {}),
    ...(nested ? {} : hostCountsOf(item.hosts)),
  };
}

/** A publication's per-host counts; a malformed host is dropped. */
function hostCountsOf(value: unknown): {
  hosts?: Record<string, WorldApartmentCounts>;
} {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const hosts: Record<string, WorldApartmentCounts> = {};
  for (const [key, counts] of Object.entries(value).slice(0, APARTMENT_HOSTS)) {
    const parsed =
      key.length > 0 && key.length <= 300
        ? parseWorldApartmentCounts(counts, true)
        : null;
    if (parsed) hosts[key] = parsed;
  }
  return { hosts };
}

/**
 * A query on `world.apartments.list` (D8). Without `harness` it asks for the
 * lobby: every block's today and yesterday. With `harness` (null: Other) it
 * asks for that block's directory page of days, or for one `day`'s full list.
 */
export type ApartmentBlocksQuery = {
  harness?: string | null;
  /** The directory page, from 0 (the newest days). */
  page?: number;
  /**
   * A move-in day (`YYYY-MM-DD`): its full list. Without `page`, the page
   * holding that day.
   */
  day?: string;
  /**
   * A resident's ID: its day's full list and, without `page`, the page
   * holding that day (the concierge's search jumping to a floor).
   */
  resident?: string;
  /** Flats per floor, 1 to APARTMENT_FLATS_MAX. */
  flats: number;
  /**
   * One host's section (towns-per-host D1): only residents found through
   * these connections, the section's published `connections`.
   */
  connections?: string[];
};

/** At most this many connections name one host's section in a query. */
const APARTMENT_QUERY_CONNECTIONS = 16;

/** A query's host section connections from untrusted params, bounded. */
export function apartmentQueryConnections(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  return value
    .slice(0, APARTMENT_QUERY_CONNECTIONS)
    .filter(
      (id): id is string =>
        typeof id === "string" && id.length > 0 && id.length <= 300,
    );
}

/** One floor: a move-in day, how many moved in, and its newest residents. */
export type ApartmentFloor = {
  day: string;
  count: number;
  residents: ApartmentResident[];
};

export type ApartmentBlock = {
  harness: string | null;
  count: number;
  /** The lobby's today and yesterday, or a directory page's days. */
  floors: ApartmentFloor[];
};

/** One directory page: its days, oldest to newest, and their residents. */
export type ApartmentDirectoryPage = {
  from: string;
  to: string;
  days: number;
  residents: number;
};

export type ApartmentBlocksResult = {
  revision: number;
  today: string;
  yesterday: string;
  blocks: ApartmentBlock[];
  /** A block query's directory. */
  directory?: {
    page: number;
    pages: ApartmentDirectoryPage[];
    /** Residents older than the last page: search reaches them. */
    earlier: number;
  };
  /**
   * A day query's list, newest first, at most APARTMENT_ROWS_SHOWN; with
   * the floors, at most APARTMENT_PAGE_BYTES of residents (`count` stays).
   */
  day?: ApartmentFloor;
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A query from untrusted params; null when it is none. */
export function parseApartmentBlocksQuery(
  value: unknown,
): ApartmentBlocksQuery | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const item = value as Record<string, unknown>;
  const flats = Number(item.flats);
  const query: ApartmentBlocksQuery = {
    flats: Number.isFinite(flats)
      ? Math.min(APARTMENT_FLATS_MAX, Math.max(1, Math.floor(flats)))
      : APARTMENT_FLATS_MAX,
  };
  if (item.harness === null) query.harness = null;
  else if (
    typeof item.harness === "string" &&
    item.harness.length > 0 &&
    item.harness.length <= 40
  )
    query.harness = item.harness;
  if (query.harness !== undefined) {
    const page = Number(item.page);
    if (Number.isSafeInteger(page) && page > 0)
      query.page = Math.min(page, APARTMENT_DIRECTORY_PAGES - 1);
    if (typeof item.day === "string" && DAY.test(item.day))
      query.day = item.day;
    if (
      typeof item.resident === "string" &&
      item.resident.length > 0 &&
      item.resident.length <= 200
    )
      query.resident = item.resident;
  }
  const connections = apartmentQueryConnections(item.connections);
  if (connections) query.connections = connections;
  return query;
}

/** The residents of one host's section, or every resident without one. */
export function apartmentResidentsOf(
  residents: readonly ApartmentResident[],
  connections: readonly string[] | undefined,
): readonly ApartmentResident[] {
  if (!connections) return residents;
  const ids = new Set(connections);
  return residents.filter((resident) => ids.has(resident.connection_id));
}

const newestFirst = (a: ApartmentResident, b: ApartmentResident) =>
  b.moved_out_at - a.moved_out_at || a.id.localeCompare(b.id);

/**
 * The floors, directory and day list a query asks for. Floors and the day
 * list share APARTMENT_PAGE_BYTES of residents (`bytes` sizes one), floors
 * first; a count always counts every resident (of the query's host, when
 * it names one).
 */
export function apartmentBlocks(
  residents: readonly ApartmentResident[],
  query: ApartmentBlocksQuery,
  now: number,
  revision: number,
  bytes: (resident: ApartmentResident) => number = jsonBytes,
): ApartmentBlocksResult {
  const { today, yesterday } = apartmentDays(now);
  const sorted = [...apartmentResidentsOf(residents, query.connections)].sort(
    newestFirst,
  );
  const blocks = new Map<string | null, Map<string, ApartmentResident[]>>();
  for (const resident of sorted) {
    const harness = apartmentBlockOf(resident);
    let days = blocks.get(harness);
    if (!days) blocks.set(harness, (days = new Map()));
    const day = apartmentDay(resident.moved_out_at);
    const list = days.get(day);
    if (list) list.push(resident);
    else days.set(day, [resident]);
  }
  /** Bytes of residents this reply may still carry. */
  let left = APARTMENT_PAGE_BYTES;
  const within = (list: readonly ApartmentResident[], rows: number) => {
    const taken = apartmentResidentsWithin(bytes, list, {
      rows,
      bytes: left,
      first: left === APARTMENT_PAGE_BYTES,
    });
    left -= taken.bytes;
    return taken.residents;
  };
  const floor = (
    days: Map<string, ApartmentResident[]>,
    day: string,
  ): ApartmentFloor => {
    const list = days.get(day) ?? [];
    return { day, count: list.length, residents: within(list, query.flats) };
  };
  const total = (days: Map<string, ApartmentResident[]>) =>
    [...days.values()].reduce((sum, list) => sum + list.length, 0);
  const result: ApartmentBlocksResult = {
    revision,
    today,
    yesterday,
    blocks: [],
  };
  if (query.harness === undefined) {
    result.blocks = [...blocks.entries()]
      .sort(([a], [b]) => apartmentBlockOrder(a, b))
      .map(([harness, days]) => ({
        harness,
        count: total(days),
        floors: [floor(days, today), floor(days, yesterday)],
      }));
    return result;
  }
  const days = blocks.get(query.harness) ?? new Map();
  // Days with residents, newest first (insertion order follows `sorted`).
  const order = [...days.keys()];
  const pages: ApartmentDirectoryPage[] = [];
  for (
    let at = 0;
    at < order.length && pages.length < APARTMENT_DIRECTORY_PAGES;
    at += APARTMENT_DAYS_PER_PAGE
  ) {
    const chunk = order.slice(at, at + APARTMENT_DAYS_PER_PAGE);
    pages.push({
      from: chunk[chunk.length - 1]!,
      to: chunk[0]!,
      days: chunk.length,
      residents: chunk.reduce(
        (sum, day) => sum + (days.get(day)?.length ?? 0),
        0,
      ),
    });
  }
  const shown = pages.reduce((sum, page) => sum + page.residents, 0);
  // A resident's or a day's page, when no page is asked for.
  const found = query.resident
    ? sorted.find(
        (resident) =>
          resident.id === query.resident &&
          apartmentBlockOf(resident) === query.harness,
      )
    : undefined;
  const wanted = found ? apartmentDay(found.moved_out_at) : query.day;
  const at = wanted ? order.indexOf(wanted) : -1;
  const page = Math.min(
    query.page ?? (at >= 0 ? Math.floor(at / APARTMENT_DAYS_PER_PAGE) : 0),
    Math.max(0, pages.length - 1),
  );
  result.blocks = [
    {
      harness: query.harness,
      count: total(days),
      floors: order
        .slice(
          page * APARTMENT_DAYS_PER_PAGE,
          (page + 1) * APARTMENT_DAYS_PER_PAGE,
        )
        .map((day) => floor(days, day)),
    },
  ];
  result.directory = { page, pages, earlier: total(days) - shown };
  if (wanted) {
    const list = days.get(wanted) ?? [];
    result.day = {
      day: wanted,
      count: list.length,
      residents: within(list, APARTMENT_ROWS_SHOWN),
    };
  }
  return result;
}
