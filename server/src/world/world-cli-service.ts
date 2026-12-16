import {
  identifyCoreAsker,
  type CoreAnswerConnections,
} from "../herdr-core/ask-recipient";
import { createAskRecipients, type AnswerLease } from "./ask-recipient";
import type { CoreCallerSource } from "./world-cli-actor";
import { createAnswerRecorder } from "./answer-record";
import { createAnswerDispatcher } from "./answer-dispatch";
import {
  ANSWER_DELIVERY_VERB,
  answeringAgent,
  herdrRecipient,
  type AnswerActor,
  answeredBy,
} from "./ask-delivery-types";
import { randomBytes } from "node:crypto";
import { handleWorldCliEndpoint } from "../http/world-cli-endpoint";
import {
  answerAsk,
  CliError,
  createWorldCli,
  dismissAsk,
  type WorldCliDeps,
} from "./world-cli";
import { type CliActor, type LedgerStore } from "./world-ledger";
import type { OutsideAsks } from "./shared-ask";
import { handleAskPeerRequest, type AskPeers } from "./ask-peers";
import { createAttentionDispatcher } from "./attention-dispatch";
import { ownerAlertConnection } from "./owner-alert-connection";
import type {
  StoragePorts,
  WorldLedgerStorage,
} from "../storage/world-protocol";
import type { WorldSnapshotResult } from "./snapshot";
import type { WorldSourcesSnapshot } from "../../../shared/worldSources";
import { runGroupMove } from "./group-move";
import { clearHistory, historyPage } from "./world-history";
import type { TownMoveContext } from "./town-move";
import type { FeatureApis } from "../features/cli-contract";

/**
 * The agent CLI inside the running service: its ledger, the notices World's
 * pages get when it changes, the `/api/world/cli` route, and the
 * methods pages call for questions (`world.asks.get`, `world.ask.answer`,
 * `world.ask.dismiss`).
 */
/** A ready runtime of one connection, as the connection manager leases it. */
type Lease = AnswerLease;

