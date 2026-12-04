import { afterTownStartup } from "../../townStartup";
import type { BridgeControlMsg, ConnectionStatus } from "../../../api";
import {
  APARTMENT_MOVE_OUTS,
  type ApartmentHistory,
  type ApartmentLink,
  type ApartmentMoveOut,
  type ApartmentResident,
  type ApartmentState,
  apartmentUsageAgentIds,
  EMPTY_APARTMENTS,
  parseApartmentAppearance,
} from "../../../../../shared/apartments";
import { parseResidentShownLook } from "../../../../../shared/worldAppearance";
import type {
  ApartmentBlock,
  ApartmentBlocksQuery,
  ApartmentBlocksResult,
  ApartmentDirectoryPage,
  ApartmentFloor,
  WorldApartmentCounts,
} from "../../../../../shared/apartmentBlocks";

/** The service's apartments as this page last read them. */
export type WorldApartmentsState = ApartmentState & { verified: boolean };

export type ApartmentsClient = {
  call(method: string, params?: Record<string, unknown>): Promise<unknown>;
  onControl(callback: (control: BridgeControlMsg) => void): () => void;
  onStatus(callback: (status: ConnectionStatus) => void): () => void;
  /**
   * Testing only: the counts a synthetic client's service would publish
   * (apartmentsPreview.ts); World's own come from `world.snapshot`.
   */
  counts?(): WorldApartmentCounts;
};

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown): string | null =>
  typeof value === "string" && value ? value : null;
const time = (value: unknown): number | null =>
  Number.isSafeInteger(value) && (value as number) >= 0
    ? (value as number)
    : null;

