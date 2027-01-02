import { createAnswerDispatcher } from "./answer-dispatch";
import { originalAsker, type AnswerRecipient } from "./ask-delivery-types";
import {
  askSessionFingerprint,
  paneActor,
  type CoreCallerSource,
} from "./world-cli-actor";
import type { createAskRecipients, AnswerConnections } from "./ask-recipient";
import type { CliActor, LedgerResult, LedgerStore } from "./world-ledger";
import type { WorldSnapshotResult } from "./snapshot";
import type {
  AttentionOutbox,
  OutboxEffect,
  StoragePorts,
} from "../storage/world-protocol";
import type { EffectEntry, EffectStore } from "../effects/types";
import { CliError } from "./world-cli-errors";

const WAKE = "world.result.wake";
const unread = (row: LedgerResult) => row.owed && row.owed.received_at === null;

/** @internal The only terminal text a result can cause; never reads result content. */
export const resultWakeLine = (count: number) =>
  `${count} result${count === 1 ? "" : "s"} for you. Run: herdr-world result ls --owed`;

/** A verified process belongs to a World agent only under the published native witness. */
function publishedCaller(snapshot: WorldSnapshotResult, actor: CliActor) {
  if (!actor.verified || !actor.agent_session_fingerprint) return null;
  const connection = snapshot.connections.find(
    (row) => row.connection_id === actor.connection_id,
  );
  const pane = connection?.snapshot?.panes.find(
    (row) => row.terminal_id === actor.terminal_id,
  );
  if (
    !connection?.actionable ||
    connection.stale ||
    connection.generation !== actor.connection_generation ||
    connection.snapshot_generation !== connection.generation ||
    !pane ||
    actor.agent_session_fingerprint !==
      (connection.runtime === "herdr-core"
        ? pane.core_occupant_fingerprint
        : askSessionFingerprint(pane.agent_session))
  )
    return null;
  return (
    snapshot.agents?.find(
      (row) =>
        row.agent_id === pane.agent_id &&
        row.state === "live" &&
        row.seat?.connection_id === actor.connection_id &&
        row.seat?.terminal_id === actor.terminal_id,
    ) ?? null
  );
}

