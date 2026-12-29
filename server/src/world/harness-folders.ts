import { harnessEntry } from "../../../shared/harnessRegistry";
import type {
  ProcessFolder,
  ProcessFolderReader,
} from "../agent/process-folder";

const RETAIN = 24 * 60 * 60 * 1000;
type Claim = {
  start: string;
  pid: number;
  harness: string;
  key: string | null;
};
type Kept = { folder: ProcessFolder; at: number };

/** One lease owns the cache. Retiring it drops observations and in-flight authority. */
export class HarnessFolderCache {
  #kept = new Map<string, Map<string, Kept>>();
  #byTerminal = new Map<string, Claim>();
  #reading = new Map<string, Promise<string | null>>();
  #active = 0;
  #waiting: Array<() => void> = [];
  constructor(
    readonly hostId: string,
    readonly generation: number,
    private now: () => number,
    private current: () => boolean,
  ) {}
  paths(harness: string, preferred?: string, data = false) {
    if (!this.current()) return [];
    const kept = this.#kept.get(harness);
    if (!kept) return [];
    const live = new Set(
      [...this.#byTerminal.values()]
        .filter((r) => r.harness === harness)
        .map((r) => r.key),
    );
    for (const [key, row] of kept)
      if (!live.has(key) && this.now() - row.at >= RETAIN) kept.delete(key);
    return [...kept.values()]
      .sort(
        (a, b) =>
          Number(b.folder.key === preferred) -
            Number(a.folder.key === preferred) || b.at - a.at,
      )
      .flatMap(({ folder }) =>
        data
          ? folder.dataRoot
            ? [folder.dataRoot]
            : []
          : folder.dataOnly
            ? []
            : [folder.path],
      );
  }
  pathFor(key: string) {
    if (this.current())
      for (const rows of this.#kept.values()) {
        const row = rows.get(key);
        if (row) return row.folder.path;
      }
    return undefined;
  }
  options() {
    return { hostId: this.hostId, agentRoots: this.roots() };
  }
  roots() {
    return Object.fromEntries(
      [...this.#kept.keys()].map((id) => [id, this.paths(id)]),
    );
  }
  retain(terminals: Set<string>) {
    for (const [terminal, claim] of this.#byTerminal)
      if (!terminals.has(terminal)) {
        const row = claim.key && this.#kept.get(claim.harness)?.get(claim.key);
        if (row) row.at = this.now();
        this.#byTerminal.delete(terminal);
      }
  }
  async observe(
    reader: ProcessFolderReader,
    terminal: string,
    harness: string,
    pid: number,
    unchanged: () => boolean,
  ): Promise<string | null> {
    // Status changes can overtake an outstanding read. Serialize them per
    // terminal so they can share a single environment read for this start.
    const prior = this.#reading.get(terminal);
    const read = (prior ?? Promise.resolve()).then(() =>
      this.#observe(reader, terminal, harness, pid, unchanged),
    );
    this.#reading.set(terminal, read);
    try {
      return await read;
    } finally {
      if (this.#reading.get(terminal) === read) this.#reading.delete(terminal);
    }
  }
  async #observe(
    reader: ProcessFolderReader,
    terminal: string,
    harness: string,
    pid: number,
    unchanged: () => boolean,
  ) {
    if (this.#active >= 2)
      await new Promise<void>((resolve) => this.#waiting.push(resolve));
    else this.#active++;
    try {
      if (!this.current() || !unchanged()) return null;
      const start = await reader.start(pid);
      if (!start || !this.current() || !unchanged()) return null;
      const prior = this.#byTerminal.get(terminal);
      const kept = this.#kept.get(harness) ?? new Map<string, Kept>();
      this.#kept.set(harness, kept);
      if (
        prior &&
        prior.pid === pid &&
        prior.start === start &&
        prior.harness === harness
      ) {
        const live = prior.key ? kept.get(prior.key) : null;
        if (live) live.at = this.now();
        return live ? prior.key : null;
      }
      const folder = await reader
        .folderOfProcess(harness, pid, this.hostId, start)
        .catch(() => null);
      if (!this.current() || !unchanged()) return null;
      this.paths(harness);
      if (folder && (kept.size < 8 || kept.has(folder.key)))
        kept.set(folder.key, { folder, at: this.now() });
      const key = folder && kept.has(folder.key) ? folder.key : null;
      this.#byTerminal.set(terminal, { pid, start, harness, key });
      return key;
    } catch {
      return null;
    } finally {
      const next = this.#waiting.shift();
      if (next) next();
      else this.#active--;
    }
  }
}
const leases = new WeakMap<object, HarnessFolderCache>();
export function runtimeFolders(runtime: object) {
  return leases.get(runtime);
}
export function bindFolders(
  runtime: object,
  hostId: string,
  generation: number,
  now: () => number,
  current: () => boolean,
) {
  let cache = leases.get(runtime);
  if (!cache || cache.generation !== generation || cache.hostId !== hostId) {
    cache = new HarnessFolderCache(hostId, generation, now, current);
    leases.set(runtime, cache);
  }
  return cache;
}

/** Join the current seat to the published inventory only after attribution,
 * outside the ledger, host snapshots and reusable runtime facts. */
export function withFolderLabels(
  connections: import("./snapshot-types").WorldConnectionSnapshot[],
  agents: import("./snapshot-types").WorldAgentEntry[] | undefined,
  hosts:
    | import("../../../shared/hostHarnesses").WorldHostHarnesses[]
    | undefined,
) {
  if (!agents?.some((agent) => agent.harness_folder)) return connections;
  const byId = new Map(agents.map((agent) => [agent.agent_id, agent]));
  return connections.map((connection) => {
    const snapshot = connection.snapshot;
    if (
      !snapshot ||
      connection.stale ||
      connection.state !== "ready" ||
      connection.generation !== connection.snapshot_generation
    )
      return connection;
    const host = hosts?.find(
      (host) =>
        host.connection_id === connection.connection_id &&
        host.generation === connection.generation &&
        !host.stale,
    );
    const panes = snapshot.panes.map((pane) => {
      const agent = byId.get(String(pane.agent_id));
      const key = agent?.harness_folder;
      if (
        !agent ||
        !key ||
        agent.state !== "live" ||
        agent.seat?.connection_id !== connection.connection_id ||
        agent.seat.terminal_id !== pane.terminal_id ||
        !pane.facts
      )
        return pane;
      const folder = host?.harnesses
        .find((h) => h.harness === harnessEntry(agent.harness).id)
        ?.folders?.find((f) => f.key === key);
      return {
        ...pane,
        facts: {
          ...(pane.facts as object),
          harness_folder: { key, label: folder?.label ?? key },
        },
      };
    });
    return { ...connection, snapshot: { ...snapshot, panes } };
  });
}
