import type { CoreKeysResult, CoreSendResult } from "./delivery-params";
import { coreOccupantFingerprint } from "./occupant";
import { foregroundInputRefusal } from "../adapters/agent-input";
import type {
  ConnectionRuntime,
  ConnectionRuntimeContext,
  ReadyRuntimeLease,
} from "../connections/manager";
import type { ConnectionIdentity } from "../connections/types";
import {
  type CoreAttachHandlers,
  type CoreAttachment,
  type CoreCellSize,
  type CoreEventLine,
  type CoreRunParams,
  type CoreTerminalRecord,
  CoreClient,
  CoreIncompatibleError,
  CoreRpcError,
  type CoreRunRequest,
  type CoreServerStatus,
  CoreUnavailableError,
  CoreUnsupportedError,
  type CoreWriteMethod,
  type CoreKeyboard,
  type CoreWatch,
  CoreWatchRefusedError,
  type CoreWatchSink,
} from "./client";
import { cellCount } from "./watch-params";
import {
  type CoreEpoch,
  CoreFenceError,
  type CoreFenceView,
  CoreOperationFence,
} from "./fence";
import {
  type CoreMirrorLimits,
  CoreMirror,
  type CoreMirrorTerminal,
  DEFAULT_CORE_MIRROR_LIMITS,
} from "./mirror";
import {
  type CoreObservation,
  type CoreObservationStore,
  logoutStop,
  summarizeMirror,
} from "./observations";
import {
  connectUnixStream,
  type CoreByteStream,
  type CoreStreamConnector,
} from "./stream";
import {
  CoreDeskMemory,
  CoreRoomNames,
  CoreFirstSight,
  coreHidesAgent,
  coreRuntimeReader,
  coreTopology,
  nextCoreSummaryExpiry,
} from "./topology";
import {
  type ForegroundGroupReader,
  localForegroundGroups,
} from "./process-group";
import type { CoreTopologyDocument } from "./layout";
import {
  CORE_APP_DOCUMENT,
  type CoreAppLayout,
  CoreAppLayoutObserver,
  type CoreAppLayoutState,
} from "./app-layout";
import {
  type CoreAlert,
  CoreAttention,
  type SharedLabelChange,
} from "./shared-state";
import type { RuntimeReader } from "../adapters/runtime-ports";

/** How World reaches a core: never by starting one. */
export type CoreTransport<
  Endpoint extends string | CoreByteStream = string | CoreByteStream,
> = {
  /**
   * Re-reads the endpoint (core.lock) and returns a local socket path, or
   * the connected stream itself where no socket exists (a local Windows
   * core's relay).
   */
  open(signal: AbortSignal): Promise<Endpoint>;
  close(): Promise<void>;
};

export type CoreRuntimeOptions = {
  local?: boolean;
  identity: ConnectionIdentity;
  context: ConnectionRuntimeContext;
  transport: CoreTransport;
  observations: CoreObservationStore;
  /** Reports a failure of a ready runtime (EOF, liveness, lost ordering). */
  onFailure(error: Error): void;
  connect?: CoreStreamConnector;
  limits?: CoreMirrorLimits;
  /** World's own seen baseline, kept across this connection's reconnects. */
  firstSight?: CoreFirstSight;
  /** What World's views are built from changed (not every event does). */
  onReadModel?(): void;
  /** World's own layout of a core (M1), by its durable ID. */
  layout?(coreId: string): CoreTopologyDocument | null;
  /** Push decisions, kept across this connection's reconnects. */
  attention?: CoreAttention;
  /** An agent finished or needs you (Herdr's attention rule). */
  onAlerts?(
    alerts: CoreAlert[],
    terminals: CoreMirrorTerminal[],
    coreName: string,
    app: CoreAppLayout | null,
  ): void;
  livenessIntervalMs?: number;
  livenessTimeoutMs?: number;
  publishDelayMs?: number;
  now?: () => number;
  /**
   * Reads a foreground group's members on the host (process-group.ts). By
   * default a local core on Linux has one; a remote core has none.
   */
  foregroundGroups?: ForegroundGroupReader | null;
  /** How often a wrapper's group is read again while one leads a terminal. */
  groupRefreshMs?: number;
};