export function createResultDelivery(deps: {
  ledger(): LedgerStore;
  outbox(): AttentionOutbox;
  effects(): EffectStore;
  recipients: ReturnType<typeof createAskRecipients>;
  connections(): AnswerConnections;
  core?(): CoreCallerSource | null;
  snapshot(): Promise<WorldSnapshotResult>;
  clock: StoragePorts["clock"];
  scheduler: StoragePorts["scheduler"];
  incarnation: string;
  changed(): void;
  log(message: string): void;
}) {
  // Serialize result admission and receipt across asynchronous recipient reads.
  let tail = Promise.resolve();
  const serial = <T>(run: () => Promise<T>): Promise<T> => {
    const work = tail.then(run);
    tail = work.then(
      () => {},
      () => {},
    );
    return work;
  };
  const rowsFor = (entry: EffectEntry) =>
    deps
      .ledger()
      .get()
      .results.filter(
        (row) =>
          unread(row) &&
          row.owed!.batch === entry.record_id &&
          row.owed!.receiver === entry.contract?.params.receiver,
      );
  const recipientOf = (entry: EffectEntry) =>
    entry.contract?.preconditions.recipient as AnswerRecipient | null;
  const pending = (entry: EffectEntry) => rowsFor(entry).length > 0;
  const runner = createAnswerDispatcher({
    ...deps,
    // Claims and result commits share admission: a batch cannot begin sending
    // between selecting its waiting row and committing a joining result.
    effects: () => ({
      ...deps.effects(),
      transition: (change) => serial(() => deps.effects().transition(change)),
    }),
    delivery: {
      verb: WAKE,
      pending,
      recipient: recipientOf,
      prompt: (entry) => ({
        text: resultWakeLine(
          deps
            .ledger()
            .get()
            .results.filter(
              (row) =>
                unread(row) &&
                row.owed!.receiver === entry.contract?.params.receiver,
            ).length,
        ),
        pointer: true,
      }),
      async resolve(entry) {
        const recipient = recipientOf(entry);
        const world = await deps.snapshot();
        const agent = world.agents?.find(
          (row) => row.agent_id === entry.contract?.params.receiver,
        );
        if (!agent || agent.state === "ended" || agent.state === "away")
          return {
            state: "ended",
            reason: "The receiver agent is gone; results remain in World",
          };
        const connection = world.connections.find(
          (row) => row.connection_id === recipient?.connection_id,
        );
        if (
          agent.state === "unresolved" ||
          !connection?.actionable ||
          connection.stale
        )
          return {
            state: "unresolved",
            reason:
              "Receiver host is offline or unobserved; results remain in World",
          };
        if (
          !recipient ||
          agent.seat?.connection_id !== recipient.connection_id ||
          agent.seat.terminal_id !== recipient.terminal_id
        )
          return {
            state: "unconfirmed",
            reason:
              "The original receiver seat changed; results remain in World",
          };
        return deps.recipients.resolve(recipient, true);
      },
      guard: (entry) => pending(entry),
    },
  });

  async function actorAt(
    connection: string,
    pane: string,
  ): Promise<CliActor | null> {
    const core = deps
      .core?.()
      ?.hosts()
      .find((host) => host.connection_id === connection);
    if (core) {
      const occupant = core.occupant(pane);
      if (!core.local || !core.isCurrent() || !occupant) return null;
      return {
        label: "Result receiver",
        verified: true,
        connection_id: connection,
        connection_generation: core.generation,
        pane_id: pane,
        terminal_id: pane,
        agent_session_fingerprint: occupant.fingerprint,
      };
    }
    const lease = deps.connections().readyRuntimeLease(connection);
    if (!lease?.isCurrent() || lease.runtime.sshHost()) return null;
    const value = await paneActor(
      {
        connection_id: connection,
        generation: lease.generation,
        local: true,
        call: (method, params) => lease.runtime.tui.call(method, params, 5000),
      },
      pane,
    );
    return value.state === "present" && lease.isCurrent() ? value.actor : null;
  }

  async function receiver(actor: CliActor, to?: string) {
    if (!actor.verified) {
      if (to)
        throw new CliError(
          "refused",
          "Naming a result receiver needs a verified local caller; agents on other computers cannot be verified here",
        );
      return null;
    }
    const snapshot = await deps.snapshot();
    const agents = snapshot.agents ?? [];
    const sender = agents.find(
      (row) =>
        row.state === "live" &&
        row.seat?.connection_id === actor.connection_id &&
        row.seat?.terminal_id === actor.terminal_id,
    );
    let decided: "named" | "started-by" = "named";
    let target;
    if (to) {
      const matches = agents.filter(
        (row) => row.agent_id === to || row.name === to,
      );
      if (matches.length !== 1)
        throw new CliError(
          "refused",
          "Name one unambiguous World agent ID or name as --to",
        );
      target = matches[0]!;
    } else {
      decided = "started-by";
      const claim = snapshot.relations?.find(
        (row) =>
          row.b.connection_id === actor.connection_id &&
          row.b.terminal_id === actor.terminal_id &&
          row.evidence.some((item) => item.kind === "spawned" && item.current),
      );
      if (!claim) return null;
      target = agents.find(
        (row) =>
          row.seat?.connection_id === claim.a.connection_id &&
          row.seat.terminal_id === claim.a.terminal_id,
      );
      if (!target) return null;
    }
    if (
      target.agent_id === sender?.agent_id ||
      (target.seat?.connection_id === actor.connection_id &&
        target.seat?.terminal_id === actor.terminal_id)
    )
      throw new CliError("refused", "An agent cannot owe itself a result");
    const seat = target.state === "live" ? target.seat : null;
    const current = seat?.pane_id
      ? await actorAt(seat.connection_id, seat.pane_id)
      : null;
    const witnessed =
      current &&
      publishedCaller(snapshot, current)?.agent_id === target.agent_id;
    const recipient = witnessed
      ? ((await deps.recipients.capture(current)) ?? null)
      : null;
    const tui =
      seat &&
      deps
        .connections()
        .list()
        .some((row) => row.id === seat.connection_id);
    return {
      receiver: target.agent_id,
      decided,
      recipient: tui ? null : recipient,
      reason: tui
        ? "Herdr TUI cannot safely preserve a typed draft during automatic wakes; read with herdr-world result ls --owed"
        : undefined,
    };
  }

  return {
    async record(
      entry: LedgerResult,
      to: string | undefined,
      recheck: () => void,
    ) {
      return serial(async () => {
        const owed = await receiver(entry.actor, to);
        recheck();
        let effects: OutboxEffect[] = [];
        if (owed) {
          let batch = entry.id;
          // A pending unclaimed wake can absorb work; possible sends never do.
          const candidates = [
            ...new Set(
              deps
                .ledger()
                .get()
                .results.filter(
                  (row) => unread(row) && row.owed!.receiver === owed.receiver,
                )
                .map((row) => row.owed!.batch),
            ),
          ].reverse();
          for (const candidate of candidates) {
            const existing = (await deps.outbox().forRecord(candidate)).find(
              (row) =>
                row.kind === "wake" && row.state === "pending" && !row.claimed,
            );
            if (existing) {
              batch = candidate;
              break;
            }
          }
          entry.owed = {
            receiver: owed.receiver,
            decided: owed.decided,
            recipient: owed.recipient,
            batch,
            received_at: null,
          };
          if (batch === entry.id) {
            const recipient = owed.recipient;
            const target = recipient
              ? {
                  adapter: recipient.adapter,
                  connection_id: recipient.connection_id,
                  kind: "pane",
                  native_id: recipient.pane_id,
                  evidence: {
                    terminal_id: recipient.terminal_id,
                    session_fingerprint: recipient.reported.fingerprint,
                  },
                }
              : null;
            effects = [
              {
                kind: "wake",
                record_id: batch,
                recovery: "opaque",
                target,
                due_at: deps.clock.now() + 3000,
                initial_state: recipient ? "pending" : "refused",
                reason: recipient
                  ? "New results waiting for the original receiver"
                  : (owed.reason ??
                    "Receiver is gone, offline or safe delivery is unavailable"),
                contract: {
                  verb: WAKE,
                  version: 1,
                  params: { receiver: owed.receiver, batch },
                  targets: target ? [target] : [],
                  actor: { kind: "automation", subject: "World", evidence: {} },
                  authorization: {
                    policy: "new-result",
                    service_incarnation: deps.incarnation,
                  },
                  idempotency_key: batch,
                  preconditions: { recipient },
                  origin: "world.result",
                },
              },
            ];
          }
        }
        recheck();
        await deps.ledger().update((document) => {
          recheck();
          document.results.push(entry);
        }, effects);
        deps.changed();
        await runner.rearm();
        return entry;
      });
    },
    list(
      actor: CliActor,
      task: string,
      owedOnly: boolean,
      received?: readonly string[],
      recheck: () => void = () => {},
    ) {
      return serial(async () => {
        const snapshot = owedOnly ? await deps.snapshot() : null;
        recheck();
        const self = snapshot ? publishedCaller(snapshot, actor) : null;
        const owns = (row: LedgerResult) =>
          row.owed &&
          (self
            ? row.owed.receiver === self.agent_id
            : originalAsker(row.owed.recipient, actor));
        const rows = deps
          .ledger()
          .get()
          .results.filter(
            (row) =>
              (!task || row.task === task) &&
              (!owedOnly || (unread(row) && owns(row))),
          );
        if (owedOnly && !actor.verified)
          throw new CliError(
            "refused",
            "Reading owed results needs the verified original receiver",
          );
        if (owedOnly && received) {
          const ids = new Set(
            rows
              .filter((row) => received.includes(row.id))
              .map((row) => row.id),
          );
          if (ids.size) {
            await deps.ledger().update((document) => {
              recheck();
              for (const row of document.results)
                if (ids.has(row.id) && row.owed)
                  row.owed.received_at = deps.clock.now();
            });
            // Cancel only work still provably unsent. A possible submission keeps its evidence.
            for (const batch of new Set(rows.map((row) => row.owed!.batch)))
              if (
                !deps
                  .ledger()
                  .get()
                  .results.some(
                    (row) => unread(row) && row.owed!.batch === batch,
                  )
              )
                for (const entry of await deps.outbox().forRecord(batch))
                  if (
                    entry.kind === "wake" &&
                    entry.state === "pending" &&
                    !entry.claimed
                  )
                    await deps.effects().transition({
                      action: "cancel",
                      id: entry.id,
                      reason: "Receiver read the results",
                      actor: {
                        kind: "automation",
                        subject: "World",
                        evidence: {},
                      },
                    });
            deps.changed();
          }
        }
        return rows;
      });
    },
    wake: runner.wake,
    stop: runner.stop,
  };
}
