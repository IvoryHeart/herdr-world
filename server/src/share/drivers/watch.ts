/**
 * Who drives each shared container's terminals, as World last read it
 * (openspec share-world, D9; task 5.1), published as `share_drivers` from the
 * bounded watch of the drivers file (`../state-watch.ts`). Each read also:
 *
 * - renews the locks this World holds, while a browser is connected and the
 *   driving is still allowed for what runs in the terminal;
 * - releases this World's locks that it does not hold (it restarted, or the
 *   container reconnected), whose terminal ended, whose occupant changed or
 *   whose agreement was withdrawn;
 * - removes the entries of ended terminals nobody drives any more.
 *
 * A World that vanishes renews nothing, so every other World sees its beat
 * stand and calls the lock lapsed (`holds.ts`).
 */

import type {
  ShareDriversFile,
  SharedTerminal,
  WorldShareDrivers,
} from "../../../../shared/shareDrivers";
import {
  applyShareDriverAction,
  type SharedOccupant,
  sharedTerminalIdle,
} from "../../../../shared/shareDriverRules";
import type { ShareTask } from "../../../../shared/shareTasks";
import { factKey, FirstSeen } from "../first-seen";
import type { ShareHost } from "../state-file";
import {
  type PublishedConnection,
  ShareFileWatch,
  type ShareWatchPorts,
} from "../state-watch";
import { type ShareTarget, targetKey } from "../target";
import { shareTasksFile } from "../tasks/file";
import { SHARE_RUN_GRACE_MS, type ShareTaskWatch } from "../tasks/watch";
import { type ShareDriversVersion, shareDriversFile } from "./file";
import { DRIVE_LAPSE_MS, DriveHolds } from "./holds";

/** What runs in a terminal, from the share's tasks and what core shows. */
export function sharedOccupant(
  tasks: readonly ShareTask[],
  terminal: string,
  agent: boolean,
): SharedOccupant {
  const task = tasks.find((each) => each.run?.terminal === terminal);
  if (task?.run)
    return {
      kind: "agent",
      run: { owner: task.run.by, task: task.id, startedAt: task.run.startedAt },
    };
  return agent ? { kind: "agent", run: null } : { kind: "shell" };
}

/**
 * The share's tasks as they are now, so no renewal rests on an older look at
 * whose agent runs there; null when they can't be read.
 */
const tasksNow = (host: ShareHost): Promise<readonly ShareTask[] | null> =>
  shareTasksFile.read(host).then(
    (version) => version.file.tasks,
    () => null,
  );

/** The terminals after this World's upkeep, and the leases it renewed. */
type Upkeep = { terminals: SharedTerminal[]; renewed: Map<string, string> };

/** One beat of an entry's driver, as World saw it; null with no driver. */
const beatKey = (target: ShareTarget, { terminal, driver }: SharedTerminal) =>
  driver
    ? targetKey(target) + factKey("beat", terminal, driver.lease, driver.beat)
    : null;

/** An entry whose terminal core no longer shows. */
const endedKey = (
  target: ShareTarget,
  { terminal, revision }: SharedTerminal,
) => targetKey(target) + factKey("ended", terminal, revision);

/** See the module note. */
export class ShareDriverWatch {
  /** The locks this World holds; its commands take and release them. */
  readonly holds = new DriveHolds();
  private readonly watch: ShareFileWatch<ShareDriversFile>;
  private readonly seen = new FirstSeen();

  constructor(
    private readonly ports: ShareWatchPorts,
    private readonly tasks: Pick<ShareTaskWatch, "current">,
    /** This World's key: whose locks these are (`person.ts`). */
    private readonly world: string,
  ) {
    this.watch = new ShareFileWatch(ports, {
      what: "who drives the share's terminals",
      read: (target, host) => this.read(target, host),
      shown: (target, version) =>
        JSON.stringify(this.shown(target, version, ports.now())),
    });
  }

  /** The drivers of every published shared container, as last read. */
  published(connections: readonly PublishedConnection[]): WorldShareDrivers {
    const hosts = this.watch.observe(connections);
    this.holds.retainTargets(hosts.map(({ target }) => target));
    return {
      hosts: hosts.map(({ target, version, read }) => ({
        ...target,
        state: read.state,
        as_of: read.as_of,
        // A lock lapses by what a read showed, never by time since it.
        terminals: version
          ? this.shown(target, version, read.as_of ?? this.ports.now())
          : [],
        ...(read.reason ? { reason: read.reason } : {}),
      })),
    };
  }

  current(target: ShareTarget): ShareDriversVersion | null {
    return this.watch.current(target);
  }

  /** A command wrote this version: it is World's observation of the file. */
  remember(target: ShareTarget, version: ShareDriversVersion): void {
    this.watch.remember(target, version);
  }

  reconcile(): void {
    this.watch.reconcile();
  }

  stop(): void {
    this.watch.stop();
  }

  /** Whether core shows the terminal live, and an agent in it; or unknown. */
  live(target: ShareTarget, terminal: string): { agent: boolean } | null {
    return this.watch.live(target)?.get(terminal) ?? null;
  }