export type CoreConnectionRuntime = ConnectionRuntime & {
  readonly runtime: "herdr-core";
  readonly local: boolean;
  readonly signal: AbortSignal;
  readonly core: CoreFenceView & {
    readonly version: string | null;
    readonly mirror: CoreMirror;
  };
  /** World's read model: the TUI runtime's lists, from the mirror. */
  readonly operations: RuntimeReader;
  /**
   * Screen only (`lines: 0`). The fence's original lease, core process and
   * occupant must hold when the read is sent and again when its reply is
   * published; a reply that outlives them is refused, never returned.
   */
  readScreen(
    fence: CoreOperationFence<CoreConnectionRuntime>,
  ): Promise<Record<string, unknown>>;
  /** Legacy topology/checkout metadata, or null before a core is known. */
  layout(): CoreTopologyDocument | null;
  /**
   * Herdr's shared app layout as this connection last read it (`state`),
   * and the layout to show (`layout`: the current one, else the last good
   * one while it can't be read). Never a basis for an edit unless present.
   */
  readonly appLayout: {
    readonly state: CoreAppLayoutState;
    readonly layout: CoreAppLayout | null;
    refresh(): Promise<void>;
  };
  documentRead(
    fence: CoreOperationFence<CoreConnectionRuntime>,
  ): Promise<{ value: unknown; version: number }>;
  documentWrite(
    fence: CoreOperationFence<CoreConnectionRuntime>,
    value: unknown,
    version: number,
  ): Promise<{ version: number }>;
  keep(fence: CoreOperationFence<CoreConnectionRuntime>): Promise<void>;
  now(): number;
  /** World's layout of this core changed: re-read the read model. */
  layoutChanged(): void;
  /**
   * Writes, each under the authority its fence captured: the original lease,
   * core process and (for kill and label) occupant are checked right before
   * the request is sent and again when its reply is published. A refusal
   * before sending sends nothing; a refusal after it means core acted but
   * World no longer publishes or follows up (`CoreFenceError` at
   * `publication`). A lost reply is `CoreWriteUncertainError`.
   */
  offers(method: CoreWriteMethod): boolean;
  /** Harness files on core's host: `CoreClient.hostFiles`. */
  hostFiles: CoreClient["hostFiles"];
  inspect(
    fence: CoreOperationFence<CoreConnectionRuntime>,
  ): Promise<CoreTerminalRecord>;
  /**
   * Core answers `not_found` for the address: the terminal was removed
   * (core never reuses an address). Any other reply or error is not gone.
   */
  terminalGone(
    fence: CoreOperationFence<CoreConnectionRuntime>,
    address: string,
  ): Promise<boolean>;
  /** Not checked at publication: the caller checks before following up. */
  run(
    fence: CoreOperationFence<CoreConnectionRuntime>,
    request: CoreRunRequest,
  ): Promise<CoreTerminalRecord>;
  kill(fence: CoreOperationFence<CoreConnectionRuntime>): Promise<void>;
  /**
   * Hands a terminal World just started its per-launch file: core keeps it
   * beside the terminal (`terminal.put`) and removes it with the terminal,
   * and its path is typed as the line the launch waits for. When either
   * fails the terminal is ended, so nothing runs without its file; the
   * error says which step failed, never what the file holds.
   */
  launchFile(
    fence: CoreOperationFence<CoreConnectionRuntime>,
    address: string,
    file: { name: string; content: string },
  ): Promise<void>;
  /** Native answer/prompt delivery; fresh get and foreground check before send. */
  send(
    fence: CoreOperationFence<CoreConnectionRuntime>,
    text: string,
    beforeSubmit: () => Promise<boolean>,
    timeoutMs?: number,
    authorized?: () => boolean,
  ): Promise<{ status: string | null; turn: number; started: boolean | null }>;
  label(
    fence: CoreOperationFence<CoreConnectionRuntime>,
    labels: Record<string, string>,
  ): Promise<void>;
  /**
   * Watches the fenced terminal as an observer on this connection, with its
   * own credit. The fence's lease, core process and program must hold at
   * dispatch and when the reply is published; the caller re-checks them for
   * every frame it passes on.
   */
  watchTerminal(
    fence: CoreOperationFence<CoreConnectionRuntime>,
    sink: CoreWatchSink,
  ): Promise<CoreWatch>;
  /**
   * World's keyboard on the fenced terminal (`CoreClient.keyboard`): an
   * interactive viewer for input only. Lease, core process and program must
   * hold at dispatch and publication; the caller re-checks them before
   * every frame it sends. Refused where core offers no interactive attach.
   */
  keyboard(
    fence: CoreOperationFence<CoreConnectionRuntime>,
    size: CoreCellSize,
    ended: (reason: string) => void,
  ): Promise<CoreKeyboard>;
  /**
   * Session input (delivery.ts). Checked at dispatch only: the caller
   * decides what a reply that outlived its occupant means. `cancel` asks
   * core to drop a send it still holds.
   */
  send(
    fence: CoreOperationFence<CoreConnectionRuntime>,
    request: { text: string; force: boolean; onlyIfIdle?: boolean },
    options: { cancel: AbortSignal; timeoutMs?: number },
  ): Promise<CoreSendResult>;
  /** `control`: a key the person pressed (delivery.ts), not an answer key. */
  keys(
    fence: CoreOperationFence<CoreConnectionRuntime>,
    keys: readonly string[],
    control?: boolean,
  ): Promise<CoreKeysResult>;
  /**
   * Calls `listener` after every event or snapshot the mirror applies and
   * when the runtime fails or stops; returns the unsubscribe.
   */
  watch(listener: () => void): () => void;
  /**
   * Shares seen or favourite with Herdr's apps (`herdr.seen`,
   * `herdr.pinned`). `decide` reads the occupant's current record right
   * before the write and returns the change, or null to write nothing.
   * The fence must hold at dispatch; the write is never retried.
   */
  shareLabel(
    fence: CoreOperationFence<CoreConnectionRuntime>,
    decide: (
      record: CoreMirrorTerminal | undefined,
    ) => SharedLabelChange | null,
  ): Promise<"written" | "unchanged">;
  /** World's own float shells (`float-shell.ts`), each call fenced. */
  readonly shells: CoreShellControl;
};