export function createWorldCliService(deps: {
  features?: FeatureApis;
  elements?: import("./board-element-service").BoardElementService;
  core?(): CoreAnswerConnections | CoreCallerSource | null;
  ledger(): LedgerStore;
  attention?(): WorldLedgerStorage["outbox"];
  effects?(): WorldLedgerStorage["effects"];
  scheduler?: StoragePorts["scheduler"];
  now(): number;
  incarnation?: string;
  clock?: StoragePorts["clock"];
  board(): TownMoveContext["board"];
  /** Read when a call arrives, so the service may be built first. */
  connections(): {
    list(): { id: string }[];
    readyRuntimeLease(id: string): Lease | null | undefined;
    defaultId(): string | null;
  };
  snapshots(): {
    snapshot(params: Record<string, never>): Promise<WorldSnapshotResult>;
  } | null;
  sources?(): Promise<WorldSourcesSnapshot>;
  townMoveQueues: TownMoveContext["queues"];
  /** Colour, status and look through World's commands (world-commands.ts). */
  appearance?: WorldCliDeps["appearance"];
  /** A setting change's undo through World's setting commands. */
  undoSetting?: WorldCliDeps["undoSetting"];
  publishBoard(revision: number): void;
  /** Send one control line to every connected page. */
  broadcast(line: string): void;
  /**
   * Owner questions held by other World instances on the same runtime
   * (#1152), and the runtime keys a new local question is recorded with.
   */
  peers?(): AskPeers | null;
  askRuntimes?(asker: CliActor): string[];
  /** This World's name, as alerts and sibling Worlds show it. */
  homeName?(): string;
  /**
   * The Herdr connection that alerts the owner for a herdr-core or unplaced
   * asker (owner-alert-connection.ts); absent: the default connection when it
   * is a Herdr one.
   */
  ownerAlertConnection?(): string | null;
}) {
  const board: TownMoveContext["board"] = {
    get: () => deps.board().get(),
    patch: (ops) => deps.board().patch(ops),
    patchIf: (revision, ops) => deps.board().patchIf(revision, ops),
    captureColorChanges: () => deps.board().captureColorChanges(),
    captureAppearanceChanges: () => deps.board().captureAppearanceChanges(),
  };
  const ledger = () => deps.ledger();
  const now = () => deps.now();
  // Ends the calls that wait for an answer, so the service can stop.
  const stopped = new AbortController();
  const incarnation = deps.incarnation ?? randomBytes(16).toString("base64url");
  let dispatcher: ReturnType<typeof createAttentionDispatcher> | undefined;
  let answerDispatcher: ReturnType<typeof createAnswerDispatcher> | undefined;
  let deliveryRevision = 0;
  const recipients = createAskRecipients({
    connections: deps.connections,
    core: deps.core,
    clock: deps.clock ?? { now, monotonic: () => performance.now() },
    incarnation,
  });
  const recordAnswer = deps.attention
    ? createAnswerRecorder({ ledger, recipients, now })
    : undefined;
  const publishDelivery = () =>
    deps.broadcast(
      JSON.stringify({
        control: {
          type: "world_ask_delivery_changed",
          revision: ++deliveryRevision,
          incarnation,
        },
      }),
    );
  const deliveryPage = async (after?: string) => {
    const revision = deliveryRevision;
    const page = (await deps
      .attention?.()
      .notices(ANSWER_DELIVERY_VERB.name, after, 60)) ?? {
      entries: [],
      checks: 0,
      waiting: 0,
      connections: {},
    };
    const entries = page.entries;
    return {
      revision,
      incarnation,
      counts: {
        checks: page.checks,
        waiting: page.waiting,
        connections: page.connections,
      },
      deliveries: entries.flatMap((entry) => {
        const ask = ledger().ask(entry.record_id);
        return ask
          ? [
              {
                ask,
                delivery: ask.delivery?.answer,
                can_resend:
                  !ask.withdrawn &&
                  herdrRecipient(ask.recipient) &&
                  ["uncertain", "refused"].includes(entry.state),
              },
            ]
          : [];
      }),
      next: entries.length === 60 ? entries.at(-1)!.id : null,
    };
  };
  // This query includes attention evidence as well as domain mutations.
  let queryRevision = ledger().get().revision;
  let outside: OutsideAsks | null = null;
  /** Where a question was asked, beyond its runtimes: a shared container's instance. */
  let provenance: ((asker: CliActor) => string[]) | null = null;
  const openAsks = () => {
    const local = ledger().openAsks();
    const peers = [
      ...(deps.peers?.()?.list() ?? []),
      ...(outside?.list() ?? []),
    ];
    return {
      ...local,
      asks: [...local.asks, ...peers],
      revision: queryRevision,
    };
  };
  /** Pages fetch the open questions only when `asks` says they changed. */
  const publishLedger = (revision: number, asks = false, wake = true) => {
    queryRevision = Math.max(queryRevision + 1, revision);
    deps.broadcast(
      JSON.stringify({
        control: {
          type: "world_ledger_changed",
          revision: queryRevision,
          ...(asks ? { asks: true } : {}),
        },
      }),
    );
    if (wake) {
      void dispatcher?.wake();
      void answerDispatcher?.wake();
    }
  };
  if (deps.attention) {
    if (!deps.incarnation)
      throw new Error("Attention storage needs its storage incarnation");
    if (!deps.effects)
      throw new Error("Attention storage needs its effect store");
    if (!deps.scheduler)
      throw new Error("Attention storage needs the service scheduler");
    dispatcher = createAttentionDispatcher({
      outbox: deps.attention,
      effects: deps.effects,
      scheduler: deps.scheduler,
      clock: deps.clock ?? {
        now,
        monotonic: () => performance.now(),
      },
      incarnation,
      ledger,
      hasConnection: (id) =>
        deps
          .connections()
          .list()
          .some((entry) => entry.id === id),
      lease: (id) => {
        const lease = deps.connections().readyRuntimeLease(id);
        return (
          lease && {
            connectionId: lease.connectionId,
            generation: lease.generation,
            isCurrent: () => lease.isCurrent(),
            call: (method, params, beforeSend) =>
              lease.runtime.tui.call(method, params, 5000, beforeSend),
          }
        );
      },
      changed: () => publishLedger(ledger().get().revision, true, false),
      log: (message) => console.warn(message),
      homeName: deps.homeName,
    });
  }
  if (deps.attention && deps.scheduler)
    answerDispatcher = createAnswerDispatcher({
      ledger,
      effects: deps.effects!,
      incarnation,
      recipients,
      scheduler: deps.scheduler,
      clock: deps.clock ?? { now, monotonic: () => performance.now() },
      changed: publishDelivery,
      log: (message) => console.warn(message),
    });
  const cli = createWorldCli({
    features: deps.features,
    identifyCore: async (terminal, locate) => {
      const core = deps.core?.();
      return core && "list" in core
        ? identifyCoreAsker(core, terminal, locate)
        : undefined;
    },
    recordAnswer: recordAnswer
      ? async (id, text, actor, recheck) => {
          const revision = await recordAnswer(
            id,
            text,
            answeringAgent(actor),
            recheck,
          );
          publishDelivery();
          return revision;
        }
      : undefined,
    captureRecipient: deps.attention ? recipients.capture : undefined,
    askRuntimes: (asker) => [
      ...(deps.askRuntimes?.(asker) ?? []),
      ...(provenance?.(asker) ?? []),
    ],
    acknowledgeAnswer: async (id, occurrence, attempt, actor, recheck) => {
      const entry = (await deps.attention?.().forRecord(id))?.find(
        (entry) => entry.kind === ANSWER_DELIVERY_VERB.name,
      );
      if (!entry)
        throw new CliError("not_found", "No retained answer delivery");
      recheck?.();
      const acknowledged = await deps.attention!().acknowledge(
        entry.id,
        occurrence,
        attempt,
        actor,
      );
      if (!acknowledged)
        throw new CliError(
          "refused",
          "Only the verified original asker can acknowledge this exact answer",
        );
      publishDelivery();
      return { acknowledged: true };
    },
    board,
    elements: deps.elements,
    get ledger() {
      return ledger();
    },
    ledgerReceipt: deps.attention
      ? (recordId) => {
          const committed = ledger().get();
          return [
            ...committed.asks,
            ...committed.changes,
            ...committed.results,
          ].some((record) => record.id === recordId)
            ? `world-ledger:${committed.revision}:${recordId}`
            : undefined;
        }
      : undefined,
    // Herdr on this machine can be checked for the caller's processes.
    hosts: () =>
      deps
        .connections()
        .list()
        .flatMap((status) => {
          const lease = deps.connections().readyRuntimeLease(status.id);
          if (!lease?.isCurrent()) return [];
          return [
            {
              connection_id: lease.connectionId,
              generation: lease.generation,
              local: !lease.runtime.sshHost(),
              call: (
                method: string,
                params: Record<string, unknown>,
                recheck?: () => void,
              ) =>
                lease.runtime.tui.call(method, params, 5_000, () => {
                  if (stopped.signal.aborted)
                    throw new CliError(
                      "refused",
                      "verb authorization was revoked",
                    );
                  recheck?.();
                  if (!lease.isCurrent())
                    throw new CliError(
                      "unavailable",
                      "connection changed during command",
                    );
                }),
            },
          ];
        }),
    core: () => {
      const core = deps.core?.();
      return core && "hosts" in core ? core : null;
    },
    defaultConnectionId: () => deps.connections().defaultId(),
    ownerAlertConnectionId: () =>
      deps.ownerAlertConnection
        ? deps.ownerAlertConnection()
        : ownerAlertConnection(
            deps.connections().list(),
            deps.connections().defaultId(),
            new Map(),
          ),
    snapshot: async () => {
      const snapshots = deps.snapshots();
      if (!snapshots) throw new Error("World snapshot service is unavailable");
      return snapshots.snapshot({});
    },
    sources: deps.sources,
    appearance: deps.appearance,
    undoSetting: deps.undoSetting,
    groupMove: (request, recheck) => {
      const lease = deps.connections().readyRuntimeLease(request.connection_id);
      if (
        !lease?.isCurrent() ||
        lease.connectionId !== request.connection_id ||
        lease.generation !== request.generation
      )
        throw new CliError(
          "refused",
          "The selected host reconnected. Read Groups again.",
        );
      return runGroupMove(
        {
          connectionId: lease.connectionId,
          generation: lease.generation,
          isCurrent: () => {
            recheck?.();
            return lease.isCurrent();
          },
          call: (method, params) =>
            lease.runtime.tui.call(method, params, 10_000, () => {
              recheck?.();
              if (!lease.isCurrent())
                throw new CliError(
                  "refused",
                  "The selected host reconnected. Read Groups again.",
                );
            }),
          queues: deps.townMoveQueues,
          board: {
            ...board,
            patch: (ops) => {
              recheck?.();
              return board.patch(ops);
            },
          },
          publishBoard: deps.publishBoard,
          onFollowError: () =>
            console.warn(
              "Group move completed; Board following could not be reconciled",
            ),
        },
        request,
      );
    },
    publishBoard: deps.publishBoard,
    publishLedger,
    now,
    signal: stopped.signal,
    incarnation,
  });
  /**
   * The owner, or the other person in a share, answers or dismisses a
   * question this World holds; `recheck` runs again right before the write.
   */
  async function closeAs(
    actor: Exclude<AnswerActor, { kind: "agent" }>,
    id: string,
    close: { answer: string } | { allFromAsker: boolean },
    recheck?: () => void,
  ) {
    const by = answeredBy(actor);
    try {
      publishLedger(
        await ("answer" in close
          ? recordAnswer
            ? recordAnswer(id, close.answer, actor, recheck)
            : answerAsk(ledger(), id, close.answer, by, now(), recheck)
          : dismissAsk(ledger(), id, by, now(), close.allFromAsker, recheck)),
        true,
      );
      if ("answer" in close) publishDelivery();
    } catch (error) {
      throw error instanceof CliError ? new Error(error.message) : error;
    }
  }
  return {
    /** The open questions, this World's and its siblings' (`needs_you`). */
    openAsks: () => openAsks().asks,
    /** A page's question method; undefined when `method` is not one. */
    async rpc(method: string, params: unknown): Promise<unknown> {
      if (method === "world.asks.get") return openAsks();
      // The History panel (world-one-object 13.2): what `herdr-world
      // history` reads, undo through World, and the clear the user chooses.
      if (method === "world.history.get")
        return historyPage(ledger().get().changes);
      if (method === "world.history.undo") {
        await cli.undoFromPage((params as { id?: unknown } | null)?.id);
        return historyPage(ledger().get().changes);
      }
      if (method === "world.history.clear") {
        const cleared = await clearHistory(
          ledger(),
          (params as { older_than_days?: unknown } | null)?.older_than_days,
          now(),
        );
        publishLedger(cleared.revision, false, false);
        return {
          ...historyPage(ledger().get().changes),
          removed: cleared.removed,
        };
      }
      if (method === "world.ask.delivery.get") {
        const p = (params ?? {}) as Record<string, unknown>;
        if (
          typeof p.id !== "string" ||
          typeof p.occurrence !== "string" ||
          p.id.length > 200 ||
          p.occurrence.length > 200
        )
          throw new Error(
            "An exact delivery read needs an ask and answer occurrence",
          );
        await deps.attention?.().forRecord(p.id);
        const ask = ledger().ask(p.id);
        return ask?.answer?.occurrence === p.occurrence
          ? { ask, delivery: ask.delivery?.answer, can_resend: false }
          : null;
      }
      if (method === "world.ask.deliveries.get") {
        const p = (params ?? {}) as Record<string, unknown>;
        if (
          p.after !== undefined &&
          (typeof p.after !== "string" || p.after.length > 200)
        )
          throw new Error("invalid delivery cursor");
        return deliveryPage(p.after as string | undefined);
      }
      if (
        method === "world.ask.delivery.resend" ||
        method === "world.ask.delivery.close"
      ) {
        const p = (params ?? {}) as Record<string, unknown>;
        if (
          typeof p.id !== "string" ||
          typeof p.occurrence !== "string" ||
          !Number.isSafeInteger(p.attempt)
        )
          throw new Error(
            "A delivery decision needs an ask, answer occurrence and attempt",
          );
        const resend = method === "world.ask.delivery.resend";
        if (resend && p.confirm_duplicate !== true)
          throw new Error(
            "Resending may duplicate a prior submission; confirm that risk",
          );
        const entry = (await deps.attention?.().forRecord(p.id))?.find(
          (entry) => entry.kind === ANSWER_DELIVERY_VERB.name,
        );
        if (
          !entry ||
          !(await deps.attention!().decide(
            entry.id,
            p.occurrence,
            p.attempt as number,
            resend ? "resend" : "close",
          ))
        )
          throw new Error("Delivery changed; refresh before deciding");
        publishDelivery();
        void answerDispatcher?.wake();
        return deliveryPage();
      }
      if (method !== "world.ask.answer" && method !== "world.ask.dismiss")
        return undefined;
      const p = (params ?? {}) as Record<string, unknown>;
      const answer = typeof p.answer === "string" ? p.answer.trim() : "";
      if (
        typeof p.id !== "string" ||
        (method === "world.ask.answer" && (!answer || answer.length > 4000))
      )
        throw new Error(
          method === "world.ask.answer"
            ? "an answer needs a question ID and text"
            : "a dismissal needs a question ID",
        );
      if (outside?.owns(p.id)) {
        // Another person's World holds it, and delivers an answer itself.
        if (method === "world.ask.answer") await outside.answer(p.id, answer);
        else if (p.all_from_asker !== true) await outside.dismiss(p.id);
        else
          throw new Error("Dismiss another person's questions one at a time.");
        return openAsks();
      }
      const peers = deps.peers?.();
      if (peers?.owns(p.id)) {
        // Another World holds this question: it closes it, exactly once.
        if (method === "world.ask.answer") {
          peers.refuseAlertAnswer(p.id);
          await peers.answer(p.id, answer);
        } else await peers.dismiss(p.id, p.all_from_asker === true);
        return openAsks();
      }
      await closeAs(
        { kind: "owner" },
        p.id,
        method === "world.ask.answer"
          ? { answer }
          : { allFromAsker: p.all_from_asker === true },
      );
      return openAsks();
    },
    /** `/api/world/cli`, for `herdr-world` on this machine. */
    http(
      req: Request,
      peer: { address: string; port: number } | null,
      serverPort: number,
      bearerAuth: (req: Request, ip: string) => true | Response | null,
    ) {
      return handleWorldCliEndpoint(req, peer, {
        serverPort,
        bearerAuth,
        handle: async (body, locate) => {
          const reply = await cli.handle(body as never, locate);
          if (
            reply.ok &&
            (body as { command?: unknown })?.command === "ask withdraw"
          )
            publishDelivery();
          if ((body as { command?: unknown })?.command !== "ask") return reply;
          if (!reply.ok) return { ...reply, recorded: false, notified: null };
          const result = reply.result as { id: string; created?: boolean };
          if (!result.created)
            return { ...reply, recorded: true, notified: null };
          const notification = (await dispatcher?.notify(result.id)) ?? {
            shown: false,
            reason: "Owner-alert dispatcher is unavailable",
          };
          return {
            ...reply,
            recorded: true,
            notified: {
              shown: notification.shown,
              reason: notification.reason,
            },
            ...(notification.retrying ? { retrying: true } : {}),
          };
        },
      });
    },
    /**
     * A runtime change World made with no undo (an agent launch,
     * world-one-object 11.2): one history entry, published to every view.
     */
    async recordRuntimeChange(entry: {
      command: string;
      summary: string;
      connection_id: string;
    }) {
      const id = await ledger().nextId("c");
      const revision = await ledger().update((document) => {
        document.changes.push({
          id,
          at: now(),
          actor: {
            label: "World",
            verified: false,
            connection_id: entry.connection_id,
          },
          command: entry.command,
          summary: entry.summary,
          undo: null,
        });
      });
      publishLedger(revision, false, false);
      return id;
    },
    /**
     * The other person in a share closes one question held here, under their
     * own login; the caller has checked their grant and that they may see it.
     */
    closeForPerson: (
      id: string,
      close: { answer: string } | "dismiss",
      person: string,
      recheck: () => void,
    ) =>
      closeAs(
        { kind: "person", person },
        id,
        close === "dismiss" ? { allFromAsker: false } : close,
        recheck,
      ),
    /** Lists another source of questions beside this World's own. */
    showOutsideAsks(source: OutsideAsks) {
      outside = source;
    },
    /**
     * Adds the keys of where a new question was asked: the shared container
     * instance it came from, so only a grant on that same instance shows it.
     */
    recordAskProvenance(source: (asker: CliActor) => string[]) {
      provenance = source;
    },
    /** Sibling questions changed: pages fetch the open questions again. */
    peersChanged: () => publishLedger(ledger().get().revision, true, false),
    /** `/api/world/ask-peers`: a sibling World reads or closes questions held here. */
    peerHttp(req: Request, ip: string | undefined) {
      const peers = deps.peers?.();
      if (!peers) return new Response("not found", { status: 404 });
      return handleAskPeerRequest(req, ip, {
        authorized: (header) => peers.authorized(header),
        open: () =>
          ledger()
            .openAsks()
            .asks.map((ask) => ({
              ask,
              // Captured when asked; a question from before #1152 has none
              // and stays in this World only.
              runtimes: ask.runtimes ?? [],
            })),
        answer: (id, answer) => closeAs({ kind: "owner" }, id, { answer }),
        dismiss: (id, allFromAsker) =>
          closeAs({ kind: "owner" }, id, { allFromAsker }),
      });
    },
    start: () => {
      void dispatcher?.wake();
      void answerDispatcher?.wake();
    },
    /** Cancel held reads immediately, then drain already-started alerts. */
    async stop() {
      stopped.abort();
      await Promise.all([dispatcher?.stop(), answerDispatcher?.stop()]);
    },
  };
}