function linkOf(value: unknown): ApartmentLink | null {
  if (!record(value)) return null;
  if (value.kind !== "pr" && value.kind !== "issue") return null;
  if (!Number.isSafeInteger(value.number) || (value.number as number) <= 0)
    return null;
  const url = text(value.url);
  return {
    kind: value.kind,
    number: value.number as number,
    ...(text(value.repo) ? { repo: text(value.repo)! } : {}),
    ...(url && /^https:\/\//.test(url) ? { url } : {}),
    ...(text(value.title) ? { title: text(value.title)! } : {}),
  };
}

function residentOf(value: unknown): ApartmentResident | null {
  if (!record(value)) return null;
  const id = text(value.id);
  const name = text(value.name);
  const connection = text(value.connection_id);
  const terminal = text(value.terminal_id);
  const first = time(value.first_seen_at);
  const moved = time(value.moved_out_at);
  if (
    !id ||
    !name ||
    !connection ||
    !terminal ||
    first === null ||
    moved === null ||
    (value.runtime !== "herdr" && value.runtime !== "herdr-core") ||
    !APARTMENT_MOVE_OUTS.includes(value.move_out as ApartmentMoveOut)
  )
    return null;
  return {
    id,
    name,
    harness: text(value.harness),
    cwd: text(value.cwd),
    room: text(value.room),
    tab: text(value.tab),
    connection_id: connection,
    connection_label: text(value.connection_label) ?? connection,
    runtime: value.runtime,
    terminal_id: terminal,
    first_seen_at: first,
    moved_out_at: moved,
    move_out: value.move_out as ApartmentMoveOut,
    summary: text(value.summary),
    last_report: text(value.last_report),
    links: (Array.isArray(value.links) ? value.links : [])
      .map(linkOf)
      .filter((link): link is ApartmentLink => link !== null),
    session_id: text(value.session_id),
    appearance: parseApartmentAppearance(value.appearance),
    shown_look: parseResidentShownLook(value.shown_look),
    usage_agent_ids: apartmentUsageAgentIds(value.usage_agent_ids),
    ...(text(value.away_agent_id)
      ? { away_agent_id: text(value.away_agent_id)! }
      : {}),
  };
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const day = (value: unknown) =>
  typeof value === "string" && DAY.test(value) ? value : null;
const count = (value: unknown) => time(value) ?? 0;
const residents = (value: unknown) =>
  (Array.isArray(value) ? value : [])
    .map(residentOf)
    .filter((item): item is ApartmentResident => item !== null);
const harnessOf = (value: unknown) =>
  value === null ? null : (text(value) ?? undefined);

function floorOf(value: unknown): ApartmentFloor | null {
  if (!record(value) || !day(value.day)) return null;
  return {
    day: day(value.day)!,
    count: count(value.count),
    residents: residents(value.residents),
  };
}

function blockOf(value: unknown): ApartmentBlock | null {
  if (!record(value)) return null;
  const harness = harnessOf(value.harness);
  if (harness === undefined) return null;
  return {
    harness,
    count: count(value.count),
    floors: (Array.isArray(value.floors) ? value.floors : [])
      .map(floorOf)
      .filter((item): item is ApartmentFloor => item !== null),
  };
}

function pageOf(value: unknown): ApartmentDirectoryPage | null {
  if (!record(value) || !day(value.from) || !day(value.to)) return null;
  return {
    from: day(value.from)!,
    to: day(value.to)!,
    days: count(value.days),
    residents: count(value.residents),
  };
}

/**
 * A query's reply (shared/apartmentBlocks.ts), or null when malformed.
 * @internal
 */
export function parseApartmentBlocks(
  value: unknown,
): ApartmentBlocksResult | null {
  if (
    !record(value) ||
    !Number.isSafeInteger(value.revision) ||
    !day(value.today) ||
    !day(value.yesterday) ||
    !Array.isArray(value.blocks)
  )
    return null;
  const directory = record(value.directory) ? value.directory : null;
  const dayList = floorOf(value.day);
  return {
    revision: value.revision as number,
    today: day(value.today)!,
    yesterday: day(value.yesterday)!,
    blocks: value.blocks
      .map(blockOf)
      .filter((item): item is ApartmentBlock => item !== null),
    ...(directory
      ? {
          directory: {
            page: count(directory.page),
            pages: (Array.isArray(directory.pages) ? directory.pages : [])
              .map(pageOf)
              .filter((item): item is ApartmentDirectoryPage => item !== null),
            earlier: count(directory.earlier),
          },
        }
      : {}),
    ...(dayList ? { day: dayList } : {}),
    away: residents(value.away),
  };
}

/** A service reply, or null when it is not an apartments state. */
export function parseApartmentState(value: unknown): ApartmentState | null {
  if (
    !record(value) ||
    !Number.isSafeInteger(value.revision) ||
    !Array.isArray(value.residents)
  )
    return null;
  return {
    revision: value.revision as number,
    residents: residents(value.residents),
  };
}

export function parseApartmentHistory(value: unknown): ApartmentHistory {
  if (
    !record(value) ||
    (value.status !== "ok" && value.status !== "unavailable")
  )
    return {
      status: "unavailable",
      detail: "World sent an unreadable history.",
      messages: [],
      truncated: false,
      report: null,
    };
  return {
    status: value.status,
    detail: typeof value.detail === "string" ? value.detail : "",
    messages: (Array.isArray(value.messages) ? value.messages : []).filter(
      (message): message is ApartmentHistory["messages"][number] =>
        record(message) &&
        typeof message.id === "string" &&
        (message.role === "user" || message.role === "assistant") &&
        typeof message.text === "string" &&
        typeof message.sent_at === "string",
    ),
    truncated: value.truncated === true,
    report: text(value.report),
  };
}

/**
 * Apartments as every view shows them: refreshed on the service's revision
 * notices and on reconnect. Town's building and Board's list read this one
 * store.
 */
export class WorldApartmentsStore {
  private state: WorldApartmentsState = {
    ...EMPTY_APARTMENTS,
    verified: false,
  };
  private listeners = new Set<() => void>();
  private users = 0;
  private cancelStartup: (() => void) | undefined;
  private generation = 0;
  private unlisten: (() => void)[] = [];

  constructor(private readonly client: ApartmentsClient) {}

  get = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** Counted: the last user to stop ends the subscription. */
  start() {
    this.users += 1;
    if (this.users > 1) return;
    this.cancelStartup = afterTownStartup(() => {
      let initialRead = false;
      this.unlisten = [
        this.client.onControl((control) => {
          if (control.type === "world_apartments_changed") void this.refresh();
        }),
        this.client.onStatus((status) => {
          if (status === "connected") {
            initialRead = true;
            void this.refresh();
          }
          if (status === "disconnected")
            this.set({ ...this.state, verified: false });
        }),
      ];
      if (!initialRead) void this.refresh();
    });
  }

  stop() {
    this.users = Math.max(0, this.users - 1);
    if (this.users) return;
    this.cancelStartup?.();
    this.generation += 1;
    for (const unlisten of this.unlisten) unlisten();
    this.unlisten = [];
  }

  async refresh() {
    const generation = this.generation;
    try {
      const next = parseApartmentState(
        await this.client.call("world.apartments.list"),
      );
      if (next && generation === this.generation) this.accept(next);
    } catch {
      if (generation === this.generation)
        this.set({ ...this.state, verified: false });
    }
  }

  private preview: { key: string; counts: WorldApartmentCounts } | null = null;

  /**
   * Testing only: a synthetic client's counts (ApartmentsClient.counts), the
   * same object while they are unchanged so Town's place keeps its identity.
   */
  previewCounts(): WorldApartmentCounts | null {
    const counts = this.client.counts?.() ?? null;
    if (!counts) return null;
    const key = JSON.stringify(counts);
    if (this.preview?.key !== key) this.preview = { key, counts };
    return this.preview.counts;
  }

  /**
   * The service's floors, directory or day list for `query`, with every
   * away agent's resident (town-apartments-blocks D8, D10).
   */
  async blocks(query: ApartmentBlocksQuery): Promise<ApartmentBlocksResult> {
    const result = parseApartmentBlocks(
      await this.client.call("world.apartments.list", { query }),
    );
    if (!result) throw new Error("World sent unreadable Apartments floors.");
    return result;
  }

  async history(id: string): Promise<ApartmentHistory> {
    return parseApartmentHistory(
      await this.client.call("world.apartments.history", { id }),
    );
  }

  /** Removes these residents' records; the error's text, or null. */
  async evict(ids: readonly string[]): Promise<string | null> {
    try {
      const next = parseApartmentState(
        await this.client.call("world.apartments.evict", { ids: [...ids] }),
      );
      if (next) this.accept(next);
      return null;
    } catch (error) {
      return error instanceof Error && error.message
        ? error.message
        : "Could not evict";
    }
  }

  private accept(next: ApartmentState) {
    if (this.state.verified && next.revision < this.state.revision) return;
    this.set({ ...next, verified: true });
  }

  private set(next: WorldApartmentsState) {
    this.state = next;
    for (const listener of this.listeners) listener();
  }
}

export const WORLD_APARTMENTS_EVENT = "herdr-world:apartments";

/** Open Apartments (Town's building, Town center, Board). */
export function openApartments(query?: string) {
  window.dispatchEvent(
    new CustomEvent<string | undefined>(WORLD_APARTMENTS_EVENT, {
      detail: query,
    }),
  );
}