/**
 * Start, view and end World's own shells. Every call holds its fence's lease
 * and core process at dispatch and publication; a reply that outlives them
 * is refused (an attach that outlived them is left again at once).
 */
export type CoreShellControl = {
  /** Whether the connected core offers run, attach and kill. */
  readonly offered: boolean;
  run(
    fence: CoreOperationFence<CoreConnectionRuntime>,
    params: CoreRunParams,
  ): Promise<CoreTerminalRecord>;
  attach(
    fence: CoreOperationFence<CoreConnectionRuntime>,
    address: string,
    size: CoreCellSize,
    handlers: CoreAttachHandlers,
  ): Promise<CoreAttachment>;
  /** Ends exactly the fenced occupant. */
  kill(
    fence: CoreOperationFence<CoreConnectionRuntime>,
  ): Promise<CoreTerminalRecord>;
};

/** Admits a screen read of `address` under `lease` and runs it fenced. */
export function readCoreScreen(
  lease: ReadyRuntimeLease<CoreConnectionRuntime>,
  address: string,
): Promise<Record<string, unknown>> {
  try {
    return lease.runtime.readScreen(CoreOperationFence.admit(lease, address));
  } catch (error) {
    return Promise.reject(error);
  }
}

export class CoreMirrorRetiredError extends CoreUnavailableError {
  constructor(reason: string) {
    super(`herdr-core observation lost ordering (${reason}); reacquiring`);
    this.name = "CoreMirrorRetiredError";
  }
}