  /** What runs in a terminal now; null when World can't say. */
  occupant(
    target: ShareTarget,
    terminal: string,
    agent = this.live(target, terminal)?.agent,
  ): SharedOccupant | null {
    const tasks = this.tasks.current(target);
    return tasks && agent !== undefined
      ? sharedOccupant(tasks.file.tasks, terminal, agent)
      : null;
  }

  /**
   * Whether an entry's driver stopped renewing: its beat has stood for
   * `DRIVE_LAPSE_MS` since this World first saw it.
   */
  lapsed(target: ShareTarget, entry: SharedTerminal, now: number): boolean {
    const beat = beatKey(target, entry);
    return beat !== null && this.seen.age(beat, now) >= DRIVE_LAPSE_MS;
  }

  /** The entries as views see them: without the lease and its beat. */
  private shown(
    target: ShareTarget,
    version: ShareDriversVersion,
    now: number,
  ): WorldShareDrivers["hosts"][number]["terminals"] {
    return version.file.terminals.map((entry) => {
      const { driver, ...rest } = entry;
      if (!driver) return rest;
      const { by, scopes, agent } = driver;
      const lapsed =
        by.world === this.world
          ? !this.holds.current(target, entry.terminal, now)
          : this.lapsed(target, entry, now);
      return {
        ...rest,
        driver: { by, scopes, ...(agent ? { agent } : {}), lapsed },
      };
    });
  }

  private async read(
    target: ShareTarget,
    host: ShareHost,
  ): Promise<ShareDriversVersion> {
    // A renewal counts from before anything was sent.
    const began = this.ports.now();
    const held = this.holds.confirmed(target);
    const tasks = held.size ? await tasksNow(host) : null;
    let version = await shareDriversFile.read(host);
    if (this.upkeep(target, version.file, tasks)) {
      const update = await shareDriversFile.update(host, (file) => {
        const kept = this.upkeep(target, file, tasks);
        return kept
          ? {
              file: { ...file, terminals: kept.terminals },
              result: kept.renewed,
            }
          : { refused: "Nothing to settle." };
      });
      if (update.status === "written")
        for (const [terminal, lease] of update.result ?? [])
          this.holds.confirm(target, terminal, lease, began);
      // Another World kept writing: the next read tries again.
      version =
        update.status === "conflict"
          ? await shareDriversFile.read(host)
          : update.version;
    }
    this.holds.retain(target, version.file, held);
    this.forget(target, version.file);
    return version;
  }

  /** What this World must change in the file now, or null for nothing. */
  private upkeep(
    target: ShareTarget,
    file: ShareDriversFile,
    tasks: readonly ShareTask[] | null,
  ): Upkeep | null {
    const renewed = new Map<string, string>();
    const terminals = file.terminals.flatMap((entry) => {
      const next = this.kept(target, entry, file.revision + 1, tasks);
      if (next.driver && next.driver !== entry.driver)
        renewed.set(next.terminal, next.driver.lease);
      return sharedTerminalIdle(next) ? [] : [next];
    });
    const changed =
      terminals.length !== file.terminals.length ||
      terminals.some((entry, index) => entry !== file.terminals[index]);
    return changed ? { terminals, renewed } : null;
  }

  /** One entry after this World's upkeep: the same object when unchanged. */
  private kept(
    target: ShareTarget,
    entry: SharedTerminal,
    revision: number,
    tasks: readonly ShareTask[] | null,
  ): SharedTerminal {
    const { driver, terminal } = entry;
    const lives = this.watch.live(target);
    const ended = lives !== null && !lives.has(terminal);
    if (driver?.by.world === this.world) {
      // A take in flight settles this entry itself, and may yet fail and
      // give the lock it had back: leave both to it.
      if (this.holds.taking(target, terminal)) return entry;
      const released = () => {
        const outcome = applyShareDriverAction(
          entry,
          driver.by,
          { kind: "release" },
          revision,
        );
        return "entry" in outcome ? outcome.entry : entry;
      };
      if (ended || this.holds.lease(target, terminal) !== driver.lease)
        return released();
      const live = lives?.get(terminal);
      // Not known now: neither renewed nor released, so it can only lapse.
      if (!tasks || !live) return entry;
      const occupant = sharedOccupant(tasks, terminal, live.agent);
      const outcome = applyShareDriverAction(
        entry,
        driver.by,
        { kind: "renew", lease: driver.lease, occupant },
        revision,
      );
      return "entry" in outcome ? outcome.entry : released();
    }
    const now = this.ports.now();
    const idle = !driver || this.lapsed(target, entry, now);
    if (!ended) return entry;
    const gone = this.seen.age(endedKey(target, entry), now);
    return idle && gone >= SHARE_RUN_GRACE_MS ? { terminal, revision } : entry;
  }

  /** Keep the sights of what the file still shows, and of ended terminals. */
  private forget(target: ShareTarget, file: ShareDriversFile): void {
    const lives = this.watch.live(target);
    this.seen.retain(
      targetKey(target),
      new Set(
        file.terminals.flatMap((entry) => [
          beatKey(target, entry) ?? "",
          ...(lives?.has(entry.terminal) ? [] : [endedKey(target, entry)]),
        ]),
      ),
    );
  }
}