export function createCoreConnectionRuntime(
  options: CoreRuntimeOptions,
): CoreConnectionRuntime {
  const now = options.now ?? Date.now;
  const connect = options.connect ?? connectUnixStream;
  const identity = { ...options.identity };
  const mirror = new CoreMirror(options.limits ?? DEFAULT_CORE_MIRROR_LIMITS);
  const firstSight = options.firstSight ?? new CoreFirstSight();
  const attention = options.attention ?? new CoreAttention();
  /** Alerts go out only from the current generation's ordered mirror. */
  const alert = (alerts: CoreAlert[]) => {
    if (!alerts.length || !options.context.isCurrent()) return;
    options.onAlerts?.(
      alerts,
      mirror.terminals(),
      coreSummary?.name ?? "herdr-core",
      appLayout.layout,
    );
  };
  /**
   * Every terminal World sees, as it first sees it (World's own seen rule),
   * and every change of a program's word (push), after the mirror applied it.
   */
  const sight = (
    line: CoreEventLine | null,
    terminals?: readonly unknown[],
  ) => {
    const coreId = epoch?.coreId;
    if (!coreId) return;
    if (terminals || line?.method === "missed") {
      firstSight.observe(
        coreId,
        terminals ??
          (line as { params: { terminals: unknown[] } }).params.terminals,
      );
      return alert(attention.cut(coreId, mirror.terminals()));
    }
    if (line?.method !== "event") return;
    const { type, terminal, data } = line.params;
    if (type === "created" || type === "restarted")
      firstSight.observe(coreId, [data]);
    else if (type === "removed" && typeof terminal === "string")
      firstSight.forget(terminal);
    if (typeof terminal === "string" && !line.params.machine)
      alert(attention.event(coreId, type, terminal, mirror.terminal(terminal)));
  };
  const abort = new AbortController();
  let client: CoreClient | null = null;
  let epoch: CoreEpoch | null = null;
  let version: string | null = null;
  let coreSummary: CoreObservation["core"] = null;
  // Core checks lingering in the background (null until its first check,
  // then about every minute), so World re-reads it with every liveness poll.
  let stopsAtLogout: CoreObservation["stops_at_logout"] = null;
  let ready = false;
  let failed = false;
  let stopped = false;
  let liveness: ReturnType<typeof setInterval> | null = null;
  let publishTimer: ReturnType<typeof setTimeout> | null = null;
  let lastPublished = "";
  let stopTask: Promise<void> | null = null;
  const watchers = new Set<() => void>();
  const notify = () => {
    for (const listener of [...watchers]) {
      try {
        listener();
      } catch {
        // A watcher's failure never stops the mirror.
      }
    }
  };

  const publish = (force = false) => {
    if (!options.context.isCurrent() && !force) return;
    const observation = summarizeMirror(
      mirror,
      coreSummary,
      now(),
      stopsAtLogout,
    );
    // Time and cursor move on every event; publish only what a person sees.
    const key = JSON.stringify({ ...observation, observed_ms: 0, cursor: 0 });
    if (!force && key === lastPublished) return;
    lastPublished = key;
    options.observations.publish(identity.id, observation);
  };
  // Labels, turns and folders shape Town and Needs you but not the
  // Connections page: World re-reads whenever its own rows would differ.
  let lastReadModel = "";
  let expiryTimer: ReturnType<typeof setTimeout> | null = null;
  // Core sends no event when a wrapper's agent starts or ends inside its
  // group, so World reads the group again while a wrapper leads a terminal.
  const foregroundGroup =
    options.foregroundGroups === undefined
      ? options.local
        ? localForegroundGroups()
        : undefined
      : (options.foregroundGroups ?? undefined);
  let groupTimer: ReturnType<typeof setTimeout> | null = null;
  // Which agent process each desk had, so one that exits walks away and its
  // report is not lent to the next program (topology.ts).
  const desks = new CoreDeskMemory();
  // Each unnamed space's derived name, so it holds while agents come and go.
  const roomNames = new CoreRoomNames();
  const layout = () =>
    epoch ? (options.layout?.(epoch.coreId) ?? null) : null;
  // Herdr's shared app layout, read on this connection's own client only:
  // at the start, after each local doc event and after each recovery cut.
  // A reconnect is a new runtime with a new observer; a reply that outlives
  // this one, or that a newer change overtook, never publishes.
  const appLayout = new CoreAppLayoutObserver({
    read: () =>
      client
        ? client.docGet(CORE_APP_DOCUMENT)
        : Promise.reject(
            new CoreUnavailableError("herdr-core is not connected"),
          ),
    current: () => !failed && !stopped && options.context.isCurrent(),
    changed: () => {
      readModelChanged();
      notify();
    },
  });
  const appUnavailable = () => appLayout.state.kind === "unavailable";
  const readModelChanged = () => {
    if (!options.context.isCurrent() || !mirror.baselined) return;
    const at = now();
    const terminals = mirror.terminals();
    const key = JSON.stringify(
      coreTopology(terminals, coreSummary?.name ?? "herdr-core", {
        firstSight,
        world: layout(),
        app: appLayout.layout,
        appUnavailable: appUnavailable(),
        coreId: epoch?.coreId,
        occupancy: (address) => mirror.occupancy(address),
        now: at,
        foregroundGroup,
        desks,
        roomNames,
      }),
    );
    if (groupTimer) clearTimeout(groupTimer);
    groupTimer = null;
    if (
      foregroundGroup &&
      !failed &&
      !stopped &&
      terminals.some(
        (record) =>
          !record.remote && record.state === "live" && coreHidesAgent(record),
      )
    )
      groupTimer = setTimeout(
        readModelChanged,
        options.groupRefreshMs ?? 1_000,
      );
    // A summary disappears when it expires, with no event to say so.
    if (expiryTimer) clearTimeout(expiryTimer);
    expiryTimer = null;
    const expiry = epoch
      ? nextCoreSummaryExpiry(epoch.coreId, terminals, at)
      : null;
    if (expiry !== null && !failed && !stopped)
      expiryTimer = setTimeout(
        readModelChanged,
        Math.min(Math.max(expiry - at + 1, 1), 2 ** 31 - 1),
      );
    if (key === lastReadModel) return;
    lastReadModel = key;
    options.onReadModel?.();
  };
  const schedulePublish = () => {
    if (publishTimer) return;
    publishTimer = setTimeout(() => {
      publishTimer = null;
      if (failed || stopped) return;
      publish();
      readModelChanged();
    }, options.publishDelayMs ?? 200);
  };

  /** The last facts stay visible as stale; the newest generation owns them. */
  const withdraw = () => {
    mirror.retire("disconnected");
    if (publishTimer) clearTimeout(publishTimer);
    publishTimer = null;
    if (mirror.baselined) publish(true);
    else options.observations.markStale(identity.id, "disconnected");
  };

  const fail = (error: Error) => {
    if (failed || stopped) return;
    failed = true;
    appLayout.retire();
    abort.abort(error);
    withdraw();
    client?.close(error.message);
    notify();
    if (ready && options.context.isCurrent()) options.onFailure(error);
  };

  const checkStatus = (status: CoreServerStatus) => {
    if (!epoch || status?.core?.id !== epoch.coreId || status.pid !== epoch.pid)
      throw new CoreUnavailableError("herdr-core was replaced");
    const logout = logoutStop(status);
    if (JSON.stringify(logout) === JSON.stringify(stopsAtLogout)) return;
    stopsAtLogout = logout;
    if (ready && !failed && !stopped) publish();
  };

  async function startTransport() {
    if (stopped) throw new Error("connection runtime is disposed");
    const endpoint = await options.transport.open(abort.signal);
    abort.signal.throwIfAborted();
    const stream =
      typeof endpoint === "string"
        ? await connect(endpoint, abort.signal).catch((error) => {
            throw new CoreUnavailableError("herdr-core is not running", {
              cause: error,
            });
          })
        : endpoint;
    const opened = await CoreClient.open(stream, {
      onClosed: (error) => fail(error),
    });
    client = opened;
    if (stopped) {
      opened.close();
      throw new Error("connection runtime is disposed");
    }
    const status = await opened.status();
    if (status?.core?.id !== opened.hello.core.id)
      throw new CoreIncompatibleError("core identity differs between calls");
    epoch = {
      coreId: opened.hello.core.id,
      pid: status.pid,
      startedMs: now() - status.uptime_ms,
    };
    version = opened.hello.version;
    stopsAtLogout = logoutStop(status);
    coreSummary = {
      id: opened.hello.core.id,
      name: opened.hello.core.name,
      version: opened.hello.version,
      pid: status.pid,
    };
  }

  /** A cut the app layout may have changed across: read it again. */
  function appLayoutCue(line: CoreEventLine) {
    if (line.method === "missed") {
      void appLayout.refresh();
      return;
    }
    if (line.method !== "event" || line.params.type !== "doc") return;
    // A linked machine's document is its own, never this core's layout.
    if (line.params.machine) return;
    const data = line.params.data as Record<string, unknown> | undefined;
    if (!data || data.machine || data.name !== CORE_APP_DOCUMENT) return;
    appLayout.docEvent(data.version);
  }

  async function startBackground() {
    const current = client;
    if (!current || stopped) throw new Error("connection runtime is disposed");
    await current.subscribe({
      baseline: (seq, terminals) => {
        if (!mirror.baseline(seq, terminals))
          throw new CoreMirrorRetiredError(mirror.retired ?? "baseline");
        sight(null, terminals);
      },
      line: (line) => {
        const outcome = mirror.apply(line);
        if (outcome === "applied") sight(line);
        if (outcome === "retired") {
          // Ordering is lost: stop acting, keep facts, reacquire afresh.
          fail(new CoreMirrorRetiredError(mirror.retired ?? "gap"));
          return;
        }
        if (outcome === "applied") {
          appLayoutCue(line);
          schedulePublish();
          notify();
        }
      },
      end: (error) => fail(error),
    });
    if (failed) throw new CoreMirrorRetiredError(mirror.retired ?? "closed");
    // The layout as of this baseline, before the views first see the core;
    // a read that fails leaves it unavailable, never absent.
    await appLayout.refresh();
    if (failed) throw new CoreMirrorRetiredError(mirror.retired ?? "closed");
    ready = true;
    publish(true);
    readModelChanged();
    const interval = options.livenessIntervalMs ?? 10_000;
    liveness = setInterval(() => {
      if (failed || stopped) return;
      current
        .status(options.livenessTimeoutMs ?? 5_000)
        .then(checkStatus)
        .catch((error: Error) =>
          fail(
            new CoreUnavailableError(
              `herdr-core stopped answering: ${error.message}`,
            ),
          ),
        );
    }, interval);
  }

  async function readScreen(fence: CoreOperationFence<CoreConnectionRuntime>) {
    // Another runtime's authority never dispatches through this one.
    if (fence.lease.runtime !== self || !fence.occupant)
      throw new CoreFenceError("dispatch", "lease");
    const current = client;
    if (!current) throw new CoreFenceError("dispatch", "not-actionable");
    fence.check("dispatch");
    const screen = await current.readScreen(fence.occupant.address);
    fence.check("publication");
    return screen;
  }

  async function write<T>(
    fence: CoreOperationFence<CoreConnectionRuntime>,
    needsOccupant: boolean,
    send: (client: CoreClient) => Promise<T>,
    publish = true,
  ): Promise<T> {
    if (fence.lease.runtime !== self || (needsOccupant && !fence.occupant))
      throw new CoreFenceError("dispatch", "lease");
    const current = client;
    if (!current) throw new CoreFenceError("dispatch", "not-actionable");
    fence.check("dispatch");
    const result = await send(current);
    if (publish) fence.check("publication");
    return result;
  }

  async function watchTerminal(
    fence: CoreOperationFence<CoreConnectionRuntime>,
    sink: CoreWatchSink,
  ) {
    if (fence.lease.runtime !== self || !fence.occupant)
      throw new CoreFenceError("dispatch", "lease");
    const current = client;
    if (!current) throw new CoreFenceError("dispatch", "not-actionable");
    fence.check("dispatch", "program");
    const address = fence.occupant.address;
    const record = mirror.terminal(address);
    const watch = await current.watch(
      address,
      { cols: cellCount(record?.cols, 80), rows: cellCount(record?.rows, 24) },
      sink,
    );
    try {
      fence.check("publication", "program");
    } catch (error) {
      watch.detach();
      throw error;
    }
    return watch;
  }

  async function keyboard(
    fence: CoreOperationFence<CoreConnectionRuntime>,
    size: CoreCellSize,
    ended: (reason: string) => void,
  ) {
    if (fence.lease.runtime !== self || !fence.occupant)
      throw new CoreFenceError("dispatch", "lease");
    const current = client;
    if (!current) throw new CoreFenceError("dispatch", "not-actionable");
    if (!current.offersKeyboard)
      throw new CoreWatchRefusedError(
        `core ${current.hello.version} cannot take typing from World`,
      );
    fence.check("dispatch", "program");
    const keys = await current.keyboard(fence.occupant.address, size, ended);
    try {
      fence.check("publication", "program");
    } catch (error) {
      keys.detach();
      throw error;
    }
    return keys;
  }

  async function shareLabel(
    fence: CoreOperationFence<CoreConnectionRuntime>,
    decide: (
      record: CoreMirrorTerminal | undefined,
    ) => SharedLabelChange | null,
  ): Promise<"written" | "unchanged"> {
    if (fence.lease.runtime !== self || !fence.occupant)
      throw new CoreFenceError("dispatch", "lease");
    const current = client;
    if (!current) throw new CoreFenceError("dispatch", "not-actionable");
    fence.check("dispatch");
    // Re-read: the mirror is current up to the last event core sent.
    const address = fence.occupant.address;
    const change = decide(mirror.terminal(address));
    if (!change) return "unchanged";
    await current.shareLabel(address, change);
    return "written";
  }

  /** The current client, under a fence that belongs to this runtime. */
  const dispatchThrough = (
    fence: CoreOperationFence<CoreConnectionRuntime>,
  ): CoreClient => {
    if (fence.lease.runtime !== self)
      throw new CoreFenceError("dispatch", "lease");
    const current = client;
    if (!current || !current.offersFloatShells)
      throw new CoreFenceError("dispatch", "not-actionable");
    fence.check("dispatch");
    return current;
  };
  const shells: CoreShellControl = {
    get offered() {
      return client?.offersFloatShells === true;
    },
    async run(fence, params) {
      const record = await dispatchThrough(fence).runShell(params);
      fence.check("publication");
      return record;
    },
    async attach(fence, address, size, handlers) {
      const attachment = await dispatchThrough(fence).attach(
        address,
        size,
        handlers,
      );
      try {
        fence.check("publication");
      } catch (error) {
        attachment.detach();
        throw error;
      }
      return attachment;
    },
    async kill(fence) {
      if (!fence.occupant)
        throw new CoreFenceError("dispatch", "occupant-gone");
      const record = await dispatchThrough(fence).kill(fence.occupant.address);
      return record;
    },
  };

  function stop() {
    if (stopTask) return stopTask;
    stopped = true;
    appLayout.retire();
    abort.abort(new Error("connection runtime retired"));
    if (liveness) clearInterval(liveness);
    if (expiryTimer) clearTimeout(expiryTimer);
    if (groupTimer) clearTimeout(groupTimer);
    if (!failed) withdraw();
    client?.close("connection runtime retired");
    notify();
    stopTask = options.transport.close().catch(() => undefined);
    return stopTask;
  }

  const view = {
    get epoch() {
      return epoch;
    },
    get actionable() {
      return ready && !failed && !stopped && mirror.actionable;
    },
    get version() {
      return version;
    },
    mirror,
    terminal: (address: string) => mirror.terminal(address),
    occupancy: (address: string) => mirror.occupancy(address),
  };
  const inspectInput = async (current: CoreClient, address: string) => {
    try {
      return await current.getTerminal(address);
    } catch (error) {
      throw new Error(
        "agent_input_unavailable: The terminal could not be checked. Try again shortly. Nothing was sent.",
        { cause: error },
      );
    }
  };
  const checkInput = (record: CoreTerminalRecord) => {
    const reason = foregroundInputRefusal(record.foreground);
    if (reason) throw new Error(`agent_not_ready: ${reason}`);
  };
  const self: CoreConnectionRuntime = {
    identity,
    runtime: "herdr-core",
    local: options.local === true,
    signal: abort.signal,
    core: view,
    operations: coreRuntimeReader({
      mirror,
      get actionable() {
        return view.actionable;
      },
      coreName: () => coreSummary?.name ?? "herdr-core",
      firstSight,
      world: layout,
      app: () => appLayout.layout,
      appUnavailable,
      coreId: () => epoch?.coreId ?? null,
      now,
      foregroundGroup,
      desks,
      roomNames,
    }),
    readScreen,
    layout,
    appLayout: {
      refresh: () => appLayout.refresh(),
      get state() {
        return appLayout.state;
      },
      get layout() {
        return appLayout.layout;
      },
    },
    layoutChanged: () => readModelChanged(),
    now,
    documentRead: (fence) =>
      write(fence, false, (current) => current.docGet(CORE_APP_DOCUMENT)),
    documentWrite: (fence, value, version) =>
      write(fence, false, (current) =>
        current.docSet(CORE_APP_DOCUMENT, value, version),
      ),
    keep: (fence) =>
      write(fence, true, async (current) => {
        await current.keep(fence.occupant!.address);
      }),
    offers: (method) => client?.offers(method) ?? false,
    hostFiles: (method, params, timeoutMs) =>
      client
        ? client.hostFiles(method, params, timeoutMs)
        : Promise.reject(
            new CoreUnavailableError("herdr-core is not connected"),
          ),
    inspect: (fence) =>
      write(fence, true, (current) =>
        current.getTerminal(fence.occupant!.address),
      ),
    terminalGone: (fence, address) =>
      write(fence, false, (current) =>
        current.getTerminal(address).then(
          () => false,
          (error) =>
            error instanceof CoreRpcError && error.kind === "not_found",
        ),
      ),
    // A started program exists whatever happens next: its record is returned
    // and the caller decides what it may still publish.
    run: (fence, request) =>
      write(fence, false, (current) => current.run(request), false),
    kill: (fence) =>
      write(fence, true, async (current) => {
        await current.kill(fence.occupant!.address);
      }),
    launchFile: (fence, address, file) =>
      write(fence, false, async (current) => {
        const end = (step: string) => async (error: unknown) => {
          await current.kill(address).catch(() => undefined);
          throw new Error(
            `herdr-core could not ${step}, so the agent was ended: ${(error as Error).message}`,
          );
        };
        const put = await current
          .put(address, file.name, new TextEncoder().encode(file.content))
          .catch(end("keep its MCP file"));
        const path = put.path;
        if (
          typeof path !== "string" ||
          !path.startsWith("/") ||
          /[\x00-\x1f\x7f]/.test(path)
        )
          await end("keep its MCP file")(new Error("no file path came back"));
        await current
          .sendText(address, path as string, { force: true, timeoutMs: 15_000 })
          .catch(end("hand it its MCP file"));
      }),
    send: async (
      fence,
      request: string | { text: string; force: boolean; onlyIfIdle?: boolean },
      options:
        | (() => Promise<boolean>)
        | { cancel: AbortSignal; timeoutMs?: number },
      timeoutMs?: number,
      authorized?: () => boolean,
    ) => {
      if (typeof request !== "string")
        return write(
          fence,
          true,
          async (current) => {
            checkInput(await inspectInput(current, fence.occupant!.address));
            fence.check("dispatch");
            return current.sendText(fence.occupant!.address, request.text, {
              ...(options as { cancel: AbortSignal; timeoutMs?: number }),
              force: request.force,
              onlyIfIdle: request.onlyIfIdle,
            });
          },
          false,
        );
      const text = request;
      const beforeSubmit = options as () => Promise<boolean>;
      if (!self.offers("terminal.send"))
        throw new CoreUnsupportedError(
          view.version ?? "unknown",
          "terminal.send",
        );
      if (fence.lease.runtime !== self || !fence.occupant)
        throw new CoreFenceError("dispatch", "lease");
      fence.check("dispatch");
      const current = client;
      if (!current) throw new CoreFenceError("dispatch", "not-actionable");
      const expected = coreOccupantFingerprint(
        fence.occupant.coreId,
        view.terminal(fence.occupant.address)!,
      );
      if (!(await beforeSubmit()))
        throw new CoreFenceError("dispatch", "lease");
      // Core resolves current OS foreground in get. Never use a history read,
      // forced send, caller, or a harness side channel. The queue race after
      // this check belongs to core (Q3).
      const record = await inspectInput(current, fence.occupant.address);
      checkInput(record);
      fence.check("dispatch");
      if (
        coreOccupantFingerprint(fence.occupant.coreId, record) !== expected ||
        record.state !== "live"
      )
        throw new CoreFenceError("dispatch", "occupant-replaced");
      const foreground = record.foreground as
        | { pid?: number; name?: string }
        | undefined;
      if (
        foreground?.pid !== fence.occupant.foreground?.pid ||
        foreground?.name !== fence.occupant.foreground?.name
      )
        throw new CoreFenceError("dispatch", "foreground-changed");
      if (authorized && !authorized())
        throw new CoreFenceError("dispatch", "lease");
      const cancel = new AbortController();
      const stopWatching = self.watch(() => {
        try {
          fence.check("dispatch");
          const now = view.terminal(fence.occupant!.address);
          if (!now || foregroundInputRefusal(now.foreground)) cancel.abort();
        } catch {
          cancel.abort();
        }
      });
      try {
        const result = await current.sendText(
          fence.occupant.address,
          text,
          timeoutMs ?? 15_000,
          cancel.signal,
        );
        fence.check("publication");
        return result;
      } finally {
        stopWatching();
      }
    },
    label: (fence, labels) =>
      write(fence, true, async (current) => {
        await current.label(fence.occupant!.address, labels);
      }),
    watchTerminal,
    keyboard,
    shareLabel,
    shells,
    keys: (fence, keys, control = false) =>
      write(
        fence,
        true,
        async (current) => {
          checkInput(await inspectInput(current, fence.occupant!.address));
          fence.check("dispatch");
          return current.keys(fence.occupant!.address, keys, control);
        },
        false,
      ),
    watch: (listener) => {
      watchers.add(listener);
      return () => watchers.delete(listener);
    },
    startTransport,
    startBackground,
    stop,
  };
  return self;
}
